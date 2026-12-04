import assert from 'node:assert/strict'
import test from 'node:test'
import { loadUiComponent } from './fixtures/load-ui-component.mjs'

function fixture() {
  const receipt = {
    order_id: 'stored-order', product_id: 'stored-product', buyer_id: 'stored-buyer',
    product_title: 'Trainingsplan', coach_name: 'Testcoach', amount_cents: 1190,
    withdrawal_consent_at: '2026-12-03T19:00:00Z', sent_at: null,
    recipient_email: null, recipient_name: null,
  }
  const buyer = {
    email: 'buyer@example.test', email_confirmed_at: '2026-12-03T18:00:00Z',
    user_metadata: { full_name: 'Testkunde' },
  }
  const sent = []
  let failed = false
  let leased = false
  let manual = 0
  const service = {
    rpc(name, payload) {
      assert.equal(name, 'claim_digital_purchase_receipt')
      assert.deepEqual(payload, { p_order_id: receipt.order_id, p_product_id: receipt.product_id })
      return { async maybeSingle() {
        if (leased || receipt.sent_at) return { data: null }
        leased = true
        return { data: { ...receipt } }
      } }
    },
    auth: { admin: { async getUserById(id) {
      assert.equal(id, receipt.buyer_id)
      return { data: { user: buyer } }
    } } },
    from(table) {
      assert.equal(table, 'digital_purchase_receipts')
      let head = false
      let changed
      const key = { order_id: receipt.order_id, product_id: receipt.product_id }
      return {
        select(_columns, options) { head = options?.head ?? false; return this },
        update(values) { changed = values; return this },
        eq() { return this }, is() { return this }, lte() { return this },
        gte() { return this }, lt() { return this }, order() { return this }, limit() { return this },
        async maybeSingle() { Object.assign(receipt, changed); return { data: key } },
        then(resolve, reject) {
          if (changed) Object.assign(receipt, changed)
          return Promise.resolve(head ? { count: manual } : { data: receipt.sent_at ? [] : [key] }).then(resolve, reject)
        },
      }
    },
  }
  const worker = loadUiComponent('src/lib/digital-purchase-receipts.ts', {
    '@/lib/app-url': { appOrigin: () => 'https://www.ardore-health.com' },
    '@/lib/email/send': { async sendPurchaseReceipt(to, data, key) {
      sent.push({ to, data, key })
      if (failed) throw new Error('test mail failure')
    } },
  })
  return {
    receipt, buyer, sent,
    failMail(value) { failed = value },
    setManual(value) { manual = value },
    expireLease() { leased = false },
    deliver: () => worker.deliverDigitalPurchaseReceiptsForOrder(service, receipt.order_id),
    retry: () => worker.retryDigitalPurchaseReceipts(service),
  }
}

test('a provider error is retried once with the same purchase snapshot and idempotency key', async () => {
  const f = fixture()
  f.failMail(true)
  assert.deepEqual(await f.deliver(), { attempted: 1, pending: 1 })
  assert.equal(f.receipt.sent_at, null)
  assert.equal(f.receipt.recipient_email, f.buyer.email)
  assert.deepEqual(await f.retry(), { attempted: 1, pending: 0, manual: 0 })
  assert.equal(f.sent.length, 1)

  f.failMail(false)
  f.expireLease()
  f.buyer.user_metadata.full_name = 'Angezeigter Name geändert'
  assert.deepEqual(await f.retry(), { attempted: 1, pending: 0, manual: 0 })
  assert.deepEqual(f.sent[0], f.sent[1])
  assert.equal(f.sent[1].data.amountPaid, 11.9)
  assert.equal(f.sent[1].data.orderReference, f.receipt.order_id)
  assert.equal(f.sent[1].data.withdrawalConsentAt, f.receipt.withdrawal_consent_at)
  assert.ok(f.receipt.sent_at)
  assert.equal(f.receipt.recipient_email, null)
  assert.deepEqual(await f.retry(), { attempted: 0, pending: 0, manual: 0 })
  assert.equal(f.sent.length, 2)
})

test('an address change after an uncertain send does not resend to either address', async () => {
  const f = fixture()
  f.failMail(true)
  await f.deliver()
  f.expireLease()
  f.failMail(false)
  f.buyer.email = 'new-address@example.test'
  f.setManual(1)
  assert.deepEqual(await f.retry(), { attempted: 1, pending: 1, manual: 1 })
  assert.equal(f.sent.length, 1)
  assert.equal(f.receipt.sent_at, null)
})

test('the outbox never sends to an unconfirmed address', async () => {
  const f = fixture()
  f.buyer.email_confirmed_at = null
  assert.equal((await f.deliver()).pending, 1)
  assert.deepEqual(f.sent, [])
})
