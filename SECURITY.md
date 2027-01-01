# Sicherheit und Datenschutz

Finanzanalyse verarbeitet sensible Finanzdaten. Sie bleiben auf dem eigenen Rechner.

## Speicherung
- Alle eingelesenen Daten liegen verschlüsselt in `finanzdaten.enc` im Programmordner (Electron `safeStorage`: Windows-Anmeldekonto bzw. Mac-Schlüsselbund). Die alte Klartextdatei wird beim ersten Speichern entfernt.
- Der EODHD-Schlüssel liegt in denselben verschlüsselten Daten.
- Ohne verfügbare Betriebssystem-Verschlüsselung wird nicht gespeichert (kein Klartext-Fallback).
- Sicherungen („Sicherung speichern“) und der iPhone-Export (`.fanx`) sind mit einem eigenen Passwort verschlüsselt: AES-256-GCM, Schlüssel per PBKDF2-SHA-256 mit 600.000 Runden, Passwort mindestens 12 Zeichen (Passphrase empfohlen), Unicode-normalisiert (NFC). Ab Format-Version 2 sind die Kopfdaten mit authentifiziert, die Rundenzahl ist begrenzt.
- Der Hauptprozess schreibt Exporte und Sicherungen nur, wenn sie verschlüsselt sind (Ausnahme: Voreinstellungen ohne Beträge, CSV-Export der Positionen).
- Automatische Sicherung (optional): gleiche Verschlüsselung, höchstens eine Datei pro Tag im selbst gewählten Ordner, die letzten 8 bleiben. Das Passwort liegt per `safeStorage` verschlüsselt auf dem Rechner.
- Für den automatischen iPhone-Export liegt dessen Passwort per `safeStorage` verschlüsselt auf dem Rechner.

## Zugriff
- Mac: Touch ID beim Start, nach Ruhezustand, Bildschirmsperre und 15 Minuten ohne Eingabe (abschaltbar).
- Windows (und Mac ohne Touch ID): App-Passwort (mind. 9 Zeichen, Groß-/Kleinbuchstaben, Zahl, Sonderzeichen), gespeichert nur als scrypt-Hash in `sperre.json`; gleiche Sperrzeitpunkte, Wartezeit nach Fehlversuchen. Es ist eine Zugangssperre: Die Daten selbst bleiben über das Windows-Konto verschlüsselt.
- Optional Google Authenticator (TOTP nach RFC 6238, 6 Stellen, 30 s, ±1 Zeitfenster, jeder Code nur einmal) als zusätzlicher Faktor zu Touch ID bzw. App-Passwort. Das Geheimnis liegt per `safeStorage` verschlüsselt in `sperre.json`. Wie die übrige Sperre schützt es die Oberfläche, nicht gegen Schadsoftware unter dem eigenen Konto. Handy verloren: `sperre.json` löschen.
- iPhone-Web-App: Daten nur im Arbeitsspeicher, Sperre nach 15 Minuten ohne Eingabe oder 5 Minuten im Hintergrund.
- Knopf „🔒 Sperren“ oben rechts sperrt sofort (Desktop: danach Passwort bzw. Touch ID und, falls eingerichtet, Google-Authenticator-Code; iPhone: Export-Passwort). Ohne eingerichtete Sperre bietet der Knopf die Einrichtung an.

## Netzwerk
- Das Programmfenster darf nur lokale Dateien laden (alle anderen Schemata gesperrt), Berechtigungsanfragen werden abgelehnt.
- Die Kurs-Sitzung prüft jede Anfrage einschließlich Weiterleitungen gegen die Liste. Der EODHD-Schlüssel steht in der URL und kann in Protokollen des Anbieters landen; der Anbieter sieht die abgefragten ISINs. Kursabfragen laufen im Hauptprozess und nur zu `eodhd.com` und `api.kraken.com`. Übertragen werden nur ISINs bzw. Kürzel und der eigene Schlüssel, nie Bestände oder Beträge.
- Scalable-Abruf (optional): Das Programm startet ohne Shell das im Dialog gewählte offizielle Zusatzprogramm und nutzt nur feste Lesebefehle (Depots, Buchungen, Bestand). Abgerufen wird nur, wenn dessen Anmeldung auf „nur lesen“ steht (`--local-read-only`). Diese Sperre gilt auf diesem Rechner; der Zugang selbst könnte bei Scalable auch handeln. Passwort und Sitzung kennt die Finanzanalyse nicht, angemeldet wird im Browser (nur Adressen unter `scalable.capital`), die Sitzung verwaltet das Zusatzprogramm.
- Die iPhone-Web-App wird über GitHub Pages ausgeliefert, lädt aber keine Daten nach (CSP `connect-src 'self'`). Die Exportdatei wird nur auf dem Gerät entschlüsselt.

## Oberfläche
- `contextIsolation`, `sandbox`, kein `nodeIntegration`, Whitelist im Preload, Absenderprüfung je Aufruf, keine Navigation und keine neuen Fenster.
- Content-Security-Policy ohne Inline-Skripte. Namen aus Dateien werden vor der Anzeige maskiert.

## Dateien und Links
- Einlesen, Text anzeigen, Öffnen und Zeigen nur innerhalb des Finanzen-Ordners (Standardordner oder im Dialog gewählt).
- Links öffnen nur zu den Holdings-Seiten der Anbieter, EODHD, Scalable Capital, dem Scalable-Zusatzprogramm und den eigenen Releases.

## Einlesen
- Je Datei höchstens 25 MB, PDFs höchstens 60 Seiten. PDF-Leser ohne `eval`.
- Excel über SheetJS 0.20.3 vom SheetJS-Server (die npm-Version 0.18.5 hat bekannte Lücken); der Build prüft die Version.

## Release und Web-App
- Installer baut ein Zeitplan (nur fehlende der aktuellen Version) oder ein Knopfdruck, das Veröffentlichen wartet auf Freigabe (Environment `release`). Actions sind auf Commit-Hashes festgelegt, Schreibrecht nur im Release-Job.
- Die Web-App wird nur vom festen Branch veröffentlicht (Freigabe über Environment `github-pages`). Sie zeigt ihre Version und meldet Updates.
- Empfohlen: 2FA für das GitHub-Konto, Branch-Schutz.

## Grenzen
- Die App-Sperre (Touch ID / App-Passwort) sperrt nur die Oberfläche. Schadsoftware unter deinem Benutzerkonto kann die Daten über die Betriebssystem-Verschlüsselung trotzdem lesen und `sperre.json` ändern. Wirksam dagegen sind Festplattenverschlüsselung (BitLocker, FileVault), ein starkes Kontopasswort und ein sauberes System.
- Das Passwort des automatischen iPhone-Exports liegt ebenso über die Betriebssystem-Verschlüsselung auf dem Rechner.
- Installer sind nicht signiert. Prüfsummen liegen jedem Release bei (`SHA256SUMS-*.txt`).
- Unverschlüsselt sind: CSV-Export der Positionen und Voreinstellungen (Konten, Regeln, keine Beträge).
- Ältere Fassungen von Exportdateien können im iCloud-Verlauf liegen.
- Der Code ist überwiegend KI-erstellt. Ein unabhängiges Review fehlt.
