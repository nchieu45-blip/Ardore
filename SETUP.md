# Ardore – Setup-Anleitung

## 1. Supabase einrichten

1. Erstelle ein Projekt auf [supabase.com](https://supabase.com)
2. Gehe zu **SQL Editor** und führe `supabase/schema.sql` aus
3. Gehe zu **Settings → API** und kopiere:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
4. Unter **Authentication → URL Configuration**, setze:
   - Site URL: `http://localhost:3000` (Dev) / deine Produktions-URL

## 2. Stripe einrichten

1. Erstelle ein Konto auf [stripe.com](https://stripe.com)
2. Aktiviere **Stripe Connect** unter Dashboard → Connect
3. Kopiere aus **Developers → API Keys**:
   - `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`
   - `STRIPE_SECRET_KEY`
4. Webhook erstellen unter **Developers → Webhooks**:
   - Endpoint: `https://deine-domain.com/api/webhooks/stripe`
   - Events: `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`
   - Kopiere den **Signing Secret** → `STRIPE_WEBHOOK_SECRET`

## 3. .env.local befüllen

```env
NEXT_PUBLIC_SUPABASE_URL=https://xxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOi...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOi...

NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_...
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...

NEXT_PUBLIC_APP_URL=http://localhost:3000
```

## 4. Entwicklungsserver starten

```bash
npm run dev
```

## 5. Auf Hostinger deployen

Die Produktion läuft auf `https://www.ardore-health.com` als Hostinger-Node.js-Anwendung.
Das verbundene GitHub-Repository deployt den Branch `main` automatisch.

- Node.js: 22
- Framework: Next.js
- Build-Skript: `npm run build`
- Build-Ausgabe: `.next`
- Produktionsstart: `npm run start`

Setze die benötigten Umgebungsvariablen in hPanel. `NEXT_PUBLIC_APP_URL` und
`NEXT_PUBLIC_BASE_URL` verwenden `https://www.ardore-health.com`.
Zusätzlich zu Supabase und Stripe benötigt die Produktion `RESEND_API_KEY`,
`CRON_SECRET` und `ANTHROPIC_API_KEY`. Stripe bleibt im Testmodus; Daily ist deaktiviert.

Die drei Cron-Aufgaben laufen über `.github/workflows/ardore-cron.yml`.
Die GitHub-Variable `ARDORE_BASE_URL` verwendet die Produktions-URL; der GitHub-Secret
`CRON_SECRET` muss dem Wert in Hostinger entsprechen.

Nach jedem Deployment den abgeschlossenen Build in hPanel und die Produktions-URL prüfen.

### Schalter für digitale Einmalkäufe

`ARDORE_DIGITAL_PURCHASES_ENABLED` ist serverseitig. Fehlt die Variable oder
steht sie auf `false`, bleiben Einmalkäufe in gemeinsam genutzten Umgebungen
pausiert. Nur der exakte Wert `true` zusammen mit einem Stripe-Live-Schlüssel
öffnet dort Checkout, Kaufstatus, Kaufabgleich und die Rabattprüfung für
digitale Produkte. Neue Abos und Coaching-Buchungen bleiben gesperrt.
Die isolierte lokale Sandbox mit lokaler Supabase und Stripe-Testschlüssel
behält ihren bisherigen Zugriff.

Den Produktionsschalter erst nach separater Freigabe und Abnahme des
Live-Rechnungs-, Steuer- und Erstattungsablaufs aktivieren. Das Ausschalten
stoppt neue Checkouts in Ardore. Bereits bei Stripe geöffnete Sessions können
bis zu ihrer Ablaufzeit weiterlaufen. Webhooks verarbeiten solche Käufe weiter.

Für lokale Webhook-Tests verwende [Stripe CLI](https://stripe.com/docs/stripe-cli):
```bash
stripe listen --forward-to localhost:3000/api/webhooks/stripe
```
