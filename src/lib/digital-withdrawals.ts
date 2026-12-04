import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { FROM, sendEmail } from '@/lib/email'

export const withdrawalFields = z.object({
  id: z.uuid(),
  buyerName: z.string().trim().min(2).max(120),
  contactEmail: z.email().max(254),
  contractReference: z.string().trim().min(2).max(300),
})

export type WithdrawalFields = z.infer<typeof withdrawalFields>

type WithdrawalRow = {
  id: string
  buyer_name: string
  contact_email: string
  contract_reference: string
  received_at: string
  buyer_delivery_at: string | null
  support_delivery_at: string | null
  automatic_confirmation: boolean
}

const table = 'digital_withdrawal_requests'
const mailPending = 'and(automatic_confirmation.eq.true,buyer_delivery_at.is.null),support_delivery_at.is.null'

export function withdrawalReceivedAt(value: string) {
  return new Intl.DateTimeFormat('de-DE', {
    dateStyle: 'long', timeStyle: 'long', timeZone: 'Europe/Berlin',
  }).format(new Date(value))
}

export async function registerDigitalWithdrawal(service: SupabaseClient, fields: WithdrawalFields) {
  const { data, error } = await service.rpc('submit_digital_withdrawal', {
    p_id: fields.id,
    p_buyer_name: fields.buyerName,
    p_contact_email: fields.contactEmail,
    p_contract_reference: fields.contractReference,
  }).maybeSingle<WithdrawalRow>()
  if (error || !data) throw new Error('withdrawal_registration_failed')
  return data
}

async function deliverWithdrawalMail(service: SupabaseClient, entry: WithdrawalRow) {
  // Claim on the database clock, including for submissions just stored by a
  // different host. The five-minute lease bounds duplicates and retry load.
  const { data: claim, error } = await service.rpc('claim_digital_withdrawal_mail', { p_id: entry.id })
    .maybeSingle<WithdrawalRow>()
  if (error) throw new Error('withdrawal_claim_failed')
  if (!claim) return entry

  const claimId = claim.id
  const received = withdrawalReceivedAt(claim.received_at)
  let buyerDelivery = claim.buyer_delivery_at
  let supportDelivery = claim.support_delivery_at
  async function sendAndRecord(column: 'buyer_delivery_at' | 'support_delivery_at', to: string, subject: string, message: string) {
    try {
      await sendEmail({ from: FROM, to, subject, text: message },
        { idempotencyKey: `ardore-withdrawal-${claimId}-${column}` })
      const sent = new Date().toISOString()
      const { error: updateError } = await service.from(table).update({ [column]: sent })
        .eq('id', claimId).is(column, null)
      return updateError ? null : sent
    } catch {
      return null
    }
  }

  if (claim.automatic_confirmation && !buyerDelivery) {
    buyerDelivery = await sendAndRecord('buyer_delivery_at', claim.contact_email, 'Ardore · Eingang deines Widerrufs', [
      'Deine Widerrufserklärung ist bei Ardore eingegangen.',
      `Eingang: ${received}`,
      `Vorgangsnummer: ${claim.id}`,
      `Name: ${claim.buyer_name}`,
      `Vertrag oder Vertragsteil: ${claim.contract_reference}`,
      `Kontaktadresse: ${claim.contact_email}`,
      'Erklärung: Hiermit widerrufe ich den angegebenen Vertrag oder Vertragsteil.',
      '',
      'Diese Nachricht bestätigt den Eingang. Die Bearbeitung folgt separat.',
    ].join('\n'))
  }
  if (!supportDelivery) {
    const inbox = z.email().safeParse(process.env.ARDORE_WITHDRAWAL_SUPPORT_EMAIL ?? 'ardore.health@gmail.com')
    if (inbox.success) supportDelivery = await sendAndRecord(
      'support_delivery_at', inbox.data, 'Ardore · Widerruf zur Bearbeitung',
      `Eingang: ${received}\nVorgangsnummer: ${claim.id}\n\nBitte prüfe den Vorgang im geschützten Datenbankbereich.`,
    )
  }
  return { ...claim, buyer_delivery_at: buyerDelivery, support_delivery_at: supportDelivery }
}

export async function acceptDigitalWithdrawal(service: SupabaseClient, fields: WithdrawalFields) {
  const entry = await registerDigitalWithdrawal(service, fields)
  // An email outage cannot erase an accepted declaration.
  return deliverWithdrawalMail(service, entry).catch(() => entry)
}

export async function retryDigitalWithdrawalMail(service: SupabaseClient) {
  const now = new Date()
  const cutoff = new Date(now.getTime() - 20 * 60 * 60 * 1000).toISOString()
  const [due, manual] = await Promise.all([
    service.from(table).select().lte('mail_after', now.toISOString()).or(mailPending)
      .gte('received_at', cutoff).order('mail_after').limit(8).returns<WithdrawalRow[]>(),
    service.from(table).select('id', { count: 'exact', head: true })
      .lt('received_at', cutoff).is('handled_at', null).or(mailPending),
  ])
  if (due.error || manual.error) throw new Error('withdrawal_retry_lookup_failed')
  let pending = 0
  for (const entry of due.data ?? []) {
    const result = await deliverWithdrawalMail(service, entry).catch(() => entry)
    if (!result.support_delivery_at || (result.automatic_confirmation && !result.buyer_delivery_at)) pending++
  }
  return { attempted: due.data?.length ?? 0, pending, manual: manual.count ?? 0 }
}
