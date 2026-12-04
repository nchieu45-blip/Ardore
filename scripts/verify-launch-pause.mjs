import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server.js'
import { loadUiComponent } from './fixtures/load-ui-component.mjs'

const origin = 'https://www.ardore-health.com'
const id = '42aa7055-728e-45ff-8d1c-302f0a442c47'

function fixture(paused = true, digitalPurchasesOpen = !paused) {
  let authChecks = 0
  const { proxy } = loadUiComponent('src/proxy.ts', {
    '@/lib/launch-pause': {
      isLaunchPaused: () => paused,
      areDigitalPurchasesOpen: () => digitalPurchasesOpen,
    },
    '@supabase/ssr': {
      createServerClient: () => ({
        auth: {
          async getUser() {
            authChecks++
            return { data: { user: null } }
          },
        },
      }),
    },
  })
  return {
    request: (method, path) => proxy(new NextRequest(origin + path, { method })),
    get authChecks() { return authChecks },
  }
}

test('pause forwards existing customer actions through the session check', async () => {
  const app = fixture()
  const requests = [
    ['GET', `/api/products/${id}/download`],
    ['HEAD', `/api/products/${id}/download`],
    ['GET', `/api/subscriptions/${id}/cancel`],
    ['POST', `/api/subscriptions/${id}/cancel`],
    ['POST', '/api/account/delete'],
    ['POST', '/api/messages'],
    ['POST', '/api/chat-last-read'],
    ['POST', '/widerruf'],
  ]
  for (const [method, path] of requests) {
    assert.equal((await app.request(method, path)).headers.get('x-middleware-next'), '1', `${method} ${path}`)
  }
  assert.equal(app.authChecks, requests.length)
})

test('pause blocks booking, checkout and methods outside the customer exceptions', async () => {
  const app = fixture()
  const requests = [
    ['POST', '/api/stripe/checkout'],
    ['GET', '/api/stripe/purchase-status'],
    ['GET', '/api/purchases'],
    ['GET', '/api/discounts/validate?type=products'],
    ['POST', '/api/stripe/subscription'],
    ['GET', '/api/coaching/slots'],
    ['POST', '/api/coaching/book'],
    ['POST', '/api/coaching/retry'],
    ['GET', `/api/video-classes/${id}/availability`],
    ['POST', `/api/video-classes/${id}/book`],
    ['POST', `/api/video-classes/reservations/${id}/retry`],
    ['PATCH', `/api/products/${id}`],
    ['POST', `/api/products/${id}/download`],
    ['DELETE', `/api/subscriptions/${id}/cancel`],
    ['POST', '/api/messages/archive'],
    ['POST', '/buyer/settings'],
    ['POST', '/widerruf/sonstiges'],
  ]
  for (const [method, path] of requests) {
    const response = await app.request(method, path)
    assert.equal(response.status, 503, `${method} ${path}`)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
  }
  assert.equal(app.authChecks, 0)
})

test('opening digital purchases forwards only their required operations through the session check', async () => {
  const app = fixture(true, true)
  const allowed = [
    ['POST', '/api/stripe/checkout'],
    ['GET', '/api/stripe/purchase-status'],
    ['HEAD', '/api/purchases'],
    ['GET', '/api/purchases'],
    ['GET', '/api/discounts/validate?type=products'],
    ['GET', `/api/products/${id}/download`],
    ['POST', `/api/subscriptions/${id}/cancel`],
    ['POST', '/api/account/delete'],
    ['POST', '/api/messages'],
  ]
  for (const [method, path] of allowed) {
    assert.equal((await app.request(method, path)).headers.get('x-middleware-next'), '1', `${method} ${path}`)
  }
  assert.equal(app.authChecks, allowed.length)
})

test('opening digital purchases keeps new subscriptions, coaching and other methods paused', async () => {
  const app = fixture(true, true)
  const blocked = [
    ['POST', '/api/stripe/subscription?type=products'],
    ['GET', '/api/coaching/slots'],
    ['POST', '/api/coaching/book?type=products'],
    ['POST', '/api/coaching/retry'],
    ['POST', '/api/coaching/reschedule'],
    ['GET', `/api/video-classes/${id}/availability`],
    ['POST', `/api/video-classes/${id}/book`],
    ['POST', `/api/video-classes/reservations/${id}/retry`],
    ['GET', '/api/discounts/validate?type=subscriptions'],
    ['GET', '/api/discounts/validate?type=sessions'],
    ['GET', '/api/discounts/validate'],
    ['GET', '/api/stripe/checkout'],
    ['POST', '/api/stripe/checkout/other'],
    ['POST', '/api/stripe/purchase-status'],
    ['POST', '/api/purchases'],
    ['POST', '/api/discounts/validate?type=products'],
  ]
  for (const [method, path] of blocked) {
    const response = await app.request(method, path)
    assert.equal(response.status, 503, `${method} ${path}`)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
  }
  assert.equal(app.authChecks, 0)
})

test('public pages, Stripe webhooks and scheduled jobs still pass during the pause', async () => {
  const app = fixture()
  for (const [method, path] of [
    ['GET', '/marketplace'],
    ['POST', '/api/webhooks/stripe'],
    ['GET', '/api/cron/coaching-payments'],
  ]) {
    assert.equal((await app.request(method, path)).headers.get('x-middleware-next'), '1')
  }
  assert.equal((await app.request('GET', '/buyer/library')).status, 307)
})

test('checkout is forwarded when the sandbox is open', async () => {
  const app = fixture(false)
  assert.equal((await app.request('POST', '/api/stripe/checkout')).headers.get('x-middleware-next'), '1')
})
