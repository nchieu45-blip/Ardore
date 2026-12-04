import { cronJson, isCronAuthorized } from '@/lib/cron'
import { retryDigitalPurchaseReceipts } from '@/lib/digital-purchase-receipts'
import { createServiceClient } from '@/lib/supabase/server'

export async function GET(request: Request) {
  if (!isCronAuthorized(request)) return cronJson({ error: 'Unauthorized' }, 401)
  try {
    const result = await retryDigitalPurchaseReceipts(await createServiceClient())
    return cronJson(result, result.pending || result.manual ? 503 : 200)
  } catch {
    return cronJson({ error: 'Purchase receipt delivery retry failed' }, 503)
  }
}
