import { redirect } from 'next/navigation'
import { ButtonLink } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { configuredStripeLivemode } from '@/lib/stripe/connect-readiness'
import { paymentDocuments } from '@/lib/stripe/payment-documents'
import { stripe } from '@/lib/stripe/server'
import { formatCurrency, formatDate } from '@/lib/utils'

export default async function BuyerPaymentsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) redirect('/login?redirect=%2Fbuyer%2Fpayments')

  const { page: requestedPage } = await searchParams
  const page = requestedPage && /^[1-9][0-9]{0,4}$/.test(requestedPage) ? Number(requestedPage) : 1
  const pageSize = 10
  const start = (page - 1) * pageSize
  const service = await createServiceClient()
  const { data, error } = await service.from('payment_settlements')
    .select('id, kind, created_at, stripe_charge_id, stripe_invoice_id, stripe_checkout_session_id, stripe_payment_intent_id, stripe_livemode, gross_cents')
    .eq('buyer_id', user.id)
    .eq('stripe_livemode', configuredStripeLivemode())
    .in('kind', ['products', 'subscription'])
    .order('created_at', { ascending: false }).order('id', { ascending: false })
    .range(start, start + pageSize)
  const payments = data ?? []
  const rows = await Promise.all(payments.slice(0, pageSize).map(async payment => {
    try {
      return { payment, documents: await paymentDocuments(stripe, payment) }
    } catch {
      return { payment, documents: null }
    }
  }))

  return (
    <main className="ardore-workspace py-8">
      <h1 className="section-title mb-6">Zahlungen und Belege</h1>
      {error && <p role="alert">Deine Belege konnten gerade nicht geladen werden. Lade die Seite bitte erneut.</p>}
      {!error && rows.length === 0 && <p>Auf dieser Seite sind keine Zahlungen vorhanden.</p>}
      <ul className="space-y-4">
        {rows.map(({ payment, documents }) => (
          <li key={payment.id}>
            <Card>
              <CardContent className="space-y-3 p-5">
                <h2 className="font-semibold">{payment.kind === 'subscription' ? 'Abo-Zahlung' : 'Einmalkauf'} · {formatDate(payment.created_at)}</h2>
                {documents ? <>
                  <p><strong>Bezahlt</strong> · {formatCurrency(documents.paidCents / 100)}
                    {documents.invoiceNumber && <> · {documents.invoiceNumber}</>}
                  </p>
                  {documents.refundedCents > 0 && (
                    <p>{documents.refundedCents === documents.paidCents ? 'Vollständig erstattet' : 'Teilerstattung'} · {formatCurrency(documents.refundedCents / 100)}</p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {documents.invoicePdf && <ButtonLink href={documents.invoicePdf} variant="outline">Rechnung (PDF)</ButtonLink>}
                    {documents.receiptPage
                      ? <ButtonLink href={documents.receiptPage} variant="outline">Zahlungsbeleg bei Stripe (PDF)</ButtonLink>
                      : documents.onlineReceipt && <ButtonLink href={documents.onlineReceipt} variant="outline">Zahlungsbeleg online</ButtonLink>}
                    {documents.creditNotes.map(note => note.pdf && (
                      <ButtonLink key={note.number} href={note.pdf} variant="outline">Korrekturbeleg {note.number} (PDF)</ButtonLink>
                    ))}
                  </div>
                  {documents.receiptPage && <p className="text-sm text-muted">Wähle bei Stripe „Zahlungsbeleg herunterladen“.</p>}
                </> : <p>Der Zahlungsbeleg ist gerade nicht verfügbar. Lade die Seite bitte erneut.</p>}
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
      <nav className="mt-6 flex gap-2" aria-label="Seiten der Zahlungsliste">
        {page > 1 && <ButtonLink href={`/buyer/payments?page=${page - 1}`} variant="outline">Zurück</ButtonLink>}
        {payments.length > pageSize && <ButtonLink href={`/buyer/payments?page=${page + 1}`} variant="outline">Weiter</ButtonLink>}
      </nav>
    </main>
  )
}
