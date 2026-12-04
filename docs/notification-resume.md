# Versandfreigabe nach Aktivierung der Kontolöschung

Am 13. November 2026 erfolgte die Freigabe in zwei Schritten. Die früheren Freigabeentwürfe sind in der [Migrationshistorie](migrationshistorie.md) zugeordnet.

| Zeitpunkt | Kontolöschung | Benachrichtigungen |
| --- | --- | --- |
| Nach Installation des Freigabeschalters und der drei Schutzmigrationen | geschlossen | pausiert |
| Nach `20261113220023_enable_account_deletion_keep_notifications_paused.sql` | aktiv | pausiert |
| Nach `20261113221252_resume_notifications_keep_account_deletion_enabled.sql` | aktiv | freigegeben |

Die zweite Migration prüft den Ausgangszustand, die Trigger und die vorgeschaltete API-Prüfung. Sie sperrt die drei Versandjournale für die Dauer der Prüfung. Laufende, zurückgehaltene oder bereits versuchte und unbestätigte Aufträge brechen die Freigabe ab. Eine Wiederholung bei freigegebenem Versand bricht ebenfalls ab. Offene Zustellungen müssen anhand der beim Anbieter erfassten Vorgänge geklärt werden.

## Lokal prüfen

```sh
node scripts/test-isolated-account-deletion-release.mjs --run-isolated
node --test scripts/verify-session-crons.mjs scripts/verify-group-session-reminders.mjs scripts/verify-coaching-emails.mjs
```

Der isolierte Test prüft die Zwischenzustände, neun ungeklärte Zustände in drei Journalen, vier Versand-Endpunkte und das Verhalten bei einer Wiederholung. Ein simulierter Anbieter prüft die Wiederholung nach verlorener Antwort. Der tatsächliche E-Mail-Eingang erfordert einen separaten Zustelltest mit freigegebenen Empfängern.
