import { randomUUID } from 'node:crypto'
import type { Metadata } from 'next'
import WithdrawalForm from './WithdrawalForm'

export const metadata: Metadata = { title: 'Vertrag widerrufen' }
export const dynamic = 'force-dynamic'

export default function WithdrawalPage() {
  return (
    <div className="ardore-container py-10 sm:py-14">
      <section className="mx-auto max-w-xl space-y-6">
        <h1 className="text-3xl font-semibold text-foreground">Vertrag widerrufen</h1>
        <p className="leading-relaxed text-muted">
          Hier kannst du einen digitalen Einmalkauf über Ardore widerrufen.
          Nach dem Absenden erhältst du eine Bestätigung per E-Mail.
        </p>
        <WithdrawalForm id={randomUUID()} />
      </section>
    </div>
  )
}
