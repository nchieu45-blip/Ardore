import 'server-only'

export function isLaunchPaused(): boolean {
  // Keep the same exception for the isolated Supabase/Stripe sandbox.
  const isolatedSupabase = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/
  const sandboxStripeKey = /^(sk|rk)_test_/
  return !(
    isolatedSupabase.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '')
    && sandboxStripeKey.test(process.env.STRIPE_SECRET_KEY ?? '')
  )
}

export function areDigitalPurchasesOpen(): boolean {
  // Keep the isolated local sandbox open. Elsewhere require an explicit
  // opt-in and prevent test purchases against a shared database.
  return !isLaunchPaused() || (
    process.env.ARDORE_DIGITAL_PURCHASES_ENABLED === 'true'
    && process.env.ARDORE_DIGITAL_DE_RADAR_VERIFIED === 'true'
    && /^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY ?? '')
  )
}
