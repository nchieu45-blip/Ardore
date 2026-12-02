import assert from 'node:assert/strict'
import Stripe from 'stripe'
import { smallBusinessExemptionNotice } from '../src/lib/stripe/small-business-invoice.mjs'

assert.equal(process.argv.length, 7, 'Usage: node scripts/issue-local-small-business-credit-note.mjs <sandbox-account> <invoice> <invoice-line> <refund-cents> <operation-id>')
const [sandboxAccount, invoiceId, invoiceLineId, cents, operationId] = process.argv.slice(2)
assert.match(sandboxAccount ?? '', /^acct_[A-Za-z0-9]+$/)
assert.match(invoiceId ?? '', /^in_[A-Za-z0-9]+$/)
assert.match(invoiceLineId ?? '', /^il_[A-Za-z0-9]+$/)
assert.match(cents ?? '', /^[1-9][0-9]{0,8}$/)
assert.match(operationId ?? '', /^[A-Za-z0-9_-]{1,60}$/)

process.loadEnvFile('.env.local')
assert.match(process.env.STRIPE_SECRET_KEY ?? '', /^(sk|rk)_test_/)
for (const variable of ['NEXT_PUBLIC_APP_URL', 'NEXT_PUBLIC_SUPABASE_URL']) {
  assert.match(process.env[variable] ?? '', /^http:\/\/(127\.0\.0\.1|localhost)(:[0-9]+)?\/?$/)
}
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: '2026-04-22.dahlia' })
assert.equal((await stripe.accounts.retrieve()).id, sandboxAccount)
const invoice = await stripe.invoices.retrieve(invoiceId)
const accounts = JSON.parse(process.env.ARDORE_LOCAL_SMALL_BUSINESS_ACCOUNTS ?? '[]')
assert(Array.isArray(accounts))
assert.equal(invoice.livemode, false)
assert.equal(invoice.status, 'paid')
assert.equal(invoice.issuer.type, 'account')
assert(typeof invoice.issuer.account === 'string' && accounts.includes(invoice.issuer.account))
assert.equal(invoice.customer_address?.country, 'DE')
assert.equal(invoice.currency, 'eur')
assert.equal(invoice.metadata?.ardore_tax_treatment, 'de_small_business')
assert.equal(invoice.footer, smallBusinessExemptionNotice)
assert(!invoice.automatic_tax.enabled && (invoice.total_taxes ?? []).every(tax => tax.amount === 0))

const note = await stripe.creditNotes.create({
  invoice: invoice.id,
  lines: [{ type: 'invoice_line_item', invoice_line_item: invoiceLineId, amount: Number(cents) }],
  refund_amount: Number(cents),
  reason: 'order_change',
  memo: smallBusinessExemptionNotice,
  email_type: 'none',
}, { idempotencyKey: `ardore-local-small-business-${invoice.id}-${operationId}` })
assert.equal(note.livemode, false)
console.log(JSON.stringify({ number: note.number, amountCents: note.amount, id: note.id }))
