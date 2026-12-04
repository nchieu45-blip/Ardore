import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { appOrigin } from '@/lib/app-url'
import { sendPurchaseReceipt } from '@/lib/email/send'

const table = 'digital_purchase_receipts'
type ReceiptKey = { order_id: string; product_id: string }
type Receipt = ReceiptKey & {
  buyer_id: string
  product_title: string
  coach_name: string
  amount_cents: number
  withdrawal_consent_at: string | null
  recipient_email: string | null
  recipient_name: string | null
}

async function deliverReceipt(service: SupabaseClient, key: ReceiptKey): Promise<boolean> {
  const { data: receipt, error } = await service.rpc('claim_digital_purchase_receipt', {
    p_order_id: key.order_id,
    p_product_id: key.product_id,
  }).maybeSingle<Receipt>()
  if (error) return false
  if (!receipt) return true

  const { data, error: recipientError } = await service.auth.admin.getUserById(receipt.buyer_id)
  const buyer = data?.user
  if (recipientError || !buyer?.email || !buyer.email_confirmed_at) return false
  if (receipt.recipient_email && buyer.email !== receipt.recipient_email) return false

  const buyerName = receipt.recipient_name
    ?? (typeof buyer.user_metadata?.full_name === 'string' ? buyer.user_metadata.full_name : 'Kunde')
  if (receipt.recipient_email === null) {
    // Keep retries identical even if the display name changes while a delivery
    // is in flight. A changed verified address needs operator reconciliation.
    const { data: snapshot, error: snapshotError } = await service.from(table)
      .update({ recipient_email: buyer.email, recipient_name: buyerName })
      .eq('order_id', receipt.order_id).eq('product_id', receipt.product_id)
      .is('recipient_email', null).is('sent_at', null).is('handled_at', null)
      .select('order_id').maybeSingle()
    if (snapshotError || !snapshot) return false
  }

  await sendPurchaseReceipt(buyer.email, {
    buyerName,
    productTitle: receipt.product_title,
    creatorName: receipt.coach_name,
    amountPaid: receipt.amount_cents / 100,
    libraryUrl: new URL('/buyer/library', appOrigin()).href,
    withdrawalConsentAt: receipt.withdrawal_consent_at ?? undefined,
    orderReference: receipt.order_id,
  }, `ardore-purchase-${receipt.order_id}-${receipt.product_id}`)

  const { error: completionError } = await service.from(table)
    .update({ sent_at: new Date().toISOString(), recipient_email: null, recipient_name: null })
    .eq('order_id', receipt.order_id).eq('product_id', receipt.product_id).is('sent_at', null)
  return !completionError
}

async function deliverBatch(service: SupabaseClient, rows: ReceiptKey[]) {
  let pending = 0
  for (const key of rows) {
    if (!await deliverReceipt(service, key).catch(() => false)) pending++
  }
  return { attempted: rows.length, pending }
}

export async function deliverDigitalPurchaseReceiptsForOrder(service: SupabaseClient, orderId: string) {
  const { data, error } = await service.from(table).select('order_id,product_id')
    .eq('order_id', orderId).is('sent_at', null).is('handled_at', null)
  if (error) throw new Error('digital_purchase_receipt_lookup_failed')
  return deliverBatch(service, data ?? [])
}

export async function retryDigitalPurchaseReceipts(service: SupabaseClient) {
  const now = new Date()
  const cutoff = new Date(now.getTime() - 20 * 60 * 60 * 1000).toISOString()
  const [due, manual] = await Promise.all([
    service.from(table).select('order_id,product_id').is('sent_at', null).is('handled_at', null)
      .lte('mail_after', now.toISOString()).gte('created_at', cutoff).order('mail_after').limit(8),
    service.from(table).select('order_id', { count: 'exact', head: true })
      .is('sent_at', null).is('handled_at', null).lt('created_at', cutoff),
  ])
  if (due.error || manual.error) throw new Error('digital_purchase_receipt_retry_lookup_failed')
  return { ...await deliverBatch(service, due.data ?? []), manual: manual.count ?? 0 }
}
