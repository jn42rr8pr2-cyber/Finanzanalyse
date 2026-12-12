# Finanzanalyse

Desktop-Programm (Windows/Mac) für Budget- und Depotanalyse aus den PDF-/CSV-Unterlagen von ING, Scalable Capital (inkl. Baader), Trade Republic, Finvesto/FNZ, BSDEX und Kreditkarten.

- Alle Daten bleiben auf dem Rechner. Online abgefragt werden nur Kurse (EODHD mit eigenem Schlüssel: Börse Frankfurt/Xetra; Bitcoin über Kraken); das Fenster selbst hat keinen Netzzugriff.
- Unterlagen: ein Finanzen-Ordner mit je einem Unterordner pro Konto. Beim Einlesen werden nur neue oder geänderte Dateien gelesen.
- Persönliche Voreinstellungen (Konten, Kinder, Regeln) werden unter Einstellungen › Voreinstellungen geladen und sind nicht Teil dieses Repos.

Installer: unter Releases (bei jedem Push gebaut).

Entwicklung: `npm install`, `npm start`, `npm test`.
