import { smallBusinessExemptionNotice } from '../src/lib/stripe/small-business-invoice.mjs'
import { discountReservationFixture } from './fixtures/discount-reservation.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import ts from 'typescript'
import { connectReadinessFixture } from './fixtures/connect-readiness.mjs'

const require = createRequire(import.meta.url)

function loadRoute(path, overrides, env = {}) {
  const compiled = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
  const loadedModule = { exports: {} }
  new Function('require', 'exports', 'module', 'process', compiled)(
    name => name in overrides ? overrides[name] : require(name),
    loadedModule.exports, loadedModule,
    { env: { STRIPE_SECRET_KEY: 'sk_test_synthetic', NEXT_PUBLIC_APP_URL: 'https://www.ardore-health.com', ...env } },
  )
  return loadedModule.exports
}

const buyer = { id: 'synthetic-buyer', email: 'delivered@resend.dev' }
const makeProduct = (id, creatorId, price, published = true) => ({
  id, creator_id: creatorId, price, is_published: published, title: id, type: 'pdf',
  file_url: `https://synthetic.supabase.co/storage/v1/object/public/products/${creatorId}/${id}.pdf`,
  creator: { is_demo: false, stripe_account_id: null, stripe_account_active: false },
})
const makeDiscount = creatorId => ({
  id: 'synthetic-discount', creator_id: creatorId, active: true, type: 'percent', value: 100,
  applies_to: 'all', starts_at: null, ends_at: null, max_redemptions: null, redemption_count: 0,
  target_product_id: null, target_tier_id: null,
})

function productFixture(products, discount = null, readinessFailure = null, owned = [], ownershipError = null, failure = null, supportAddress, taxConfig = {}) {
  const livemode = /^(sk|rk)_live_/.test(taxConfig.environment?.STRIPE_SECRET_KEY ?? '')
  const releases = []
  const sessions = []
  const sessionOptions = []
  const orders = []
  const registrations = []
  const readinessChecks = []
  const database = {
    auth: { getUser: async () => ({ data: { user: buyer } }) },
    storage: { from: () => ({ async exists() {
      if (failure === 'storage') throw new Error('synthetic unavailable storage')
      return { data: failure !== 'missing-file' }
    } }) },
    from(table) {
      assert.ok(['products', 'discounts', 'purchases'].includes(table))
      const filters = []
      return {
        select() { return this },
        eq(key, value) { filters.push([key, value]); return this },
        in(key, value) { filters.push([key, value]); return this },
        update() { return this },
        single: async () => ({ data: discount, error: null }),
        then(resolve, reject) {
          const rows = table === 'products'
            ? products.filter(product => filters.every(([key, value]) => Array.isArray(value) ? value.includes(product[key]) : product[key] === value))
            : table === 'purchases' ? owned.filter(purchase => filters.every(([key, value]) => Array.isArray(value) ? value.includes(purchase[key]) : purchase[key] === value)) : []
          return Promise.resolve({ data: rows, error: table === 'purchases' ? ownershipError : null }).then(resolve, reject)
        },
      }
    },
  }
  const route = loadRoute('../src/app/api/stripe/checkout/route.ts', {
    '@/lib/product-download': loadRoute('../src/lib/product-download.ts', {}),
    '@/lib/launch-pause': loadRoute('../src/lib/launch-pause.ts', { 'server-only': {} },
      taxConfig.environment ?? { NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321' }),
    '@/lib/stripe/small-business-invoice.mjs': { smallBusinessExemptionNotice },
    '@/lib/discounts': { ...discountReservationFixture(discount), async releaseDiscount(_service, id) { releases.push(id) } },
    '@/lib/cart': loadRoute('../src/lib/cart.ts', {}),
    '@/lib/supabase/server': { createClient: async () => database, createServiceClient: async () => database },
    '@/lib/purchases': loadRoute('../src/lib/purchases.ts', {}),
    '@/lib/stripe/server': { stripe: {
      checkout: { sessions: { create: async (data, options) => {
        sessions.push(data); sessionOptions.push(options)
        if (failure === 'stripe') throw new Error('synthetic provider timeout')
        return { id: 'cs_synthetic', url: 'https://checkout.stripe.com/synthetic' }
      } } },
      tax: {
        settings: { async retrieve(params, scope) {
          assert.deepEqual(scope, { stripeAccount: 'acct_syntheticReady' })
          return { livemode, status: 'active', head_office: { address: { country: 'DE' } } }
        } },
        registrations: { async list(params, scope) {
          assert.deepEqual(scope, { stripeAccount: 'acct_syntheticReady' })
          return { data: taxConfig.registration === false ? [] : [{
            livemode, status: 'active', country: 'DE', country_options: { de: { type: 'standard' } },
          }] }
        } },
      },
    } },
    '@/lib/stripe/settlement': {
      isRetiredStripeTestEvent: async () => false,
      async createSettlementOrder(input) { assert.equal(input.service, database); orders.push(input); if (failure === 'order') throw new Error('synthetic database failure'); return { id: 'synthetic-order' } },
      async registerSettlementCheckout(input) { assert.equal(input.service, database); registrations.push(input) },
    },
    '@/lib/stripe/platformFee': { calculateArdorePlatformFee: cents => Math.round(cents / 10) },
    '@/lib/stripe/connect-readiness': connectReadinessFixture({
      failure: readinessFailure,
      supportAddress,
      livemode,
      sellerName: 'Testcoach',
      onCheck(service, creatorId) {
        assert.equal(service, database); readinessChecks.push(creatorId)
      },
    }),
  }, { ...(taxConfig.billing ? { ARDORE_DIGITAL_COACH_BILLING: JSON.stringify(taxConfig.billing) } : {}),
    ARDORE_LOCAL_DIGITAL_TAX_CODES: JSON.stringify(taxConfig.codes ?? Object.fromEntries(
    products.map(product => [product.id, 'txcd_10000000']),
  )), ARDORE_LOCAL_SMALL_BUSINESS_ACCOUNTS: JSON.stringify(taxConfig.smallBusiness ? ['acct_syntheticReady'] : []) })
  return {
    sessions, sessionOptions, orders, registrations, readinessChecks, releases,
    run: body => route.POST({ json: async () => ({ withdrawalConsent: true, ...body }) }),
  }
}

test('checkout cannot charge for a missing, invalid or unreachable download', async () => {
  const product = makeProduct('digital', 'coach-a', 29)
  for (const [result, failure, expected] of [
    [{ ...product, file_url: null }, null, 409],
    [{ ...product, file_url: product.file_url.replace('coach-a', 'another-coach') }, null, 409],
    [product, 'missing-file', 409],
    [product, 'storage', 503],
  ]) {
    const state = productFixture([result], null, null, [], null, failure)
    assert.equal((await state.run({ productId: product.id })).status, expected)
    assert.deepEqual(state.orders, [])
    assert.deepEqual(state.sessions, [])
  }
})

test('digital purchases are off by default and opt-in cannot open shared Stripe test mode', async () => {
  const publishedProduct = makeProduct('digital', 'coach-a', 29)
  const shared = { NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co' }
  for (const env of [
    { ...shared, STRIPE_SECRET_KEY: 'sk_live_synthetic' },
    { ...shared, STRIPE_SECRET_KEY: 'sk_live_synthetic', ARDORE_DIGITAL_PURCHASES_ENABLED: 'false' },
    { ...shared, STRIPE_SECRET_KEY: 'sk_live_synthetic', ARDORE_DIGITAL_PURCHASES_ENABLED: 'TRUE' },
    { ...shared, ARDORE_DIGITAL_PURCHASES_ENABLED: 'true' },
  ]) {
    const state = productFixture([publishedProduct], null, null, [], null, null, undefined, { environment: env })
    const response = await state.run({ productId: publishedProduct.id })
    assert.equal(response.status, 503)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.equal(state.orders.length, 0)
    assert.equal(state.sessions.length, 0)
  }
})

const liveDigitalEnvironment = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
  STRIPE_SECRET_KEY: 'rk_live_synthetic',
  ARDORE_DIGITAL_PURCHASES_ENABLED: 'true',
  ARDORE_DIGITAL_DE_RADAR_VERIFIED: 'true',
}
const liveProduct = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const liveCoach = 'acct_syntheticReady'
const liveCheckout = taxConfig => productFixture([makeProduct(liveProduct, 'coach-a', 29)], null, null,
  [], null, null, undefined, { environment: liveDigitalEnvironment, ...taxConfig })

test('live opt-in without confirmed Radar protection stays paused', async () => {
  const state = liveCheckout({ environment: { ...liveDigitalEnvironment, ARDORE_DIGITAL_DE_RADAR_VERIFIED: '' } })
  assert.equal((await state.run({ productId: liveProduct })).status, 503)
  assert.equal(state.readinessChecks.length, 0)
  assert.equal(state.sessions.length, 0)
})

for (const billing of [undefined, { [liveCoach]: { sellerName: 'Andere Firma', treatment: 'de_small_business' } },
  { [liveCoach]: { sellerName: 'Testcoach', treatment: 'de_vat', productTaxCodes: {} } }]) {
  test(`live checkout fails closed without approved coach and product setup ${JSON.stringify(billing)}`, async () => {
    const state = liveCheckout({ billing })
    assert.equal((await state.run({ productId: liveProduct })).status, 409)
    assert.equal(state.orders.length, 0)
    assert.equal(state.sessions.length, 0)
  })
}

for (const treatment of ['de_small_business', 'de_vat']) {
  test(`live checkout invoices in the approved coach's name using ${treatment}`, async () => {
    const smallBusiness = treatment === 'de_small_business'
    const state = liveCheckout({ registration: !smallBusiness, billing: {
      [liveCoach]: { sellerName: 'Testcoach', treatment,
        ...(!smallBusiness ? { productTaxCodes: { [liveProduct]: 'txcd_10000000' } } : {}) },
    } })
    assert.equal((await state.run({ productId: liveProduct })).status, 200)
    const [session] = state.sessions
    assert.equal(session.mode, 'payment')
    assert.equal(session.billing_address_collection, 'required')
    assert.equal(session.invoice_creation.invoice_data.issuer.account, liveCoach)
    assert.equal(session.payment_intent_data.on_behalf_of, liveCoach)
    assert.equal(session.payment_intent_data.metadata.ardore_digital_billing_country, 'DE')
    assert.equal(state.orders[0].livemode, true)
    assert.equal(state.orders[0].reference.digitalBillingCountry, 'DE')
    if (smallBusiness) {
      assert.equal(session.invoice_creation.invoice_data.footer, smallBusinessExemptionNotice)
      assert.equal(session.automatic_tax, undefined)
    } else {
      assert.equal(session.automatic_tax.liability.account, liveCoach)
      assert.equal(session.line_items[0].price_data.tax_behavior, 'inclusive')
      assert.equal(session.line_items[0].price_data.product_data.tax_code, 'txcd_10000000')
    }
  })
}

test('the digital checkout refuses non-digital catalog entries even in a mixed cart', async () => {
  const state = productFixture([
    makeProduct('digital', 'coach-a', 29),
    { ...makeProduct('coaching', 'coach-a', 59), type: 'coaching' },
  ])
  const response = await state.run({ items: [{ productId: 'digital' }, { productId: 'coaching' }] })
  assert.equal(response.status, 409)
  assert.equal(state.orders.length, 0)
  assert.equal(state.sessions.length, 0)
})

test('missing or inaccessible product IDs cannot enter paid entitlement metadata', async () => {
  const state = productFixture([makeProduct('visible', 'coach-a', 1)])
  const response = await state.run({ items: [{ productId: 'visible' }, { productId: 'hidden' }] })
  assert.equal(response.status, 404)
  assert.deepEqual(state.sessions, [])
})

test('owned permanent digital products are rejected before another checkout or settlement order is created', async () => {
  const state = productFixture([makeProduct('owned', 'coach-a', 29)], null, null,
    [{ product_id: 'owned', buyer_id: buyer.id, payment_status: 'paid', stripe_livemode: false }])
  const response = await state.run({ productId: 'owned' })
  assert.equal(response.status, 409); assert.deepEqual((await response.json()).ownedProductIds, ['owned'])
  assert.equal(state.sessions.length, 0); assert.equal(state.orders.length, 0)
})
test('ownership lookup failure fails closed, while refunded or foreign purchases do not block legitimate checkout', async () => {
  const failed = productFixture([makeProduct('owned', 'coach-a', 29)], null, null, [], { code: '08006' })
  assert.equal((await failed.run({ productId: 'owned' })).status, 503); assert.equal(failed.sessions.length, 0)
  for (const changes of [{ payment_status: 'refunded' }, { buyer_id: 'unrelated' }, { stripe_livemode: null }]) {
    const state = productFixture([makeProduct('owned', 'coach-a', 29)], null, null,
      [{ product_id: 'owned', buyer_id: buyer.id, payment_status: 'paid', stripe_livemode: false, ...changes }])
    assert.equal((await state.run({ productId: 'owned' })).status, 200)
  }
})
test('checkout preserves prices and redirects through an owned session identifier instead of a success assertion', async () => {
  const state = productFixture([makeProduct('product', 'coach-a', 29)])
  assert.equal((await state.run({ productId: 'product' })).status, 200)
  assert.equal(state.sessions[0].success_url, 'https://www.ardore-health.com/buyer/library?session_id={CHECKOUT_SESSION_ID}')
  assert.equal(state.sessions[0].cancel_url, 'https://www.ardore-health.com/buyer/library?checkout=cancel')
})

test('unpublished owner products cannot be smuggled into checkout metadata', async () => {
  const state = productFixture([makeProduct('visible', 'coach-a', 1), makeProduct('draft', 'coach-a', 99, false)])
  assert.equal((await state.run({ items: [{ productId: 'visible' }, { productId: 'draft' }] })).status, 404)
  assert.deepEqual(state.sessions, [])
})

test('valid checkout bills each ordered product using its current coach-controlled price', async () => {
  const state = productFixture([makeProduct('first', 'coach-a', 27.49), makeProduct('second', 'coach-a', 69.95)])
  assert.equal((await state.run({ items: [{ productId: 'second' }, { productId: 'first' }, { productId: 'second' }] })).status, 200)
  assert.deepEqual(state.orders[0].reference.items.map(item => item.productId), ['second', 'first'])
  assert.deepEqual(state.sessions[0].line_items.map(item => item.price_data.unit_amount), [6995, 2749])
})

test('another coach discount cannot reduce product checkout price', async () => {
  const state = productFixture([makeProduct('visible', 'coach-a', 29)], makeDiscount('coach-b'))
  assert.equal((await state.run({ productId: 'visible', discountId: 'synthetic-discount' })).status, 409)
  assert.deepEqual(state.sessions, [])
})

test('mixed-coach cart cannot collect a platform-only payment with no coach settlement', async () => {
  const state = productFixture([makeProduct('first', 'coach-a', 29), makeProduct('second', 'coach-b', 49)], makeDiscount('coach-a'))
  assert.equal((await state.run({ items: [{ productId: 'first' }, { productId: 'second' }], discountId: 'synthetic-discount' })).status, 409)
  assert.deepEqual(state.sessions, [])
  assert.deepEqual(state.readinessChecks, [])
})

test('legitimate own-coach product discount remains usable', async () => {
  const discount = { ...makeDiscount('coach-a'), value: 20 }
  const state = productFixture([makeProduct('visible', 'coach-a', 29)], discount)
  assert.equal((await state.run({ productId: 'visible', discountId: 'synthetic-discount' })).status, 200)
  assert.equal(state.sessions[0].line_items[0].price_data.unit_amount, 2320)
})

function coachingFixture(discount, priceCents = 8000, subscription = null, readinessFailure = null) {
  const bookings = []
  const sessions = []
  const confirmations = []
  const database = {
    auth: { getUser: async () => ({ data: { user: buyer } }) },
    from(table) {
      assert.ok(['coaching_offers', 'discounts', 'creator_profiles', 'bookings', 'subscriptions'].includes(table))
      let inserted = false
      return {
        select() { return this }, eq() { return this }, update() { return this }, in() { return this }, gte() { return this },
        insert(data) { assert.equal(table, 'bookings'); inserted = true; bookings.push(data); return this },
        async maybeSingle() { return { data: null, error: null } },
        async single() {
          const data = table === 'coaching_offers'
            ? { is_enabled: true, price_cents: priceCents, duration_minutes: 60 }
            : table === 'discounts' ? discount
              : table === 'creator_profiles' ? { display_name: 'Synthetic coach', stripe_account_id: null, stripe_account_active: false }
                : table === 'subscriptions' ? subscription : inserted ? { id: 'synthetic-booking' } : null
          return { data, error: null }
        },
        then(resolve, reject) { return Promise.resolve({ error: null, count: 0 }).then(resolve, reject) },
      }
    },
  }
  const route = loadRoute('../src/app/api/coaching/book/route.ts', {
    '@/lib/discounts': discountReservationFixture(discount),
    '@/lib/supabase/server': { createClient: async () => database, createServiceClient: async () => database },
    '@/lib/coaching-booking': {
      isValidCoachingDuration: minutes => minutes === 60,
      validateCoachingSlot: async () => ({ ok: true, scheduledAt: '2026-10-05T12:00:00.000Z', bufferMinutes: 0 }),
    },
    '@/lib/coaching-confirmation': { provisionConfirmedCoachingBooking: async id => confirmations.push(id) },
    '@/lib/coaching-slots': { berlinDateTimeToIso: () => '2026-10-05T12:00:00.000Z' },
    '@/lib/coaching-checkout': { COACHING_RESERVATION_MINUTES: 31, startOrResumeCoachingCheckout: async ({ bookingId, buyerId }) => {
      assert.equal(bookingId, 'synthetic-booking'); assert.equal(buyerId, buyer.id)
      sessions.push({ line_items: [{ price_data: { unit_amount: bookings.at(-1).price_cents } }] })
      return { status: 200, bookingId, checkoutUrl: 'https://checkout.stripe.com/synthetic' }
    } },
    '@/lib/subscription-entitlement': loadRoute('../src/lib/subscription-entitlement.ts', {}),
    '@/lib/stripe/connect-readiness': connectReadinessFixture({ failure: readinessFailure }),
    '@/lib/stripe/platformFee': { calculateArdorePlatformFee: cents => Math.round(cents / 10) },
    '@/lib/stripe/server': { stripe: { checkout: { sessions: { create: async data => { sessions.push(data); return { id: 'synthetic-session', url: 'https://checkout.stripe.com/synthetic' } } } } } },
  })
  return {
    bookings, sessions, confirmations,
    run: () => route.POST({ json: async () => ({ creatorId: 'coach-a', date: '2026-10-05', time: '14:00', name: 'Synthetic buyer', email: buyer.email, discountId: discount?.id, subscriptionId: subscription?.id }) }),
  }
}

test('foreign 100 percent session discount cannot grant unpaid coaching entitlement', async () => {
  const state = coachingFixture(makeDiscount('coach-b'))
  assert.equal((await state.run()).status, 409)
  assert.deepEqual(state.bookings, [])
  assert.deepEqual(state.sessions, [])
  assert.deepEqual(state.confirmations, [])
})

test('paid product checkout freezes commercial amounts and settles separately to a freshly verified coach', async () => {
  const state = productFixture([makeProduct('visible', 'coach-a', 27.49)])
  assert.equal((await state.run({ productId: 'visible', stripe_account_id: 'acct_attacker', application_fee_amount: 0 })).status, 200)
  assert.deepEqual(state.readinessChecks, ['coach-a'])
  assert.equal(state.sessions[0].payment_intent_data.transfer_data, undefined)
  assert.equal(state.sessions[0].payment_intent_data.application_fee_amount, undefined)
  assert.equal(state.sessions[0].payment_intent_data.on_behalf_of, 'acct_syntheticReady')
  assert.deepEqual(state.sessions[0].invoice_creation.invoice_data.issuer, { type: 'account', account: 'acct_syntheticReady' })
  assert.equal(state.sessions[0].billing_address_collection, 'required')
  assert.deepEqual(state.sessions[0].automatic_tax, {
    enabled: true, liability: { type: 'account', account: 'acct_syntheticReady' },
  })
  assert.equal(state.sessions[0].line_items[0].price_data.tax_behavior, 'inclusive')
  assert.equal(state.sessions[0].line_items[0].price_data.product_data.tax_code, 'txcd_10000000')
  assert.equal(state.sessions[0].branding_settings.display_name, 'Testcoach')
  assert.deepEqual(state.sessions[0].payment_intent_data.metadata, state.sessions[0].metadata)
  assert.equal(state.sessions[0].metadata.ardore_order_id, 'synthetic-order')
  assert.equal(state.sessions[0].payment_intent_data.transfer_group, 'ardore-order-synthetic-order')
  assert.deepEqual(state.sessionOptions, [{ idempotencyKey: 'ardore-order-checkout-synthetic-order-v1' }])
  assert.deepEqual({ ...state.orders[0], service: 'service', reference: { ...state.orders[0].reference, withdrawalConsentAt: 'timestamp' } }, {
    service: 'service', id: state.orders[0].id, kind: 'products', buyerId: buyer.id, creatorId: 'coach-a',
    accountId: 'acct_syntheticReady', grossCents: 2749, livemode: false,
    reference: { coachIsStripeMerchant: true, coachStripeTax: true, items: [{ productId: 'visible', amountCents: 2749 }], withdrawalConsentAt: 'timestamp', withdrawalConsentVersion: 'widerruf-v1' },
  })
  assert.deepEqual(state.registrations.map(input => ({ orderId: input.orderId, sessionId: input.sessionId })), [{ orderId: 'synthetic-order', sessionId: 'cs_synthetic' }])
})

test('paid product checkout refuses a missing coach billing address before creating an order', async () => {
  const state = productFixture([makeProduct('visible', 'coach-a', 27.49)], null, null, [], null, null, null)
  assert.equal((await state.run({ productId: 'visible' })).status, 409)
  assert.equal(state.orders.length, 0)
  assert.equal(state.sessions.length, 0)
})

for (const taxConfig of [{ codes: {} }, { registration: false }]) {
  test(`paid sandbox checkout refuses incomplete coach tax setup ${JSON.stringify(taxConfig)}`, async () => {
    const state = productFixture([makeProduct('visible', 'coach-a', 27.49)], null, null, [], null, null, undefined, taxConfig)
    assert.equal((await state.run({ productId: 'visible', tax_code: 'txcd_10000000' })).status, 409)
    assert.equal(state.orders.length, 0)
    assert.equal(state.sessions.length, 0)
  })
}

test('explicitly configured small-business coach issues a tax-exempt invoice with the § 19 notice', async () => {
  const state = productFixture([makeProduct('visible', 'coach-a', 20)], null, null, [], null, null, undefined,
    { smallBusiness: true, registration: false, codes: {} })
  assert.equal((await state.run({ productId: 'visible' })).status, 200)
  assert.equal(state.orders[0].reference.coachSmallBusiness, true)
  assert.equal(state.orders[0].reference.coachStripeTax, undefined)
  assert.equal(state.sessions[0].automatic_tax, undefined)
  assert.equal(state.sessions[0].line_items[0].price_data.unit_amount, 2000)
  assert.equal(state.sessions[0].invoice_creation.invoice_data.footer, smallBusinessExemptionNotice)
  assert.equal(state.sessions[0].invoice_creation.invoice_data.metadata.ardore_tax_treatment, 'de_small_business')
})

test('conflicting active tax registration blocks the sandbox small-business checkout', async () => {
  const state = productFixture([makeProduct('visible', 'coach-a', 20)], null, null, [], null, null, undefined,
    { smallBusiness: true })
  assert.equal((await state.run({ productId: 'visible' })).status, 409)
  assert.equal(state.orders.length, 0)
  assert.equal(state.sessions.length, 0)
})

test('free coach-priced products do not require payout eligibility or create monetary Stripe fields', async () => {
  const state = productFixture([makeProduct('free', 'coach-a', 0)], null, { code: 'connect_account_missing', status: 409 })
  assert.equal((await state.run({ productId: 'free' })).status, 200)
  assert.deepEqual(state.readinessChecks, [])
  assert.equal(state.orders[0].accountId, null)
  assert.equal(state.orders[0].grossCents, 0)
  assert.deepEqual(state.orders[0].reference.items, [{ productId: 'free', amountCents: 0 }])
  assert.equal(state.sessions[0].payment_intent_data, undefined)
  assert.equal(state.sessions[0].line_items[0].price_data.unit_amount, 0)
})

for (const failure of [
  { code: 'connect_account_missing', status: 409 },
  { code: 'connect_account_not_ready', status: 409 },
  { code: 'connect_mode_mismatch', status: 409 },
  { code: 'connect_provider_unavailable', status: 503 },
]) {
  test(`paid checkout is blocked for ${failure.code}, without inserting a booking or collecting money`, async () => {
    const product = productFixture([makeProduct('visible', 'coach-a', 29)], null, failure)
    assert.equal((await product.run({ productId: 'visible' })).status, failure.status)
    assert.deepEqual(product.sessions, [])
    const coaching = coachingFixture(null, 8000, null, failure)
    assert.equal((await coaching.run()).status, failure.status)
    assert.deepEqual(coaching.bookings, [])
    assert.deepEqual(coaching.sessions, [])
    const free = coachingFixture(null, 0, null, failure)
    assert.equal((await free.run()).status, 200)
    assert.equal(free.bookings[0].payment_status, 'not_required')
  })
}

test('coach can still legitimately offer 100 percent discount on their own service', async () => {
  const state = coachingFixture(makeDiscount('coach-a'))
  assert.equal((await state.run()).status, 200)
  assert.equal(state.bookings[0].price_cents, 0)
  assert.equal(state.bookings[0].status, 'confirmed')
  assert.equal(state.bookings[0].payment_status, 'not_required')
  assert.deepEqual(state.sessions, [])
  assert.deepEqual(state.confirmations, ['synthetic-booking'])
})

test('product or subscription-targeted discount cannot grant free coaching entitlement', async () => {
  for (const target of [{ target_product_id: 'synthetic-product' }, { target_tier_id: 'synthetic-tier' }]) {
    const state = coachingFixture({ ...makeDiscount('coach-a'), ...target })
    assert.equal((await state.run()).status, 409)
    assert.deepEqual(state.bookings, [])
    assert.deepEqual(state.confirmations, [])
  }
})

test('zero coach-controlled offer price remains a valid free booking', async () => {
  const state = coachingFixture(null, 0)
  assert.equal((await state.run()).status, 200)
  assert.equal(state.bookings[0].price_cents, 0)
  assert.equal(state.bookings[0].payment_status, 'not_required')
  assert.deepEqual(state.confirmations, ['synthetic-booking'])
})

const activeSubscription = () => ({
  id: 'synthetic-subscription', buyer_id: buyer.id, creator_id: 'coach-a', status: 'active',
  current_period_end: new Date(Date.now() + 86_400_000).toISOString(),
  stripe_subscription_id: 'sub_synthetic', stripe_livemode: true,
  subscription_tiers: { creator_id: 'coach-a', included_video_sessions: 2, video_session_period: 'month', included_session_duration_minutes: 60 },
})

test('test, expired, canceled, or foreign-tier subscriptions cannot grant included coaching sessions', async () => {
  const variants = [
    { ...activeSubscription(), stripe_livemode: false },
    { ...activeSubscription(), current_period_end: '2000-01-01T00:00:00.000Z' },
    { ...activeSubscription(), status: 'canceled' },
    { ...activeSubscription(), subscription_tiers: { ...activeSubscription().subscription_tiers, creator_id: 'coach-b' } },
  ]
  for (const subscription of variants) {
    const state = coachingFixture(null, 8000, subscription)
    assert.equal((await state.run()).status, 200)
    assert.equal(state.bookings[0].payment_status, 'pending')
    assert.equal(state.bookings[0].is_subscription_session, false)
    assert.equal(state.bookings[0].price_cents, 8000)
    assert.deepEqual(state.confirmations, [])
  }
})

test('trusted active live-paid and server-issued free subscriptions retain included coaching benefits', async () => {
  const variants = [
    activeSubscription(),
    { ...activeSubscription(), stripe_subscription_id: 'free_synthetic', stripe_livemode: null },
  ]
  for (const subscription of variants) {
    const state = coachingFixture(null, 8000, subscription)
    assert.equal((await state.run()).status, 200)
    assert.equal(state.bookings[0].payment_status, 'not_required')
    assert.equal(state.bookings[0].is_subscription_session, true)
    assert.equal(state.bookings[0].subscription_id, subscription.id)
    assert.equal(state.bookings[0].price_cents, 0)
    assert.deepEqual(state.sessions, [])
    assert.deepEqual(state.confirmations, ['synthetic-booking'])
  }
})

test('50 product UUIDs stay in the order and Stripe metadata remains bounded', async () => {
  const ids = Array.from({ length: 50 }, (_, index) =>
    'aaaaaaaa-aaaa-4aaa-8aaa-' + String(index).padStart(12, '0'))
  const state = productFixture(ids.map(id => makeProduct(id, 'coach-a', 1)))
  const items = ids.map(productId => ({ productId }))
  assert.equal((await state.run({ items })).status, 200)
  assert.equal(state.sessions[0].line_items.length, 50)
  assert.deepEqual(state.orders[0].reference.items.map(item => item.productId), ids)
  assert.equal(state.orders[0].reference.withdrawalConsentVersion, 'widerruf-v1')
  assert.deepEqual(Object.keys(state.sessions[0].metadata).sort(), ['ardore_order_id', 'buyer_id', 'creator_id'])
  assert.equal((await state.run({ items: [...items, items[0]] })).status, 400)
  assert.equal(state.sessions.length, 1)
})

test('checkout failures release discounts only before contacting Stripe', async () => {
  const discount = { ...makeDiscount('coach-a'), value: 20 }
  for (const failure of ['order', 'stripe']) {
    const state = productFixture([makeProduct('item', 'coach-a', 5)], discount, null, [], null, failure)
    assert.equal((await state.run({ productId: 'item', discountId: discount.id })).status, 503)
    assert.deepEqual(state.releases, failure === 'order' ? [state.orders[0].id] : [])
    assert.equal(state.sessions.length, failure === 'stripe' ? 1 : 0)
  }
})
