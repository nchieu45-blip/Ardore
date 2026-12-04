import { VIDEO_CALLS_ENABLED } from '@/lib/features'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.ardore-health.com'

function layout(content: string) {
  return `<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Ardore</title>
</head>
<body style="margin:0;padding:0;background:#f9fafb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;padding:40px 16px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;">
        <!-- Logo -->
        <tr><td style="padding-bottom:24px;text-align:center;">
          <span style="font-size:22px;font-weight:700;color:#16a34a;">🔥 Ardore</span>
        </td></tr>
        <!-- Card -->
        <tr><td style="background:#ffffff;border-radius:16px;padding:32px;border:1px solid #e5e7eb;">
          ${content}
        </td></tr>
        <!-- Footer -->
        <tr><td style="padding-top:24px;text-align:center;font-size:12px;color:#9ca3af;">
          © 2026 Ardore · <a href="${APP_URL}" style="color:#9ca3af;">ardore.health</a>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`
}

function button(href: string, label: string) {
  return `<a href="${href}" style="display:inline-block;background:#16a34a;color:#ffffff;font-weight:600;font-size:14px;text-decoration:none;padding:12px 24px;border-radius:10px;">${label}</a>`
}

function divider() {
  return `<hr style="border:none;border-top:1px solid #f3f4f6;margin:24px 0;" />`
}

// ─── Purchase receipt ────────────────────────────────────────────────────────

export interface PurchaseReceiptData {
  buyerName: string
  productTitle: string
  amountPaid: number
  creatorName: string
  libraryUrl: string
  orderReference?: string
  withdrawalConsentAt?: string  // ISO timestamp; present for digital content purchases
}

function escapeEmailHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

export function purchaseReceiptHtml(d: PurchaseReceiptData) {
  const amount = `${d.amountPaid.toFixed(2).replace('.', ',')} €`
  const consentDate = d.withdrawalConsentAt
    ? new Date(d.withdrawalConsentAt).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'long', timeStyle: 'short' })
    : null
  const consentBlock = consentDate
    ? `<p style="font-size:11px;color:#6b7280;border-top:1px solid #e5e7eb;margin:20px 0 0;padding-top:12px;line-height:1.5;">
        <strong>Bestätigung deiner Zustimmung zur sofortigen Bereitstellung (§ 356 Abs. 6 BGB)</strong><br>
        Du hast am ${consentDate} Uhr ausdrücklich zugestimmt, dass mit der Ausführung des Vertrags vor Ablauf der Widerrufsfrist begonnen wird, und bestätigt, dass du dein Widerrufsrecht verlierst, sobald die Bereitstellung der digitalen Inhalte begonnen hat.
      </p>`
    : ''
  return layout(`
    <h2 style="margin:0 0 8px;font-size:20px;color:#111827;">Dein Kauf war erfolgreich! 🎉</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#6b7280;">Danke, ${escapeEmailHtml(d.buyerName)}. Hier ist deine Kaufbestätigung.</p>
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;border-radius:10px;padding:16px;margin-bottom:24px;">
      <tr>
        <td style="font-size:13px;color:#6b7280;padding-bottom:6px;">Produkt</td>
        <td style="font-size:13px;font-weight:600;color:#111827;text-align:right;padding-bottom:6px;">${escapeEmailHtml(d.productTitle)}</td>
      </tr>
      <tr>
        <td style="font-size:13px;color:#6b7280;padding-bottom:6px;">Anbieter</td>
        <td style="font-size:13px;color:#111827;text-align:right;padding-bottom:6px;">${escapeEmailHtml(d.creatorName)}</td>
      </tr>
      ${divider()}
      <tr>
        <td style="font-size:14px;font-weight:700;color:#111827;">Gesamt</td>
        <td style="font-size:14px;font-weight:700;color:#16a34a;text-align:right;">${amount}</td>
      </tr>
    </table>
    ${d.orderReference ? `<p style="font-size:13px;color:#6b7280;overflow-wrap:anywhere;">Bestellnummer ${escapeEmailHtml(d.orderReference)}</p>` : ''}
    <p style="text-align:center;margin:0 0 20px;">${button(escapeEmailHtml(d.libraryUrl), 'Zur Bibliothek →')}</p>
    <p style="font-size:12px;color:#9ca3af;text-align:center;margin:0;">
      <a href="${escapeEmailHtml(APP_URL)}/hilfe">Hilfe zum Kauf</a> · <a href="${escapeEmailHtml(APP_URL)}/widerruf">Vertrag widerrufen</a>
    </p>
    ${consentBlock}
  `)
}

export function purchaseReceiptText(d: PurchaseReceiptData) {
  const consentDate = d.withdrawalConsentAt
    ? new Date(d.withdrawalConsentAt).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'long', timeStyle: 'short' })
    : null
  const consentLine = consentDate
    ? `\n\n---\nBestätigung deiner Zustimmung zur sofortigen Bereitstellung (§ 356 Abs. 6 BGB)\nDu hast am ${consentDate} Uhr ausdrücklich zugestimmt, dass mit der Ausführung des Vertrags vor Ablauf der Widerrufsfrist begonnen wird, und bestätigt, dass du dein Widerrufsrecht verlierst, sobald die Bereitstellung der digitalen Inhalte begonnen hat.`
    : ''
  const reference = d.orderReference ? `\nBestellnummer ${d.orderReference}` : ''
  return `Hallo ${d.buyerName},\n\nDu hast erfolgreich "${d.productTitle}" von ${d.creatorName} für ${d.amountPaid.toFixed(2)} € gekauft.${reference}\n\nZur Bibliothek: ${d.libraryUrl}\nHilfe zum Kauf: ${APP_URL}/hilfe\nVertrag widerrufen: ${APP_URL}/widerruf${consentLine}\n\n– Das Ardore-Team`
}

// ─── New subscriber notification ────────────────────────────────────────────

export interface NewSubscriberData {
  creatorName: string
  subscriberName: string
  tierName: string
  priceMonthly: number
  dashboardUrl: string
}

export function newSubscriberHtml(d: NewSubscriberData) {
  const price = d.priceMonthly === 0 ? 'Kostenlos' : `${d.priceMonthly} €/Monat`
  return layout(`
    <h2 style="margin:0 0 8px;font-size:20px;color:#111827;">Neuer Abonnent! 🎊</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#6b7280;">Hey ${d.creatorName}, du hast einen neuen Abonnenten.</p>
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;border-radius:10px;padding:16px;margin-bottom:24px;">
      <tr>
        <td style="font-size:13px;color:#6b7280;padding-bottom:6px;">Abonnent</td>
        <td style="font-size:13px;font-weight:600;color:#111827;text-align:right;padding-bottom:6px;">${d.subscriberName}</td>
      </tr>
      <tr>
        <td style="font-size:13px;color:#6b7280;">Abo-Stufe</td>
        <td style="font-size:13px;color:#111827;text-align:right;">${d.tierName} · ${price}</td>
      </tr>
    </table>
    <p style="text-align:center;margin:0 0 20px;">${button(d.dashboardUrl, 'Zum Dashboard →')}</p>
  `)
}

export function newSubscriberText(d: NewSubscriberData) {
  const price = d.priceMonthly === 0 ? 'kostenlos' : `${d.priceMonthly} €/Monat`
  return `Hey ${d.creatorName},\n\n${d.subscriberName} hat dein Abo "${d.tierName}" (${price}) abonniert.\n\nZum Dashboard: ${d.dashboardUrl}\n\n– Das Ardore-Team`
}

// ─── Chat message notification ───────────────────────────────────────────────

export interface ChatNotificationData {
  recipientName: string
  senderName: string
  messagePreview: string
  chatUrl: string
}

export function chatNotificationHtml(d: ChatNotificationData) {
  const preview = d.messagePreview.length > 120
    ? d.messagePreview.slice(0, 120) + '…'
    : d.messagePreview

  return layout(`
    <h2 style="margin:0 0 8px;font-size:20px;color:#111827;">Neue Nachricht 💬</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#6b7280;">Hey ${d.recipientName}, du hast eine neue Nachricht von <strong style="color:#111827;">${d.senderName}</strong>.</p>
    <blockquote style="margin:0 0 24px;padding:12px 16px;background:#f9fafb;border-left:3px solid #16a34a;border-radius:4px;font-size:14px;color:#374151;">
      "${preview}"
    </blockquote>
    <p style="text-align:center;margin:0 0 20px;">${button(d.chatUrl, 'Nachricht lesen →')}</p>
    <p style="font-size:12px;color:#9ca3af;text-align:center;margin:0;">
      Du erhältst diese E-Mail, weil du Nachrichten über Ardore empfängst.
    </p>
  `)
}

export function chatNotificationText(d: ChatNotificationData) {
  return `Hey ${d.recipientName},\n\n${d.senderName} hat dir geschrieben:\n\n"${d.messagePreview}"\n\nNachricht lesen: ${d.chatUrl}\n\n– Das Ardore-Team`
}

// ─── Booking confirmation ─────────────────────────────────────────────────────

export interface BookingConfirmationData {
  recipientName: string
  coachName: string
  scheduledDate: string
  scheduledTime: string
  durationMinutes: number
  sessionUrl: string
  role: 'buyer' | 'creator'
  meetingReady?: boolean
}

function sessionAccessCopy(role: 'buyer' | 'creator', meetingReady?: boolean) {
  if (meetingReady) return 'Der Meeting-Link ist auf deiner geschützten Session-Seite verfügbar. Melde dich mit deinem Ardore-Konto an. Dort findest du immer den aktuellen Link.'
  if (VIDEO_CALLS_ENABLED) return 'Öffne deine geschützte Session-Seite und melde dich mit deinem Ardore-Konto an, um am Termin teilzunehmen.'
  return role === 'creator'
    ? 'Bitte hinterlege vor dem Termin einen HTTPS-Meeting-Link in den Sessiondetails, damit dein Kunde teilnehmen kann.'
    : 'Dein Coach hinterlegt den Meeting-Link in den Sessiondetails. Melde dich mit deinem Ardore-Konto an und prüfe die Seite vor dem Termin. Fehlt der Link, kannst du ihn dort beim Coach anfragen.'
}

export function bookingConfirmationHtml(d: BookingConfirmationData) {
  const isBuyer = d.role === 'buyer'
  const heading = isBuyer
    ? `Dein Videocoaching ist gebucht! 🎉`
    : `Neue Buchung von ${d.coachName} 📅`
  const intro = isBuyer
    ? `Hey ${d.recipientName}, deine Session mit <strong>${d.coachName}</strong> ist bestätigt.`
    : `Hey ${d.recipientName}, du hast eine neue Buchung erhalten.`

  return layout(`
    <h2 style="margin:0 0 8px;font-size:20px;color:#111827;">${heading}</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#6b7280;">${intro}</p>
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;border-radius:10px;padding:16px;margin-bottom:24px;">
      <tr>
        <td style="font-size:13px;color:#6b7280;padding-bottom:8px;">${isBuyer ? 'Dein Coach' : 'Kunde'}</td>
        <td style="font-size:13px;font-weight:600;color:#111827;text-align:right;padding-bottom:8px;">${d.coachName}</td>
      </tr>
      <tr>
        <td style="font-size:13px;color:#6b7280;padding-bottom:8px;">Datum</td>
        <td style="font-size:13px;font-weight:600;color:#111827;text-align:right;padding-bottom:8px;">${d.scheduledDate}</td>
      </tr>
      <tr>
        <td style="font-size:13px;color:#6b7280;padding-bottom:8px;">Uhrzeit</td>
        <td style="font-size:13px;font-weight:600;color:#111827;text-align:right;padding-bottom:8px;">${d.scheduledTime} Uhr (Europe/Berlin)</td>
      </tr>
      <tr>
        <td style="font-size:13px;color:#6b7280;">Dauer</td>
        <td style="font-size:13px;color:#111827;text-align:right;">${d.durationMinutes} Minuten</td>
      </tr>
    </table>
    <p style="text-align:center;margin:0 0 16px;">${button(d.sessionUrl, 'Zur Session →')}</p>
    <p style="font-size:12px;color:#9ca3af;text-align:center;margin:0;">
      ${sessionAccessCopy(d.role, d.meetingReady)}
    </p>
  `)
}

export function bookingConfirmationText(d: BookingConfirmationData) {
  const isBuyer = d.role === 'buyer'
  const other = isBuyer ? `Coach ${d.coachName}` : `Kunde ${d.coachName}`
  return `Hey ${d.recipientName},\n\nDeine Session mit ${other} ist bestätigt.\n\nDatum: ${d.scheduledDate}\nUhrzeit: ${d.scheduledTime} Uhr (Europe/Berlin)\nDauer: ${d.durationMinutes} Minuten\n\nSession-Link: ${d.sessionUrl}\n${sessionAccessCopy(d.role, d.meetingReady)}\n\n– Das Ardore-Team`
}

// ─── Session reminder ─────────────────────────────────────────────────────────

export interface SessionReminderData {
  recipientName: string
  coachName: string
  scheduledTime: string
  minutesUntil: number
  sessionUrl: string
  role?: 'buyer' | 'creator'
  meetingReady?: boolean
  scheduledDate?: string
}

export function sessionReminderHtml(d: SessionReminderData) {
  const timeLabel = d.minutesUntil <= 60 ? `in ${d.minutesUntil} Minuten` : `in ${Math.round(d.minutesUntil / 60)} Stunden`
  return layout(`
    <h2 style="margin:0 0 8px;font-size:20px;color:#111827;">Deine Session startet bald ⏰</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#6b7280;">
      Hey ${d.recipientName}, deine Videocoaching-Session mit <strong>${d.coachName}</strong> beginnt ${d.scheduledDate ? `am ${d.scheduledDate}` : timeLabel} um <strong>${d.scheduledTime} Uhr (Europe/Berlin)</strong>.
    </p>
    <p style="text-align:center;margin:0 0 20px;">${button(d.sessionUrl, d.meetingReady ? 'Meeting-Link öffnen →' : 'Sessiondetails öffnen →')}</p>
    <p style="font-size:12px;color:#9ca3af;text-align:center;margin:0;">
      ${sessionAccessCopy(d.role ?? 'buyer', d.meetingReady)}
    </p>
  `)
}

export function sessionReminderText(d: SessionReminderData) {
  const timeLabel = d.minutesUntil <= 60 ? `in ${d.minutesUntil} Minuten` : `in ${Math.round(d.minutesUntil / 60)} Stunden`
  const sessionLabel = d.meetingReady ? 'Meeting-Link öffnen' : 'Sessiondetails'
  return `Hey ${d.recipientName},\n\nDeine Session mit ${d.coachName} beginnt ${d.scheduledDate ? `am ${d.scheduledDate}` : timeLabel} um ${d.scheduledTime} Uhr (Europe/Berlin).\n\n${sessionLabel}: ${d.sessionUrl}\n${sessionAccessCopy(d.role ?? 'buyer', d.meetingReady)}\n\n– Das Ardore-Team`
}

// ─── Account deletion notices ─────────────────────────────────────────────────

export interface BookingCancelledNoticeData {
  recipientName: string
  coachName:     string
  scheduledAt:   string
}

export function bookingCancelledNoticeHtml(d: BookingCancelledNoticeData) {
  const date = new Date(d.scheduledAt).toLocaleDateString('de-DE', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  })
  const time = new Date(d.scheduledAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
  return layout(`
    <h2 style="margin:0 0 8px;font-size:20px;color:#111827;">Session wurde storniert</h2>
    <p style="margin:0 0 20px;font-size:14px;color:#6b7280;">
      Hallo ${d.recipientName},<br><br>
      leider hat <strong>${d.coachName}</strong> sein Konto auf Ardore gelöscht. Deine gebuchte Session am
      <strong>${date} um ${time} Uhr</strong> wurde daher automatisch storniert.
    </p>
    <p style="margin:0 0 20px;font-size:14px;color:#6b7280;">
      Du findest andere Coaches auf Ardore:
    </p>
    <p style="text-align:center;margin:0 0 20px;">${button(`${APP_URL}/coaches`, 'Coaches entdecken →')}</p>
    <p style="font-size:12px;color:#9ca3af;text-align:center;margin:0;">
      Wir bedauern die Unannehmlichkeiten. Dein Ardore-Team
    </p>
  `)
}

export function bookingCancelledNoticeText(d: BookingCancelledNoticeData) {
  const date = new Date(d.scheduledAt).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })
  const time = new Date(d.scheduledAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
  return `Hallo ${d.recipientName},\n\nDeine Session mit ${d.coachName} am ${date} um ${time} Uhr wurde storniert, da der Coach sein Konto gelöscht hat.\n\nFinde andere Coaches: ${APP_URL}/coaches\n\n– Das Ardore-Team`
}

export interface SubscriptionCancelledNoticeData {
  recipientName: string
  coachName:     string
}

export function subscriptionCancelledNoticeHtml(d: SubscriptionCancelledNoticeData) {
  return layout(`
    <h2 style="margin:0 0 8px;font-size:20px;color:#111827;">Dein Abonnement wurde beendet</h2>
    <p style="margin:0 0 20px;font-size:14px;color:#6b7280;">
      Hallo ${d.recipientName},<br><br>
      <strong>${d.coachName}</strong> hat sein Konto auf Ardore gelöscht. Dein aktives Abonnement wurde daher automatisch beendet.
    </p>
    <p style="margin:0 0 20px;font-size:14px;color:#6b7280;">
      Du findest viele andere Coaches auf Ardore, die dir weiterhelfen können:
    </p>
    <p style="text-align:center;margin:0 0 20px;">${button(`${APP_URL}/coaches`, 'Coaches entdecken →')}</p>
    <p style="font-size:12px;color:#9ca3af;text-align:center;margin:0;">
      Wir bedauern die Unannehmlichkeiten. Dein Ardore-Team
    </p>
  `)
}

export function subscriptionCancelledNoticeText(d: SubscriptionCancelledNoticeData) {
  return `Hallo ${d.recipientName},\n\n${d.coachName} hat sein Konto gelöscht. Dein Abonnement wurde automatisch beendet.\n\nFinde andere Coaches: ${APP_URL}/coaches\n\n– Das Ardore-Team`
}

// ─── Session review prompt ────────────────────────────────────────────────────

export interface SessionReviewPromptData {
  buyerName: string
  coachName: string
  reviewUrl: string
}

export function sessionReviewPromptHtml(d: SessionReviewPromptData) {
  return layout(`
    <h2 style="margin:0 0 8px;font-size:20px;color:#111827;">Wie war deine Session? ⭐</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#6b7280;">
      Hey ${d.buyerName}, deine Session mit <strong style="color:#111827;">${d.coachName}</strong> ist beendet. Teile deine Erfahrung und hilf anderen, den richtigen Coach zu finden.
    </p>
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#fffbeb;border-radius:10px;padding:16px;margin-bottom:24px;border:1px solid #fde68a;">
      <tr><td style="font-size:28px;text-align:center;padding-bottom:8px;">⭐ ⭐ ⭐ ⭐ ⭐</td></tr>
      <tr><td style="font-size:13px;color:#92400e;text-align:center;">Klicke unten, um deine Bewertung abzugeben.</td></tr>
    </table>
    <p style="text-align:center;margin:0 0 20px;">${button(d.reviewUrl, 'Session jetzt bewerten →')}</p>
    <p style="font-size:12px;color:#9ca3af;text-align:center;margin:0;">
      Deine Bewertung hilft dem Coach und der Community.
    </p>
  `)
}

export function sessionReviewPromptText(d: SessionReviewPromptData) {
  return `Hey ${d.buyerName},\n\nWie war deine Session mit ${d.coachName}? Teile deine Erfahrung:\n\n${d.reviewUrl}\n\n– Das Ardore-Team`
}

// ─── Reschedule confirmation ──────────────────────────────────────────────────

export interface RescheduleConfirmationData {
  recipientName: string
  coachName: string
  oldDate: string
  oldTime: string
  newDate: string
  newTime: string
  durationMinutes: number
  sessionUrl: string
  role: 'buyer' | 'creator'
}

export function rescheduleConfirmationHtml(d: RescheduleConfirmationData) {
  const isBuyer = d.role === 'buyer'
  const other   = isBuyer ? d.coachName : d.coachName
  return layout(`
    <h2 style="margin:0 0 8px;font-size:20px;color:#111827;">Session verschoben 📅</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#6b7280;">
      Hey ${d.recipientName}, deine Session mit <strong>${other}</strong> wurde auf einen neuen Termin verschoben.
    </p>
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;border-radius:10px;padding:16px;margin-bottom:24px;">
      <tr>
        <td colspan="2" style="font-size:11px;font-weight:600;color:#6b7280;text-transform:uppercase;letter-spacing:0.05em;padding-bottom:10px;">Alter Termin</td>
      </tr>
      <tr>
        <td style="font-size:13px;color:#9ca3af;padding-bottom:6px;">Datum</td>
        <td style="font-size:13px;color:#9ca3af;text-align:right;padding-bottom:6px;text-decoration:line-through;">${d.oldDate}</td>
      </tr>
      <tr>
        <td style="font-size:13px;color:#9ca3af;padding-bottom:14px;">Uhrzeit</td>
        <td style="font-size:13px;color:#9ca3af;text-align:right;padding-bottom:14px;text-decoration:line-through;">${d.oldTime} Uhr</td>
      </tr>
      <tr>
        <td colspan="2" style="font-size:11px;font-weight:600;color:#16a34a;text-transform:uppercase;letter-spacing:0.05em;padding-bottom:10px;">Neuer Termin</td>
      </tr>
      <tr>
        <td style="font-size:13px;color:#6b7280;padding-bottom:6px;">Datum</td>
        <td style="font-size:13px;font-weight:600;color:#111827;text-align:right;padding-bottom:6px;">${d.newDate}</td>
      </tr>
      <tr>
        <td style="font-size:13px;color:#6b7280;padding-bottom:6px;">Uhrzeit</td>
        <td style="font-size:13px;font-weight:600;color:#111827;text-align:right;padding-bottom:6px;">${d.newTime} Uhr</td>
      </tr>
      <tr>
        <td style="font-size:13px;color:#6b7280;">Dauer</td>
        <td style="font-size:13px;color:#111827;text-align:right;">${d.durationMinutes} Minuten</td>
      </tr>
    </table>
    <p style="text-align:center;margin:0 0 16px;">${button(d.sessionUrl, 'Zur Session →')}</p>
  `)
}

export function rescheduleConfirmationText(d: RescheduleConfirmationData) {
  return `Hey ${d.recipientName},\n\nDeine Session mit ${d.coachName} wurde verschoben.\n\nAlter Termin: ${d.oldDate} um ${d.oldTime} Uhr\nNeuer Termin: ${d.newDate} um ${d.newTime} Uhr\nDauer: ${d.durationMinutes} Minuten\n\nSession-Link: ${d.sessionUrl}\n\n– Das Ardore-Team`
}

// ─── Session cancellation notice (manual) ────────────────────────────────────

export interface SessionCancellationData {
  recipientName: string
  otherPartyName: string
  scheduledDate: string
  scheduledTime: string
  cancelledByRole: 'buyer' | 'creator'
}

export function sessionCancellationHtml(d: SessionCancellationData) {
  const byBuyer = d.cancelledByRole === 'buyer'
  const reason  = byBuyer
    ? `${d.otherPartyName} hat die Session storniert.`
    : `${d.otherPartyName} (Coach) hat die Session leider storniert.`
  return layout(`
    <h2 style="margin:0 0 8px;font-size:20px;color:#111827;">Session storniert</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#6b7280;">
      Hallo ${d.recipientName}, ${reason}
    </p>
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;border-radius:10px;padding:16px;margin-bottom:24px;">
      <tr>
        <td style="font-size:13px;color:#6b7280;padding-bottom:8px;">Datum</td>
        <td style="font-size:13px;font-weight:600;color:#111827;text-align:right;padding-bottom:8px;">${d.scheduledDate}</td>
      </tr>
      <tr>
        <td style="font-size:13px;color:#6b7280;">Uhrzeit</td>
        <td style="font-size:13px;font-weight:600;color:#111827;text-align:right;">${d.scheduledTime} Uhr</td>
      </tr>
    </table>
    <p style="text-align:center;margin:0 0 20px;">${button(`${APP_URL}/coaches`, 'Coaches entdecken →')}</p>
    <p style="font-size:12px;color:#9ca3af;text-align:center;margin:0;">
      Wir bedauern die Unannehmlichkeiten. – Das Ardore-Team
    </p>
  `)
}

export function sessionCancellationText(d: SessionCancellationData) {
  const byBuyer = d.cancelledByRole === 'buyer'
  const reason  = byBuyer ? `${d.otherPartyName} hat die Session storniert.` : `${d.otherPartyName} (Coach) hat die Session leider storniert.`
  return `Hallo ${d.recipientName},\n\n${reason}\n\nTermin: ${d.scheduledDate} um ${d.scheduledTime} Uhr\n\nFinde andere Coaches: ${APP_URL}/coaches\n\n– Das Ardore-Team`
}

// ─── Video Class booking confirmation ────────────────────────────────────────

export interface VideoClassConfirmationData {
  classTitle: string
  coachName: string
  scheduleLabel: string
  durationMinutes: number
  roomUrl: string | null
  bookingsUrl: string
}

export function videoClassConfirmationHtml(d: VideoClassConfirmationData) {
  return layout(`
    <h2 style="margin:0 0 8px;font-size:20px;color:#111827;">Du bist angemeldet! 🎉</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#6b7280;">Du nimmst jetzt an <strong style="color:#111827;">${d.classTitle}</strong> teil.</p>
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;border-radius:10px;padding:16px;margin-bottom:24px;">
      <tr>
        <td style="font-size:13px;color:#6b7280;padding-bottom:6px;">Coach</td>
        <td style="font-size:13px;font-weight:600;color:#111827;text-align:right;padding-bottom:6px;">${d.coachName}</td>
      </tr>
      <tr>
        <td style="font-size:13px;color:#6b7280;padding-bottom:6px;">Termin</td>
        <td style="font-size:13px;font-weight:600;color:#111827;text-align:right;padding-bottom:6px;">${d.scheduleLabel}</td>
      </tr>
      <tr>
        <td style="font-size:13px;color:#6b7280;">Dauer</td>
        <td style="font-size:13px;color:#111827;text-align:right;">${d.durationMinutes} Minuten</td>
      </tr>
    </table>
    ${VIDEO_CALLS_ENABLED && d.roomUrl ? `<p style="text-align:center;margin:0 0 16px;">${button(d.roomUrl, '🎥 Videokurs beitreten')}</p>` : ''}
    <p style="text-align:center;margin:0 0 20px;">${button(d.bookingsUrl, 'Meine Video Classes →')}</p>
    <p style="font-size:12px;color:#9ca3af;text-align:center;margin:0;">
      Den Link findest du jederzeit unter „Meine Video Classes". Tritt dem Kurs 15 Minuten vor Beginn bei.
    </p>
  `)
}

export function videoClassConfirmationText(d: VideoClassConfirmationData) {
  const roomLine = VIDEO_CALLS_ENABLED && d.roomUrl ? `\nKurs-Link: ${d.roomUrl}\n` : ''
  return `Du bist angemeldet: ${d.classTitle}\n\nCoach: ${d.coachName}\nTermin: ${d.scheduleLabel}\nDauer: ${d.durationMinutes} Min${roomLine}\nMeine Video Classes: ${d.bookingsUrl}\n\n– Das Ardore-Team`
}

// ─── Video Class new participant (coach notification) ─────────────────────────

export interface VideoClassNewParticipantData {
  coachName: string
  participantName: string
  classTitle: string
  scheduleLabel: string
  dashboardUrl: string
}

export function videoClassNewParticipantHtml(d: VideoClassNewParticipantData) {
  return layout(`
    <h2 style="margin:0 0 8px;font-size:20px;color:#111827;">Neue Kurs-Anmeldung! 🎉</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#6b7280;">Hey ${d.coachName}, <strong style="color:#111827;">${d.participantName}</strong> hat sich für deinen Kurs angemeldet.</p>
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;border-radius:10px;padding:16px;margin-bottom:24px;">
      <tr>
        <td style="font-size:13px;color:#6b7280;padding-bottom:6px;">Kurs</td>
        <td style="font-size:13px;font-weight:600;color:#111827;text-align:right;padding-bottom:6px;">${d.classTitle}</td>
      </tr>
      <tr>
        <td style="font-size:13px;color:#6b7280;">Termin</td>
        <td style="font-size:13px;color:#111827;text-align:right;">${d.scheduleLabel}</td>
      </tr>
    </table>
    <p style="text-align:center;margin:0 0 20px;">${button(d.dashboardUrl, 'Kurs verwalten →')}</p>
  `)
}

export function videoClassNewParticipantText(d: VideoClassNewParticipantData) {
  return `Hey ${d.coachName},\n\n${d.participantName} hat sich für deinen Kurs "${d.classTitle}" (${d.scheduleLabel}) angemeldet.\n\nKurs verwalten: ${d.dashboardUrl}\n\n– Das Ardore-Team`
}

export interface GroupSessionReminderData {
  recipientName: string
  classTitle: string
  coachName: string
  scheduleLabel: string
  durationMinutes: number
  sessionUrl: string
  role: 'participant' | 'coach'
}

export function groupSessionReminderHtml(d: GroupSessionReminderData) {
  return layout(`
    <h2 style="margin:0 0 8px;font-size:20px;color:#111827;">Erinnerung an dein Gruppencoaching ⏰</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#6b7280;">Hallo ${d.recipientName},
      ${d.role === 'coach' ? 'dein Gruppentermin' : `dein Gruppencoaching mit <strong>${d.coachName}</strong>`} steht bevor.</p>
    <p style="font-size:15px;font-weight:600;color:#111827;">${d.classTitle}</p>
    <p style="font-size:14px;color:#6b7280;">${d.scheduleLabel} (Europe/Berlin) · ${d.durationMinutes} Minuten</p>
    <p style="text-align:center;margin:24px 0;">${button(d.sessionUrl, 'Gruppentermin öffnen →')}</p>
    <p style="font-size:12px;color:#9ca3af;">Melde dich mit deinem Ardore-Konto an. Den Videozugang findest du auf der geschützten Terminseite.</p>
  `)
}

export function groupSessionReminderText(d: GroupSessionReminderData) {
  return `Hallo ${d.recipientName},\n\n${d.role === 'coach' ? 'Dein Gruppentermin steht bevor.' : `Dein Gruppencoaching mit ${d.coachName} steht bevor.`}\n\n${d.classTitle}\nTermin: ${d.scheduleLabel} (Europe/Berlin)\nDauer: ${d.durationMinutes} Minuten\n\nGruppentermin: ${d.sessionUrl}\nMelde dich mit deinem Ardore-Konto an. Den Videozugang findest du auf der geschützten Terminseite.\n\n– Das Ardore-Team`
}

// Transactional booking updates: cancellation is never a refund confirmation.
export interface CoachingUpdateData {
  recipientName: string
  customerName: string
  coachName: string
  title: string
  scheduleLabel: string
  role: 'customer' | 'coach'
  event: 'cancellation' | 'refund' | 'reschedule'
  oldScheduleLabel?: string
  amountCents: number
  totalRefundedCents: number
  bookingsUrl: string
}
function coachingUpdateCopy(d: CoachingUpdateData) {
  const amount = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(d.amountCents / 100)
  const total = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(d.totalRefundedCents / 100)
  if (d.event === 'reschedule') return { heading: 'Termin verschoben', message: `${d.role === 'coach' ? 'Dein Termin' : 'Deine Buchung'} „${d.title}“ wurde verschoben. Alter Termin: ${d.oldScheduleLabel ?? 'siehe Buchung'} (Europe/Berlin).`, note: 'Der oben genannte neue Termin ersetzt den bisherigen Termin. Den aktuellen Stand findest du in deinen Buchungen.' }
  return d.event === 'cancellation'
    ? { heading: 'Buchung storniert', message: d.role === 'customer'
      ? `Deine Buchung für „${d.title}“ mit ${d.coachName} wurde storniert.`
      : `Die Buchung von ${d.customerName} für „${d.title}“ wurde storniert.`,
      note: 'Diese Nachricht bestätigt die Stornierung. Falls eine Erstattung anfällt, erhältst du nach deren Bestätigung eine separate E-Mail.' }
    : { heading: 'Erstattung bestätigt', message: d.role === 'customer'
      ? `Für deine Buchung „${d.title}“ wurde eine Erstattung von ${amount} auf das ursprüngliche Zahlungsmittel bestätigt.`
      : `Für die Buchung von ${d.customerName} für „${d.title}“ wurde eine Erstattung von ${amount} an den Kunden bestätigt.`,
      note: `Insgesamt für diese Buchung erstattet: ${total}. ${d.role === 'customer'
        ? 'Bis der Betrag auf deinem Konto sichtbar ist, kann es je nach Zahlungsanbieter einige Werktage dauern.'
        : 'Den Stand deiner Auszahlung und etwaiger Rückbuchungen findest du in deiner Abrechnung.'}` }
}
export function coachingUpdateHtml(d: CoachingUpdateData) {
  const escape = (v: string) => v.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;')
  const copy = coachingUpdateCopy(d)
  return layout(`<h2 style="margin:0 0 16px;font-size:20px;color:#111827;">${copy.heading}</h2>
    <p style="font-size:14px;line-height:1.6;color:#374151;">Hallo ${escape(d.recipientName)},</p>
    <p style="font-size:14px;line-height:1.6;color:#374151;">${escape(copy.message)}</p>
    <p style="font-size:14px;line-height:1.6;color:#374151;"><strong>${d.event === 'reschedule' ? 'Neuer Termin' : 'Termin'}:</strong> ${escape(d.scheduleLabel)} (Europe/Berlin)</p>
    <p style="font-size:13px;line-height:1.6;color:#6b7280;">${escape(copy.note)}</p>
    <p style="margin-top:24px;">${button(escape(d.bookingsUrl), 'Zu meinen Buchungen')}</p>`)
}
export function coachingUpdateText(d: CoachingUpdateData) {
  const copy = coachingUpdateCopy(d)
  return `${copy.heading}\n\nHallo ${d.recipientName},\n\n${copy.message}\n\n${d.event === 'reschedule' ? 'Neuer Termin' : 'Termin'}: ${d.scheduleLabel} (Europe/Berlin)\n\n${copy.note}\n\nMeine Buchungen: ${d.bookingsUrl}\n\nArdore`
}
