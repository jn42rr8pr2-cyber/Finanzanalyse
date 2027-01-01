# Finanzanalyse

Desktop-Programm (Windows/Mac) für Budget- und Depotanalyse aus den PDF-/CSV-Unterlagen von ING, Scalable Capital (inkl. Baader), Trade Republic, Finvesto/FNZ, BSDEX und Kreditkarten.

- Alle Daten bleiben auf dem Rechner. Online abgefragt werden nur Kurse (EODHD mit eigenem Schlüssel: Börse Frankfurt/Xetra; Bitcoin über Kraken); das Fenster selbst hat keinen Netzzugriff.
- Unterlagen: ein Finanzen-Ordner mit je einem Unterordner pro Konto. Beim Einlesen werden nur neue oder geänderte Dateien gelesen.
- Scalable Capital optional per Abruf: über das offizielle Zusatzprogramm [Scalable CLI](https://github.com/ScalableCapital/scalable-cli), nur lesend (Einstellungen › Scalable Capital abrufen). Ordergebühren und Kontostände kommen weiter aus den PDFs.
- Persönliche Voreinstellungen (Konten, Kinder, Regeln) werden unter Einstellungen › Voreinstellungen geladen und sind nicht Teil dieses Repos.

Installer: unter Releases. Ein Zeitplan baut alle 30 Minuten, was für die aktuelle Version noch fehlt (sofort: Actions › Installer bauen › Run workflow). Windows und Mac laufen unabhängig, veröffentlicht wird erst nach Freigabe.

Entwicklung: `npm install`, `npm start`, `npm test`.

## iPhone (Web-App)

Kostenlos und ohne App Store: https://jn42rr8pr2-cyber.github.io/Finanzanalyse/ in Safari öffnen → Teilen → „Zum Home-Bildschirm“.

1. Desktop-App: Einstellungen › „Für iPhone exportieren …“, Passwort vergeben, Datei (`.fanx`) in iCloud Drive speichern.
2. Web-App: „Export-Datei wählen“ → Datei aus iCloud Drive → Passwort.

Die Datei ist mit AES-256-GCM verschlüsselt (Schlüssel per PBKDF2-SHA-256, 600.000 Runden). Entschlüsselt wird nur auf dem iPhone; die Web-App darf per Content-Security-Policy keine Verbindungen nach außen aufbauen. Das Passwort wird nicht gespeichert, die verschlüsselte Datei bleibt für den nächsten Start im Browser-Speicher. Auf dem iPhone wird nur angezeigt, nicht eingelesen oder bearbeitet.
