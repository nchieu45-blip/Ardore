# Abgleich mit der Produktionshistorie

Stand 29. November 2026 für das Supabase-Projekt von Ardore. Die Tabelle ordnet frühere Git-Versionen den ausgeführten Migrationen zu. Maßgeblich für Inhalt und Reihenfolge sind die in `supabase_migrations.schema_migrations` gespeicherten SQL-Anweisungen. Ein Abgleich anhand der Dateinamen allein erkennt unterschiedliche SQL-Inhalte nicht.

| Frühere Git-Version | Produktionsversion | Inhalt |
| --- | --- | --- |
| `20261004170236` | `20261004173508` | Rabatte reservieren und einlösen. SQL identisch. |
| `20261004182506` | `20261004182515` | Abgleich verspäteter Buchungszahlungen. SQL identisch. |
| `20261029005756` | `20261110114243` | Geschlossenen Freigabeschalter installieren. SQL identisch. |
| `20261018120029` | `20261113172746` | Dateien bei Kontolöschung schützen. SQL identisch. |
| `20261019131618` | `20261113172800` | Öffentliche Datenbankansichten einschränken. SQL identisch. |
| `20261023090520` | `20261113172826` | Schreibzugriffe während der Kontolöschung sperren. SQL identisch. |
| `20261029014533` | `20261113220023` | In Produktion öffnete dieser Schritt die Kontolöschung und ließ den Versand pausiert. Der frühere Entwurf öffnete beides. |
| `20261110115655` | `20261113221252` | In Produktion setzte die Versandfreigabe eine aktive Kontolöschung voraus. Der frühere Entwurf setzte bei pausiertem Versand eine geschlossene Kontolöschung voraus. |
| `20261114124823` | `20261114130017` | Offene Abo-Checkouts absichern. SQL identisch. |
| `20261116194507` aus PR #23 | `20261116195229` | Sichtbarkeit von 1:1-Angeboten und Verfügbarkeiten. SQL identisch. |

Die beiden Freigabeschritte liegen als exakte Produktionsfassungen im Migrationsverzeichnis. Die Prüfungen für ihre Zwischenzustände beschreibt die [Versanddokumentation](notification-resume.md). Die Migration aus [PR #23](https://github.com/nchieu45-blip/Ardore/pull/23) gehört genau einmal unter ihrer Produktionsversion in die Historie. Bei Übernahme dieses Abgleichs kann der ältere PR als abgedeckt geschlossen werden.

## Abnahme

1. Im isolierten lokalen Stack die Kontolöschung mit geschlossener Versandsperre, die anschließende Journalprüfung und die Sichtbarkeit aktivierter und deaktivierter Angebote testen. Der Runner erzeugt eine separate Datenbank aus dem lokalen Testschema und räumt sie anschließend auf.
2. Versionsliste auf beiden Seiten vergleichen. Für die zehn betroffenen Versionen zusätzlich die SHA-256-Prüfsumme der unveränderten Dateibytes mit der gespeicherten SQL-Anweisung vergleichen. Zum Prüfdatum enthielten alle zehn Einträge jeweils eine Anweisung im Feld `statements`.
3. Gegen das verknüpfte Ziel ausschließlich die Vorschau ausführen. Erwartetes Ergebnis ist eine aktuelle Datenbank mit null ausstehenden Migrationen.

```sh
node scripts/test-isolated-account-deletion-release.mjs --run-isolated
supabase db push --linked --dry-run --skip-vault
```

Ein älterer Entwicklungs- oder Staging-Stand kann die früheren Git-Versionen enthalten. Dort Versionsliste, SQL und Freigabezustand separat prüfen, bevor jemand die Migrationen einspielt. In der hier geprüften Produktion sind alle zehn Versionen bereits ausgeführt.

Der zusätzliche lokale Durchlauf aller 60 Versionen verwendete die historischen Schemavoraussetzungen des lokalen Ardore-Teststacks. Bei Version 014 wurde ausschließlich die Spalte `is_demo` angelegt. Die historischen Auth-Demodaten waren für den Strukturtest entbehrlich. Alle zehn abgeglichenen Migrationen liefen vollständig und in Dateireihenfolge.
