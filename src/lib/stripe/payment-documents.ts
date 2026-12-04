import type Stripe from 'stripe'

export type DocumentPayment = {
  stripe_charge_id: string
  stripe_invoice_id: string | null
  stripe_checkout_session_id: string | null
  stripe_payment_intent_id: string
  stripe_livemode: boolean
  gross_cents: number
}

function stripeUrl(value: string | null | undefined) {
  if (!value) return null
  const url = new URL(value)
  return url.protocol === 'https:' && url.hostname.endsWith('.stripe.com') ? value : null
}

// Call only with a settlement selected for the signed-in buyer and configured mode.
export async function paymentDocuments(stripe: Stripe, payment: DocumentPayment, options?: Stripe.RequestOptions) {
  const charge = await stripe.charges.retrieve(payment.stripe_charge_id, {}, options)
  const intentId = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id
  if (!charge.paid || !charge.captured || charge.livemode !== payment.stripe_livemode
    || intentId !== payment.stripe_payment_intent_id || charge.amount_captured !== payment.gross_cents || charge.currency !== 'eur') return null

  let invoiceId = payment.stripe_invoice_id
  if (!invoiceId && payment.stripe_checkout_session_id) {
    const session = await stripe.checkout.sessions.retrieve(payment.stripe_checkout_session_id, {}, options)
    if (session.payment_status === 'paid' && session.livemode === payment.stripe_livemode
      && session.payment_intent === intentId && session.currency === 'eur' && session.amount_total === charge.amount_captured) {
      invoiceId = typeof session.invoice === 'string' ? session.invoice : session.invoice?.id ?? null
    }
  }

  const invoice = invoiceId ? await stripe.invoices.retrieve(invoiceId, {}, options) : null
  const paidInvoice = invoice?.status === 'paid' && invoice.livemode === charge.livemode
    && invoice.currency === charge.currency && invoice.amount_remaining === 0
    && invoice.amount_paid === charge.amount_captured && invoice.customer === charge.customer ? invoice : null
  const credits = paidInvoice && charge.amount_refunded > 0
    ? await stripe.creditNotes.list({ invoice: paidInvoice.id, limit: 20 }, options)
    : null

  return {
    paidCents: charge.amount_captured,
    refundedCents: charge.amount_refunded,
    invoiceNumber: paidInvoice?.number,
    invoicePdf: stripeUrl(paidInvoice?.invoice_pdf),
    // Stripe exposes the PDF receipt download on its hosted invoice page.
    receiptPage: stripeUrl(paidInvoice?.hosted_invoice_url),
    onlineReceipt: stripeUrl(charge.receipt_url),
    creditNotes: credits?.data.filter(note => note.status === 'issued' && note.livemode === charge.livemode)
      .map(note => ({ number: note.number, pdf: stripeUrl(note.pdf) })) ?? [],
  }
}
