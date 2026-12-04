import assert from 'node:assert/strict'
import test from 'node:test'
import { loadUiComponent } from './fixtures/load-ui-component.mjs'

const fields = {
  id: '60da3948-a95b-4235-9cb1-ecd858ce7d75',
  buyerName: 'Fiktive Kundin',
  contactEmail: 'fiction@example.test',
  contractReference: 'Trainingsplan vom 2. Dezember',
}
const original = { step: 'details', ...fields }

function form(intent, changes = {}) {
  const data = new FormData()
  for (const [name, value] of Object.entries({ ...fields, ...changes, intent })) data.set(name, value)
  return data
}

function actionFixture(accept) {
  return loadUiComponent('src/app/widerruf/actions.ts', {
    '@/lib/supabase/server': { createServiceClient: async () => ({}) },
    '@/lib/digital-withdrawals': {
      ...loadUiComponent('src/lib/digital-withdrawals.ts', { '@/lib/email': {} }),
      acceptDigitalWithdrawal: accept,
    },
  }).submitWithdrawal
}

test('withdrawal shows a review before writing and only confirms valid submitted information', async () => {
  const accepted = []
  const submit = actionFixture(async (_service, input) => {
    accepted.push(input)
    return { id: fields.id, received_at: '2026-12-03T20:00:00Z', buyer_delivery_at: null }
  })
  assert.equal((await submit(original, form('confirm'))).step, 'review')
  assert.equal((await submit(original, form('review', { contactEmail: 'broken' }))).step, 'details')
  const review = await submit(original, form('review'))
  assert.equal(review.step, 'review')
  assert.equal((await submit(review, form('edit'))).step, 'details')
  assert.deepEqual(accepted, [])
  const result = await submit(review, form('confirm'))
  assert.equal(result.step, 'received')
  assert.equal(result.id, fields.id)
  assert.match(result.receivedAt, /21:00:00/)
  assert.equal(result.emailSent, false)
  assert.equal(result.contactEmail, '')
  assert.deepEqual(accepted, [fields])
})

test('a failed database write keeps the form at review with its stable request ID', async () => {
  const submit = actionFixture(async () => { throw new Error('test DB outage') })
  const result = await submit({ ...original, step: 'review' }, form('confirm'))
  assert.equal(result.step, 'review')
  assert.equal(result.id, fields.id)
  assert.match(result.error, /Versuche es erneut/)
  assert.equal(result.receivedAt, undefined)
  assert.notEqual((await submit(result, form('edit'))).id, fields.id)
})

test('a mail error preserves the withdrawal and the support inbox is notified only once', async t => {
  const configuredInbox = process.env.ARDORE_WITHDRAWAL_SUPPORT_EMAIL
  delete process.env.ARDORE_WITHDRAWAL_SUPPORT_EMAIL
  t.after(() => {
    if (configuredInbox !== undefined) process.env.ARDORE_WITHDRAWAL_SUPPORT_EMAIL = configuredInbox
  })
  const emails = []
  const writes = []
  const entry = {
    id: fields.id, buyer_name: fields.buyerName, contact_email: fields.contactEmail,
    contract_reference: fields.contractReference, received_at: new Date().toISOString(),
    automatic_confirmation: true, buyer_delivery_at: null, support_delivery_at: null,
  }
  const service = {
    rpc(name, payload) {
      assert.ok(['submit_digital_withdrawal', 'claim_digital_withdrawal_mail'].includes(name))
      assert.equal(payload.p_id, fields.id)
      return { maybeSingle: async () => ({ data: entry }) }
    },
    from(name) {
      assert.equal(name, 'digital_withdrawal_requests')
      return {
        update(values) {
          writes.push(values)
          return {
            eq() { return this }, lte() { return this }, or() { return this },
            select() { return this }, maybeSingle: async () => ({ data: entry }),
            is: async () => { Object.assign(entry, values); return { error: null } },
          }
        },
        select(_columns, options) {
          if (options?.head) return {
            lt() { return this }, is() { return this }, or: async () => ({ count: 1 }),
          }
          return this
        },
        lte() { return this }, or() { return this },
        gte() { return this }, order() { return this }, limit() { return this },
        returns: async () => ({ data: [entry] }),
      }
    },
  }
  const mod = loadUiComponent('src/lib/digital-withdrawals.ts', {
    '@/lib/email': { FROM: 'test@example.test', async sendEmail(payload, options) {
      emails.push({ payload, options })
      if (emails.length === 1) throw new Error('synthetic mail failure')
    } },
  })
  const saved = await mod.acceptDigitalWithdrawal(service, fields)
  assert.equal(saved.id, fields.id)
  assert.equal(saved.buyer_delivery_at, null)
  assert.deepEqual(await mod.retryDigitalWithdrawalMail(service), { attempted: 1, pending: 0, manual: 1 })
  const buyerEmails = emails.filter(({ payload }) => payload.to === fields.contactEmail)
  assert.equal(buyerEmails.length, 2)
  assert.deepEqual(buyerEmails[0].options, buyerEmails[1].options)
  assert.match(buyerEmails[1].payload.text, /Trainingsplan vom 2. Dezember/)
  assert.match(buyerEmails[1].payload.text, /Hiermit widerrufe ich/)
  const supportEmails = emails.filter(({ payload }) => payload.to === 'ardore.health@gmail.com')
  assert.equal(supportEmails.length, 1)
  assert.match(supportEmails[0].payload.text, new RegExp(fields.id))
  assert.ok(!supportEmails[0].payload.text.includes(fields.contactEmail))
  assert.ok(!supportEmails[0].payload.text.includes(fields.contractReference))
  assert.ok(writes.some(write => write.buyer_delivery_at))
})
