import { z } from 'zod'
import { smallBusinessExemptionNotice } from '@/lib/stripe/small-business-invoice.mjs'
import { randomUUID } from 'node:crypto'
import { DiscountError, reserveDiscount, releaseDiscount, allocateDiscount, requireStripeMinimum } from '@/lib/discounts'
import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { stripe } from '@/lib/stripe/server'
import { ConnectReadinessError, requirePublishedCoach, configuredStripeLivemode, requirePayoutReadyCoach } from '@/lib/stripe/connect-readiness'
import { createSettlementOrder, registerSettlementCheckout } from '@/lib/stripe/settlement'
import { MAX_CART_ITEMS, MIXED_CART_MESSAGE } from '@/lib/cart'
import { PERMANENT_DIGITAL_TYPES, VALID_PURCHASE_STATUS } from '@/lib/purchases'
import { areDigitalPurchasesOpen } from '@/lib/launch-pause'
import { getProductObjectPath } from '@/lib/product-download'

const digitalTypes = new Set<string>(PERMANENT_DIGITAL_TYPES)
const localSmallBusinessAccounts = z.array(z.string().regex(/^acct_[A-Za-z0-9]+$/))
const digitalTaxCode = z.string().regex(/^txcd_[0-9]{8}$/)
const digitalTaxCodes = z.record(z.string(), digitalTaxCode)
const digitalCoachBilling = z.record(z.string().regex(/^acct_[A-Za-z0-9]+$/), z.discriminatedUnion('treatment', [
  z.strictObject({ treatment: z.literal('de_small_business'), sellerName: z.string().trim().min(1) }),
  z.strictObject({ treatment: z.literal('de_vat'), sellerName: z.string().trim().min(1),
    productTaxCodes: z.record(z.string().uuid(), digitalTaxCode.refine(code => code !== 'txcd_00000000')) }),
]))

export async function POST(req: NextRequest) {
  if (!areDigitalPurchasesOpen()) {
    return NextResponse.json({ error: 'Digitale Käufe sind vorübergehend pausiert.' },
      { status: 503, headers: { 'Cache-Control': 'private, no-store' } })
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'Nicht angemeldet' }, { status: 401 })
  }

  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Ungültiger Warenkorb' }, { status: 400 })

  // Support both legacy { productId } and new { items: [{ productId }], discountId? }
  const rawItems: { productId: string }[] = body.items
    ?? (body.productId ? [{ productId: body.productId }] : [])
  const discountId: string | null = body.discountId ?? null
  const withdrawalConsent: boolean = body.withdrawalConsent === true

  if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > MAX_CART_ITEMS
    || rawItems.some(item => !item || typeof item.productId !== 'string')) {
    return NextResponse.json({ error: 'Keine Produkte' }, { status: 400 })
  }

  const productIds = [...new Set(rawItems.map(i => i.productId))]

  const { data: products } = await supabase
    .from('products')
    .select('id, title, price, type, creator_id, creator:creator_profiles(stripe_account_id, stripe_account_active, is_demo)')
    .in('id', productIds)
    .eq('is_published', true)

  // Every entitlement in the order must correspond to a billed,
  // published product. RLS can otherwise silently omit inaccessible IDs.
  if (!products || products.length !== productIds.length || productIds.some(id => !products.some(p => p.id === id))) {
    return NextResponse.json({ error: 'Produkte nicht gefunden' }, { status: 404 })
  }

  if (products.some(product => !digitalTypes.has(product.type))) {
    return NextResponse.json({ error: 'Dieser Checkout ist nur für digitale Einmalkäufe verfügbar.' }, { status: 409 })
  }

  const { data: owned, error: ownershipError } = await supabase.from('purchases').select('product_id')
    .eq('buyer_id', user.id).eq('payment_status', VALID_PURCHASE_STATUS)
    .in('product_id', productIds)
    .in('stripe_livemode', configuredStripeLivemode() ? [true] : [true, false])
  if (ownershipError) return NextResponse.json({ error: 'Deine Käufe konnten nicht geprüft werden. Bitte versuche es erneut.' }, { status: 503 })
  if (owned?.length) return NextResponse.json({ error: 'Dieses digitale Produkt ist bereits in deiner Bibliothek.',
    ownedProductIds: owned.map(row => row.product_id) }, { status: 409 })

  try {
    const visibilityService = await createServiceClient()
    for (const id of new Set(products.map(product => product.creator_id))) await requirePublishedCoach(visibilityService, id)
  } catch (error) {
    if (error instanceof ConnectReadinessError) return NextResponse.json({ error: error.message }, { status: error.status })
    return NextResponse.json({ error: 'Coach-Profil momentan nicht verfügbar.' }, { status: 503 })
  }

  const hasDemo = products.some(p => {
    const cr = Array.isArray(p.creator) ? (p.creator as { is_demo: boolean | null }[])[0] : p.creator as { is_demo: boolean | null } | null
    return cr?.is_demo === true
  })
  if (hasDemo) {
    return NextResponse.json({ error: 'Demo-Produkte können nicht gekauft werden.' }, { status: 403 })
  }

  if (!withdrawalConsent) {
    return NextResponse.json(
      { error: 'Zustimmung zum sofortigen Beginn der Leistung und Widerrufsverzicht fehlt.' },
      { status: 400 }
    )
  }

  const consentTimestamp = new Date().toISOString()

  const appUrl = process.env.NEXT_PUBLIC_APP_URL!

  type FoundProduct = { id: string; title: string; price: number; creator_id: string; creator: unknown }

  // Build Stripe line items in the same order as the cart
  const lineItems = (productIds
    .map(id => (products as FoundProduct[]).find(p => p.id === id))
    .filter((p): p is FoundProduct => !!p))
    .map(p => ({
      price_data: {
        currency: 'eur',
        product_data: { name: p.title },
        unit_amount: Math.round(p.price * 100),
      },
      quantity: 1 as const,
    }))

  // Each order settles to one coach. Mixed carts must never collect money
  // without a deterministic allocation to each coach.
  type ProductRow = {
    id: string
    creator_id: string
    creator: { stripe_account_id: string | null; stripe_account_active: boolean | null; is_demo: boolean | null } | null
      | { stripe_account_id: string | null; stripe_account_active: boolean | null; is_demo: boolean | null }[]
  }

  const creatorIds = [...new Set((products as ProductRow[]).map(p => p.creator_id))]
  if (creatorIds.length !== 1) {
    return NextResponse.json({ error: MIXED_CART_MESSAGE }, { status: 409 })
  }

  const totalCents = lineItems.reduce((sum, li) => sum + li.price_data.unit_amount, 0)

  const service = await createServiceClient()
  try {
    // Keep storage references server-side. Resolve the same paths the buyer's
    // download will use before reserving discounts or creating an order.
    const { data: files, error } = await service.from('products')
      .select('id,file_url').in('id', productIds)
      .eq('creator_id', creatorIds[0]).eq('is_published', true)
    if (error) throw error
    const filePaths = (files ?? []).map(product => getProductObjectPath(product.file_url, creatorIds[0]))
      .filter(path => path !== null)
    if (filePaths.length !== productIds.length) {
      return NextResponse.json({ error: 'Ein Produkt in deinem Warenkorb hat derzeit keine verfügbare Download-Datei.' }, { status: 409 })
    }
    const bucket = service.storage.from('products')
    const checks = await Promise.all(filePaths.map(path => bucket.exists(path)))
    if (checks.some(check => !check.data)) {
      return NextResponse.json({ error: 'Ein Produkt in deinem Warenkorb hat derzeit keine verfügbare Download-Datei.' }, { status: 409 })
    }
  } catch {
    return NextResponse.json({ error: 'Die Download-Dateien konnten gerade nicht geprüft werden. Versuche es erneut.' }, { status: 503 })
  }

  const orderId = randomUUID()
  let reservation
  let finalLineItems = lineItems
  let finalTotalCents = totalCents
  try {
    if (discountId) {
      reservation = await reserveDiscount(service, { id: orderId, discountId, buyerId: user.id,
        creatorId: creatorIds[0], kind: 'products', originalCents: totalCents, productIds })
      const amounts = allocateDiscount(lineItems.map(item => item.price_data.unit_amount), reservation.savings_cents)
      finalLineItems = lineItems.map((item, index) => ({ ...item, price_data: { ...item.price_data, unit_amount: amounts[index] } }))
      finalTotalCents = reservation.final_cents
    }
    requireStripeMinimum(finalTotalCents)
  } catch (error) {
    if (reservation) await releaseDiscount(service, reservation.id)
    if (error instanceof DiscountError) return NextResponse.json({ error: error.message }, { status: error.status })
    return NextResponse.json({ error: 'Rabatt konnte nicht geprüft werden.' }, { status: 503 })
  }
  let accountId: string | null = null
  let sellerName: string | null = null
  let taxCodes: string[] | null = null
  let smallBusiness = false
  let livemode = configuredStripeLivemode()
  // Use the same approved-policy path in Ardore Local when a sandbox policy is supplied.
  const billingPolicy = process.env.ARDORE_DIGITAL_COACH_BILLING
  const germanyPilot = livemode || billingPolicy !== undefined
  if (finalTotalCents > 0) {
    try {
      const readiness = await requirePayoutReadyCoach(service, creatorIds[0])
      accountId = readiness.accountId
      livemode = readiness.livemode
      const profile = readiness.account.business_profile
      const profileName = profile?.name?.trim() || readiness.v2Account.display_name?.trim()
      const address = profile?.support_address
      const approved = germanyPilot ? digitalCoachBilling.parse(JSON.parse(billingPolicy ?? '{}'))[accountId] : undefined
      sellerName = profileName || null
      if (!sellerName || !address?.line1?.trim() || !address.city?.trim() || !address.postal_code?.trim()
        || address.country !== 'DE' || !readiness.account.settings?.invoices?.default_account_tax_ids?.length
        || (germanyPilot && (!approved || profileName !== approved.sellerName))) {
        throw new ConnectReadinessError('connect_account_not_ready')
      }

      // A missing registration alone must never authorize the § 19 exemption.
      smallBusiness = approved ? approved.treatment === 'de_small_business' : localSmallBusinessAccounts.parse(
        JSON.parse(process.env.ARDORE_LOCAL_SMALL_BUSINESS_ACCOUNTS ?? '[]'),
      ).includes(accountId)
      const scope = { stripeAccount: accountId }
      const registrations = await stripe.tax.registrations.list({ status: 'active', limit: 100 }, scope)
      if (smallBusiness) {
        if (registrations.data.length || registrations.has_more) throw new ConnectReadinessError('connect_account_not_ready')
      } else {
        const catalog = approved?.treatment === 'de_vat' ? approved.productTaxCodes
          : digitalTaxCodes.parse(JSON.parse(process.env.ARDORE_LOCAL_DIGITAL_TAX_CODES ?? '{}'))
        const codes = productIds.map(id => catalog[id])
        const settings = await stripe.tax.settings.retrieve({}, scope)
        if (codes.some(code => !code) || settings.livemode !== livemode || settings.status !== 'active'
          || settings.head_office?.address?.country !== 'DE'
          || !registrations.data.some(registration => registration.livemode === livemode && registration.status === 'active'
            && registration.country === 'DE' && registration.country_options.de?.type === 'standard')) {
          throw new ConnectReadinessError('connect_account_not_ready')
        }
        taxCodes = codes
      }
    } catch (error) {
      if (reservation) await releaseDiscount(service, reservation.id)
      if (error instanceof ConnectReadinessError) return NextResponse.json({ error: error.message }, { status: error.status })
      return NextResponse.json({ error: 'Der Auszahlungsstatus konnte nicht geprüft werden.' }, { status: 503 })
    }
  }
  let order
  try {
    order = await createSettlementOrder({
      service,
      id: orderId,
      kind: 'products',
      buyerId: user.id,
      creatorId: creatorIds[0],
      accountId,
      grossCents: finalTotalCents,
      livemode,
      reference: {
        ...(sellerName ? { coachIsStripeMerchant: true } : {}),
        ...(sellerName && germanyPilot ? { digitalBillingCountry: 'DE', digitalInvoiceIssuerName: sellerName } : {}),
        ...(smallBusiness ? { coachSmallBusiness: true } : {}),
        ...(taxCodes ? { coachStripeTax: true } : {}),
        ...(reservation ? { discountRedemptionId: reservation.id } : {}),
        items: productIds.map((productId, index) => ({
          productId, amountCents: finalLineItems[index].price_data.unit_amount,
        })),
        withdrawalConsentAt: consentTimestamp,
        withdrawalConsentVersion: 'widerruf-v1',
      },
    })
  } catch {
    if (reservation) await releaseDiscount(service, reservation.id).catch(() => {})
    return NextResponse.json({ error: 'Die Bestellung konnte nicht vorbereitet werden. Bitte versuche es erneut.' }, { status: 503 })
  }

  // Product IDs and withdrawal consent live in the immutable order snapshot.
  const metadata = {
    ardore_order_id: order.id,
    buyer_id: user.id,
    creator_id: creatorIds[0],
    ...(sellerName && germanyPilot ? { ardore_digital_billing_country: 'DE' } : {}),
  }
  const checkoutTaxCodes = taxCodes
  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      ...(accountId && sellerName ? {
        ...(checkoutTaxCodes ? { automatic_tax: { enabled: true, liability: { type: 'account' as const, account: accountId } } } : {}),
        billing_address_collection: 'required' as const,
        customer_creation: 'always' as const,
        branding_settings: { display_name: sellerName },
        custom_text: { submit: { message: [
          `Du kaufst bei ${sellerName}. Ardore vermittelt den Kauf.`,
          ...(smallBusiness ? [smallBusinessExemptionNotice] : []),
          ...(germanyPilot || smallBusiness ? ['Für diesen Kauf ist eine Rechnungsadresse in Deutschland erforderlich.'] : []),
        ].join(' ') } },
        invoice_creation: { enabled: true, invoice_data: {
          issuer: { type: 'account', account: accountId },
          ...(smallBusiness ? {
            footer: smallBusinessExemptionNotice,
            metadata: { ardore_tax_treatment: 'de_small_business' },
          } : {}),
        } },
      } : {}),
      payment_method_types: ['card'],
      locale: 'de',
      customer_email: user.email,
      line_items: checkoutTaxCodes ? finalLineItems.map((item, index) => ({
        ...item,
        price_data: {
          ...item.price_data,
          tax_behavior: 'inclusive' as const,
          product_data: { ...item.price_data.product_data, tax_code: checkoutTaxCodes[index] },
        },
      })) : finalLineItems,
      metadata,
      ...(reservation ? { expires_at: Math.floor(new Date(reservation.expires_at).getTime() / 1000) } : {}),
      success_url: `${appUrl}/buyer/library?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/buyer/library?checkout=cancel`,
      ...(finalTotalCents > 0 ? { payment_intent_data: {
        metadata,
        ...(accountId ? { on_behalf_of: accountId } : {}),
        transfer_group: `ardore-order-${order.id}`,
      } } : {}),
    }, { idempotencyKey: `ardore-order-checkout-${order.id}-v1` })
    await registerSettlementCheckout({ service, orderId: order.id, sessionId: session.id })

    if (!session.url) throw new Error('checkout_url_missing')
    return NextResponse.json({ url: session.url })
  } catch {
    // Stripe may have created the session. Keep its order and discount available
    // for reconciliation and let an unused discount reservation expire normally.
    return NextResponse.json({ error: 'Der Checkout konnte nicht bestätigt werden. Bitte versuche es erneut.' }, { status: 503 })
  }
}
