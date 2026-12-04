'use server'

import { randomUUID } from 'node:crypto'
import { acceptDigitalWithdrawal, withdrawalFields, withdrawalReceivedAt } from '@/lib/digital-withdrawals'
import { createServiceClient } from '@/lib/supabase/server'

export type WithdrawalFormState = {
  step: 'details' | 'review' | 'received'
  id: string
  buyerName: string
  contactEmail: string
  contractReference: string
  error?: string
  receivedAt?: string
  emailSent?: boolean
}

export async function submitWithdrawal(
  previous: WithdrawalFormState,
  form: FormData,
): Promise<WithdrawalFormState> {
  const field = (name: string, limit: number) => {
    const value = form.get(name)
    return typeof value === 'string' ? value.slice(0, limit + 1).trim() : ''
  }
  const details = {
    id: field('id', 36),
    buyerName: field('buyerName', 120),
    contactEmail: field('contactEmail', 254),
    contractReference: field('contractReference', 300),
  }
  const intent = form.get('intent')
  if (intent === 'edit') {
    // Keep an unchanged retry idempotent. An edit after an ambiguous response
    // must be able to submit a separate declaration.
    return { step: 'details', ...details, id: previous.error ? randomUUID() : details.id }
  }
  const fields = withdrawalFields.safeParse(details)
  if (!fields.success) return { step: 'details', ...details,
    error: 'Prüfe deinen Namen, die Vertragsangabe und deine E-Mail-Adresse.' }
  if (intent !== 'confirm' || previous.step !== 'review') {
    return { step: 'review', ...fields.data }
  }
  try {
    const stored = await acceptDigitalWithdrawal(await createServiceClient(), fields.data)
    return {
      step: 'received',
      id: stored.id,
      buyerName: '',
      contactEmail: '',
      contractReference: '',
      receivedAt: withdrawalReceivedAt(stored.received_at),
      emailSent: Boolean(stored.buyer_delivery_at),
    }
  } catch {
    return { step: 'review', ...fields.data,
      error: 'Dein Widerruf konnte gerade nicht bestätigt werden. Versuche es erneut oder nutze den in deiner Widerrufsbelehrung angegebenen Kontakt.' }
  }
}
