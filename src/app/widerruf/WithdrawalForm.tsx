'use client'

import { useActionState } from 'react'
import { submitWithdrawal, type WithdrawalFormState } from './actions'

export default function WithdrawalForm({ id }: { id: string }) {
  const initial: WithdrawalFormState = {
    step: 'details', id, buyerName: '', contactEmail: '', contractReference: '',
  }
  const [state, action, pending] = useActionState(submitWithdrawal, initial, '/widerruf')

  if (state.step === 'received') {
    return (
      <div role="status" className="space-y-3 rounded-xl border border-border bg-brand-soft p-5">
        <h2 className="text-xl font-semibold text-foreground">Dein Widerruf ist eingegangen</h2>
        <p>Wir haben deinen Widerruf am {state.receivedAt} erhalten.</p>
        <p className="break-all">Vorgangsnummer {state.id}</p>
        <p>{state.emailSent
          ? 'Die Eingangsbestätigung wurde per E-Mail verschickt.'
          : 'Die Bestätigung per E-Mail steht noch aus. Bewahre bis dahin deine Vorgangsnummer auf.'}</p>
      </div>
    )
  }

  const review = state.step === 'review'
  return (
    <form action={action} aria-busy={pending} className="space-y-5">
      <input type="hidden" name="id" value={state.id} />
      {review ? (
        <>
          <h2 className="text-xl font-semibold text-foreground">Prüfe deinen Widerruf</h2>
          <p>Hiermit widerrufe ich den angegebenen Vertrag oder Vertragsteil.</p>
          <dl className="space-y-3 rounded-xl border border-border bg-brand-soft p-4">
            <div><dt className="font-semibold">Name</dt><dd className="break-words">{state.buyerName}</dd></div>
            <div><dt className="font-semibold">Vertrag oder Vertragsteil</dt><dd className="whitespace-pre-wrap break-words">{state.contractReference}</dd></div>
            <div><dt className="font-semibold">E-Mail für die Bestätigung</dt><dd className="break-words">{state.contactEmail}</dd></div>
          </dl>
          <input type="hidden" name="buyerName" value={state.buyerName} />
          <input type="hidden" name="contactEmail" value={state.contactEmail} />
          <input type="hidden" name="contractReference" value={state.contractReference} />
        </>
      ) : (
        <div key={state.error ?? 'fields'} className="space-y-4">
          <label className="block space-y-1">
            <span className="font-medium">Vor- und Nachname</span>
            <input name="buyerName" autoComplete="name" required minLength={2} maxLength={120}
              defaultValue={state.buyerName} className="w-full rounded-lg border border-border bg-surface px-3 py-2.5" />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Vertrag oder Vertragsteil</span>
            <textarea name="contractReference" required minLength={2} maxLength={300} rows={3}
              defaultValue={state.contractReference} aria-describedby="withdrawal-reference-help"
              className="w-full rounded-lg border border-border bg-surface px-3 py-2.5" />
          </label>
          <p id="withdrawal-reference-help" className="text-sm text-muted">
            Nenne die Bestellnummer oder beschreibe den Kauf mit Produktname, Anbieter und Kaufdatum.
          </p>
          <label className="block space-y-1">
            <span className="font-medium">E-Mail für die Bestätigung</span>
            <input name="contactEmail" type="email" autoComplete="email" required maxLength={254}
              defaultValue={state.contactEmail} className="w-full rounded-lg border border-border bg-surface px-3 py-2.5" />
          </label>
        </div>
      )}
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" name="intent" value={review ? 'confirm' : 'review'}
          disabled={pending} className="button-base button-primary">
          {pending ? 'Bitte warte …' : review ? 'Widerruf bestätigen' : 'Weiter zur Bestätigung'}
        </button>
        {review && <button type="submit" name="intent" value="edit" disabled={pending}
          className="button-base button-secondary">Angaben ändern</button>}
      </div>
    </form>
  )
}
