# Startfreigabe für digitale Einmalkäufe

Der erste Verkaufsschritt umfasst herunterladbare digitale Produkte. Neue Abos
und Einzel- und Gruppenbuchungen bleiben pausiert. In gemeinsam genutzten
Umgebungen bleibt `ARDORE_DIGITAL_PURCHASES_ENABLED` bis zur Freigabe ungesetzt.

## Abnahme vor dem Start

| Bereich | Wann er abgenommen ist |
|---|---|
| Verkaufskatalog | Ein echter Coach und ein fertiges Produkt sind ausgewählt. Die Produktseite nennt Anbieter, Inhalt, Format, Endpreis und technische Anforderungen. Die Datei liegt im privaten Produkt-Bucket des Coaches. |
| Käuferweg | Anmeldung und Kontobestätigung, Warenkorb, Bestellübersicht, Kaufbestätigung, Bibliothek und Download sind mit einem Käuferkonto geprüft. Ein anderes Konto kann den Download nicht öffnen. Der Ablauf wurde auf Desktop und Mobilgeräten geprüft. |
| Angebote außerhalb des Starts | Neue Abos, Einzel- und Gruppenbuchungen sind serverseitig gesperrt. Downloads bestehender Käufe, Abo-Kündigungen, Chat und Kontolöschung bleiben erreichbar. |
| Rechtstexte | Die bereits vorbereiteten AGB- und Datenschutzentwürfe sind für diesen Vertriebsumfang freigegeben. Käufer sehen den rechtlichen Verkäufer, den Bestell- und Widerrufsablauf und die erforderlichen Angaben vor dem Kauf. Die Kaufbestätigung stellt die Vertragserklärung und Pflichtinformationen dauerhaft bereit. |
| Widerruf | Der Link bleibt auch bei pausierten Verkäufen erreichbar. Eine Testmeldung wird in der Datenbank erfasst, die Eingangsbestätigung kommt an, und der Support kann den Vorgang anhand der Nummer bearbeiten. |
| Abrechnung | Als eigener Freigabeschritt nach Gründung und Klärung des Steuer- und Rechnungsmodells. Einmalkauf, Belege, vollständige und teilweise Erstattung und Rückbuchung des Coach-Anteils werden für die vorgesehene Konfiguration abgenommen. |

Die Kaufbestätigung enthält die Bestellnummer und die Zustimmung zur sofortigen
Bereitstellung und verlinkt den Widerruf. Die finalen Pflichtinformationen
und die betrieblich nachgewiesene Zustellung bei einem Kauf stehen separat
zur Abnahme. Eine erfolgreiche CI gilt als technische Prüfung dieses Branches.

## Kaufbestätigungen

Vor der Veröffentlichung die Migration `20261204104842_digital_purchase_receipts.sql`
getrennt freigeben. Eine bestätigte neue digitale Live-Bestellung speichert
die Mailaufträge zusammen mit der Freischaltung in der Bibliothek. Der Versand
nutzt die bestätigte Adresse des Käuferkontos. Preis, Produkttitel und Anzeigename
des Anbieters stammen aus dem beim Kauf festgehaltenen Datenstand.

Der geplante Job wiederholt fehlgeschlagene Versuche mit derselben Versand-ID.
Er macht offene Fälle nach 20 Stunden zur manuellen Bearbeitung sichtbar.
Ändert sich die bestätigte Empfängeradresse vor einer Wiederholung, prüft
der Support die Zustellung. Die für die Wiederholung gespeicherten
Empfängerdaten werden nach erfolgreichem Versand geleert. Bei manueller
Bearbeitung den Versand oder die Klärung dokumentieren und die temporären
Empfängerdaten entfernen. Die Migration legt keine Mailaufträge für frühere
Bestellungen an.

## Widerrufe im Betrieb

1. Die Migration `20261203220750_digital_withdrawal_requests.sql` zuerst in
   einer isolierten Datenbank abnehmen. Die Anwendung in Produktion erst nach
   separater Freigabe der Migration und ihrer Anwendung veröffentlichen.
2. Der bestehende Mailversand verwendet als Standard `ardore.health@gmail.com`.
   Bei einem Wechsel `ARDORE_WITHDRAWAL_SUPPORT_EMAIL` auf die neue
   interne Funktionsadresse setzen. Das betriebliche Postfach
   erhält nur die Vorgangsnummer und Eingangszeit, die Inhaltsdaten bleiben
   in der zugriffsgeschützten Tabelle `public.digital_withdrawal_requests`.
3. Die Bestätigung an den Käufer enthält seine Erklärung, seine Eingabedaten
   und den Eingangszeitpunkt. Der geplante GitHub-Job versucht einen fehlenden
   Versand erneut. Ein angenommener Vorgang bleibt bei Mailfehlern gespeichert.
4. Support prüft unbearbeitete Vorgänge regelmäßig und leitet sie an den
   zuständigen Vertragspartner weiter. Wenn `buyer_delivery_at` fehlt, die
   Bestätigung zeitnah manuell versenden und den Versand dokumentieren. Zum
   Schutz vor Missbrauch versendet das System höchstens vier automatische
   Bestätigungen je Kontaktadresse innerhalb einer Stunde. Weitere
   Erklärungen werden gespeichert und brauchen eine manuelle Bestätigung.
   Nach 20 Stunden endet der automatische Wiederholungsversuch. Der
   Überwachungsjob meldet offene Fälle weiter, bis der Support den Versand
   oder die Bearbeitung dokumentiert.
5. Angenommene Erklärungen lösen keine automatische Erstattung aus. Die
   Entscheidung und ihre Zustellung im Bearbeitungsvorgang dokumentieren.
   Für Aufbewahrung und Löschung der Angaben gilt die für den Betreiber
   freigegebene Datenschutzregelung.

## Freigabe und Rücknahme

Erst nach der Abnahme den Einmalkauf-Schalter für den Start separat freigeben.
Für die Prüfung der Pause reichen lesende Anfragen an den Kaufstatus und
an die gesperrten Abo- und Coaching-Routen. Tritt beim Start ein Problem auf,
den Einmalkauf-Schalter deaktivieren. Bereits geöffnete Checkout-Sessions
können bis zum Ablauf noch abgeschlossen werden. Den Status bestehender
Käufe, Widerrufe und Downloads weiterhin überwachen.

## Stripe für den ersten Verkauf einrichten

Der vorbereitete Checkout setzt für den Start Kundenrechnungsadressen in
Deutschland, Euro, Kartenzahlung und einen Coach pro Warenkorb voraus. Vor der
Freigabe steuerlich klären, wer bei digitalen Leistungen als Leistender gilt
(§ 3 Abs. 11a UStG), ob Ardore im Namen des Coaches abrechnen darf und wie der
Vertriebsumfang, die Rechnungsadressen und der nötige Nachweis des Kundenorts
festgelegt werden dürfen. Stripe Connect bestimmt diese Fragen nicht.

1. Ardore als Betreiber in Stripe Live verifizieren. Connect sowie den
   signierten Plattform-Webhook und die eingeschränkten Live-Zugangsdaten
   nach bestehender Betriebsdokumentation einrichten. Die Verkaufspause bleibt
   während der Einrichtung aktiv.
2. Für jeden zum Start zugelassenen Coach das verbundene Konto, Kartenannahme,
   Transfers und Auszahlungen prüfen. In dessen Stripe-Konto den rechtlichen
   Namen, die vollständige deutsche Geschäftsanschrift und die passende,
   standardmäßig auf Rechnungen angezeigte Steuernummer oder USt-IdNr.
   hinterlegen. Die Angaben anhand eines erzeugten PDFs prüfen.
3. Bei Regelbesteuerung im Coach-Konto Stripe Tax mit deutscher Betriebsadresse
   und aktiver deutscher Standard-Registrierung einrichten. Je Download den
   zum Produkt passenden Stripe-Steuercode festlegen. Der hinterlegte Endpreis
   enthält die Umsatzsteuer. Für bestätigte Kleinunternehmer nach § 19 bleibt
   das Coach-Konto ohne aktive Steuerregistrierung in Stripe Tax. Der Checkout
   zeigt den Befreiungshinweis und setzt ihn auf die Rechnung.
4. Auf Ardore das bestätigte Steuerprofil als serverseitiges JSON in
   `ARDORE_DIGITAL_COACH_BILLING` eintragen. Schlüssel ist die Stripe-Konto-ID
   des Coaches. `sellerName` muss dem in Stripe für Käufer angezeigten Namen
   entsprechen. Ist im Geschäftsprofil kein Name gesetzt, verwendet Stripe
   den Anzeigenamen des verbundenen Kontos. `productTaxCodes` ordnet bei Regelbesteuerung Ardore-Produkt-IDs
   den geprüften Stripe-Codes zu. In Ardore Local kann dieselbe Struktur mit
   Testkonten hinterlegt werden. Schema-Beispiel mit fiktiven Kennungen

   ```json
   {
     "acct_BeispielVAT": {
       "treatment": "de_vat",
       "sellerName": "Beispiel Coaching GmbH",
       "productTaxCodes": { "8c9fb63f-cd9e-4e8d-a423-a5a18eec80e4": "txcd_10000000" }
     },
     "acct_Beispiel19": {
       "treatment": "de_small_business",
       "sellerName": "Erika Beispiel"
     }
   }
   ```

5. Wenn der Vertriebsumfang bestätigt ist, in Radar auf dem Plattformkonto
   für den markierten Checkout Zahlungen mit fehlender oder
   abweichender Rechnungsadresse blockieren. Vorgesehene Regel

   ```text
   Block if ::ardore_digital_billing_country:: = 'DE' AND (is_missing(:billing_address_country:) OR :billing_address_country: != 'DE')
   ```

   Im Stripe-Testmodus mit deutscher, abweichender und fehlender Adresse
   belegen, dass die Regel für diese Checkout-Zahlungen greift und durch keine
   Allow-Regel ausgehebelt wird. Die freigegebene Regel im vorgesehenen
   Live-Konto kontrollieren und erst dann `ARDORE_DIGITAL_DE_RADAR_VERIFIED=true`
   setzen. Diese Variable bestätigt eine Betriebsprüfung. Die Anwendung kann
   darüber den Zustand der Dashboard-Regel nicht abfragen.
6. Bei der Abnahme beide Steuerprofile durchspielen. Checkout, Rechnung,
   Zahlungsbeleg, Download und Webhook gemeinsam prüfen. Rückzahlungen als
   Korrekturbeleg zur ursprünglichen Rechnung in Stripe erfassen. Bei § 19
   den Befreiungshinweis auch im Korrekturbeleg aufnehmen. Eine bereits separat
   ausgelöste Rückzahlung beim Erstellen des Belegs zuordnen und kein zweites
   Mal erstatten. In Ardore den Korrekturbeleg und die Rückbuchung des
   Coach-Anteils prüfen. Automatisch kompensierte Grenzfälle (z. B. eine
   fehlende Rechnungsadresse trotz Radar) ebenfalls auf einen nötigen
   Korrekturbeleg prüfen.
7. Nach Abschluss der Betriebsabnahme `ARDORE_DIGITAL_PURCHASES_ENABLED=true`
   für den Einmalkauf separat freigeben. Solange einer der beiden Schalter
   fehlt, bleibt der digitale Live-Checkout geschlossen.

Quellen: [§ 3 UStG](https://www.gesetze-im-internet.de/ustg_1980/__3.html),
[§ 34a UStDV](https://www.gesetze-im-internet.de/ustdv_1980/__34a.html),
[Stripe Tax für Plattformen](https://docs.stripe.com/tax/tax-for-platforms),
[Radar-Regelreferenz](https://docs.stripe.com/radar/rules/reference),
[Radar-Adressattribute](https://docs.stripe.com/radar/rules/supported-attributes#addresses).
