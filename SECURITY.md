# Sicherheit und Datenschutz

Finanzanalyse verarbeitet sensible Finanzdaten. Sie bleiben auf dem eigenen Rechner.

## Speicherung
- Alle eingelesenen Daten liegen verschlüsselt in `finanzdaten.enc` im Programmordner (Electron `safeStorage`: Windows-Anmeldekonto bzw. Mac-Schlüsselbund). Die alte Klartextdatei wird beim ersten Speichern entfernt.
- Der EODHD-Schlüssel liegt in denselben verschlüsselten Daten.
- Sicherungen („Sicherung speichern“) und der iPhone-Export (`.fanx`) sind mit einem eigenen Passwort verschlüsselt: AES-256-GCM, Schlüssel per PBKDF2-SHA-256 mit 600.000 Runden, mindestens 9 Zeichen.
- Für den automatischen iPhone-Export liegt dessen Passwort per `safeStorage` verschlüsselt auf dem Rechner.

## Zugriff
- Mac: Touch ID beim Start, nach Ruhezustand, Bildschirmsperre und 15 Minuten ohne Eingabe (abschaltbar).
- Windows (und Mac ohne Touch ID): App-Passwort (mind. 9 Zeichen, Groß-/Kleinbuchstaben, Zahl, Sonderzeichen), gespeichert nur als scrypt-Hash in `sperre.json`; gleiche Sperrzeitpunkte, Wartezeit nach Fehlversuchen. Es ist eine Zugangssperre: Die Daten selbst bleiben über das Windows-Konto verschlüsselt.
- iPhone-Web-App: Daten nur im Arbeitsspeicher, Sperre nach 15 Minuten ohne Eingabe oder 5 Minuten im Hintergrund.

## Netzwerk
- Das Programmfenster darf keine Verbindungen aufbauen. Kursabfragen laufen im Hauptprozess und nur zu `eodhd.com` und `api.kraken.com`. Übertragen werden nur ISINs bzw. Kürzel und der eigene Schlüssel, nie Bestände oder Beträge.
- Die iPhone-Web-App wird über GitHub Pages ausgeliefert, lädt aber keine Daten nach (CSP `connect-src 'self'`). Die Exportdatei wird nur auf dem Gerät entschlüsselt.

## Oberfläche
- `contextIsolation`, `sandbox`, kein `nodeIntegration`, Whitelist im Preload, Absenderprüfung je Aufruf, keine Navigation und keine neuen Fenster.
- Content-Security-Policy ohne Inline-Skripte. Namen aus Dateien werden vor der Anzeige maskiert.

## Einlesen
- Je Datei höchstens 25 MB, PDFs höchstens 60 Seiten. PDF-Leser ohne `eval`.
- Bekannte Schwachstelle: Das npm-Paket `xlsx` (SheetJS 0.18.5) hat offene Meldungen (Prototype Pollution, ReDoS) ohne Korrektur auf npm. Es liest nur Holdings-Dateien aus dem Ordner „Holdings“. Dort nur Dateien direkt von den ETF-Anbietern ablegen.

## Grenzen
- Installer sind nicht signiert. Prüfsummen liegen jedem Release bei (`SHA256SUMS-*.txt`).
- Unverschlüsselt sind: CSV-Export der Positionen und Voreinstellungen (Konten, Regeln, keine Beträge).
- Ältere Fassungen von Exportdateien können im iCloud-Verlauf liegen.
- Der Code ist überwiegend KI-erstellt. Ein unabhängiges Review fehlt.
