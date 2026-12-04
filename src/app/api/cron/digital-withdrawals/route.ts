import { cronJson, isCronAuthorized } from '@/lib/cron'
import { retryDigitalWithdrawalMail } from '@/lib/digital-withdrawals'
import { createServiceClient } from '@/lib/supabase/server'

export async function GET(request: Request) {
  if (!isCronAuthorized(request)) return cronJson({ error: 'Unauthorized' }, 401)
  try {
    const result = await retryDigitalWithdrawalMail(await createServiceClient())
    return cronJson(result, result.pending || result.manual ? 503 : 200)
  } catch {
    return cronJson({ error: 'Withdrawal delivery retry failed' }, 503)
  }
}
