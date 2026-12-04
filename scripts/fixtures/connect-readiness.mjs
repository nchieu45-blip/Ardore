// Route tests isolate provider readiness; verify-connect-readiness.mjs exercises
// the actual Stripe/database ownership, eligibility, and mode checks.
export class SyntheticConnectReadinessError extends Error {
  constructor(code, status = 409) {
    super('Dieser Coach kann momentan keine Zahlungen annehmen.')
    this.code = code
    this.status = status
  }
}

export function connectReadinessFixture({ failure = null, accountId = 'acct_syntheticReady', sellerName, livemode = false, onCheck = () => {}, supportAddress = { line1: 'Testweg 1', city: 'Berlin', postal_code: '10115', country: 'DE' } } = {}) {
  return {
    ConnectReadinessError: SyntheticConnectReadinessError,
    configuredStripeLivemode: () => livemode,
    async requirePublishedCoach() {},
    async requirePayoutReadyCoach(service, creatorId) {
      onCheck(service, creatorId)
      if (failure) throw new SyntheticConnectReadinessError(failure.code, failure.status)
      return {
        creatorId, accountId, livemode, ready: true,
        account: {
          business_profile: { name: sellerName, support_address: supportAddress },
          settings: { invoices: { default_account_tax_ids: ['txi_synthetic'] } },
        },
        v2Account: { display_name: 'Testcoach' },
      }
    },
  }
}
