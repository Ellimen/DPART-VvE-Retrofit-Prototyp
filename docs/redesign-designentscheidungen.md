# Redesign: Entscheidungen und wissenschaftliche Grundlage

Branch: `redesign/information-overload`

Ausgangspunkt: `69efe00` auf `nextjs-prototype`

Stand: 13. Dezember 2026

## Ziel und Abgrenzung

Das Redesign soll die Arbeit an einem **Sanierungsprojekt** übersichtlicher machen. Es setzt keine bestimmte Maßnahme wie Photovoltaik voraus. Projektbezug, nächste Aufgabe, Vergleich und Hilfen sollen leichter auffindbar sein. Die Benutzeroberfläche verwendet weiterhin einfaches Englisch.

Die folgenden Entscheidungen sind Gestaltungsannahmen, die sich auf Forschung stützen. Sie sind **kein Nachweis**, dass dieser Prototyp Information Overload tatsächlich reduziert. Die zitierten Arbeiten untersuchen andere Aufgaben und Zielgruppen. Eine Wirkung im VvE-Kontext muss gesondert geprüft werden.

## 1. Dashboard: Projektbezug und nächste Aufgabe

**Entscheidung:** Eine zusammenhängende Projektkarte zeigt die Bezeichnung des Gebäudes, seinen Ort und die nächste offene Aufgabe. Der Hauptbutton führt unmittelbar in diesen Schritt. Die Aufgabe basiert auf dem gespeicherten Bearbeitungsstand; bei fehlenden Angaben benennt sie die benötigten Felder. Gebäudeübersicht und Hintergrund liegen darunter in einem aufklappbaren Bereich.

**Warum:** Auf der Startseite muss erkennbar sein, zu welchem Sanierungsprojekt eine Aufgabe gehört. Die wichtigsten Informationen sollen ohne Durchlesen aller Gebäudedaten auffallen. Die frühere große Gebäudeübersicht erhält deshalb weniger Gewicht.

**Paper-Bezug:** Arnold et al. empfehlen in Abschnitt 4.1.3 eine überschaubare, anpassbare Informationsmenge und erreichbare Hintergrundinformationen [1]. Patel et al. behandeln die Priorisierung aufgabenbezogener Kerninformationen sowie Überblick und Details auf Anforderung [2, G01–G06, G47–G50].

**Eigene Umsetzung:** Die konkrete Projektkarte, ihre Größe und ein einzelner Hauptbutton sind unsere Übertragung auf diesen Prototyp. Die Paper schreiben dieses Layout nicht vor. Gebäudename und Projekttyp bleiben allgemein; eine zusätzliche Datenbankeigenschaft für einen Projekttitel wird nicht eingeführt.

Datei: `app/project-dashboard.tsx`.

## 2. Workflow: voller Prozess, ausgewählte Phase im Detail

**Entscheidung:** Alle vier Phasen bleiben als kompakte Auswahl sichtbar. Darunter erscheinen die Schritte der ausgewählten Phase. Die aktuelle Phase wird aus dem gespeicherten Fortschritt abgeleitet. Bereits abgeschlossene Schritte tragen einzeln „Completed“. Spätere Schritte und Abstimmungen bleiben im Ablauf sichtbar und beschreibbar. Ihre Kennzeichnung lautet „Upcoming“.

**Warum:** Die Orientierung über das gesamte Vorhaben soll erhalten bleiben, ohne vier lange Spalten gleichzeitig lesen zu müssen. Die Anwendung zeigt den vollständigen Prozess. Es werden keine späteren Schritte als erledigt dargestellt, nur weil die detaillierte Machbarkeitsstudie abgeschlossen ist. Danach verweist das Dashboard auf die Vorbereitung der Szenarioabstimmung.

**Paper-Bezug:** Die Gestaltung übernimmt das Prinzip „Überblick, dann Details“ und die Darstellung von Beziehungen aus Patel et al. [2, G47–G52]. Der Wechsel zwischen den vier Phasen ist eine projektspezifische Umsetzung.

**Grenze:** Der detaillierte Bearbeitungsumfang bleibt 1.3 und 2.1. Das Redesign entwickelt keine zusätzlichen Fachfunktionen für die übrigen Schritte und führt keine echten Abstimmungen aus. Die vollständige Prozessdarstellung ist von der funktionalen Abdeckung zu unterscheiden.

Dateien: `app/workspace.tsx`, bestehendes Prozessmodell in `app/prototype.ts`.

## 3. Informationsmenge: Einstellungen und aufklappbare Details

**Entscheidung:** Die vorhandenen Einstellungen behalten ihre Schlüssel und Werte. „Quick view“ zeigt zunächst Aufgabe und Kerndaten. „Detailed view“ öffnet zusätzlich Projektkontext und Beschreibungen im Workflow. Der Szenarienvergleich zeigt entsprechend mehr Kriterien. Unabhängig davon lassen sich diese Bereiche einzeln öffnen oder schließen.

**Warum:** Die gewünschte Informationsmenge unterscheidet sich nach Erfahrung und Aufgabe. Eine kurze Ansicht darf den Zugang zu ergänzenden Angaben nicht verhindern.

**Paper-Bezug:** Dies überträgt die Anpassbarkeit und den Zugang zu Hintergrundinformationen aus Arnold et al. [1, Abschnitt 4.1.3]. Die dort diskutierte Evidenz zur Darstellung stammt vorwiegend aus dem medizinischen Bereich. Nicht alle untersuchten Maßnahmen messen Information Overload direkt. Die Übertragung auf Sanierungen bleibt deshalb eine Annahme.

**Erhalten:** Fragezeichen-Hilfen, vordefinierte Fragen, die Einstellung zum Anzeigen dieser Fragen und der Kontext des aktuellen Schritts. Die Einstellung „No“ für Fragevorschläge schaltet weder Aufgabenhinweise noch Feldhilfen ab. Sie gilt nun auch für die Beispielfragen im allgemeinen Chat. Speichern, Verwerfen, Importprüfung und Abschlussbedingungen verwenden die bestehenden Funktionen.

Dateien: `app/workspace.tsx`, `app/project-dashboard.tsx`, `app/scenario-comparison.tsx`. Die vorhandenen Komponenten `task-assistant.tsx`, `assessment-field.tsx` und `prompt-suggestions.tsx` werden weiterverwendet.

## 4. Farben und Icons: gezielte, wiederkehrende Signale

**Entscheidung:** Neutrale Flächen bilden die Grundlage. Grün mit Rand kennzeichnet die Auswahl bzw. einen positiven Status. Blau bezeichnet den laufenden Zustand, Gelb einen offenen Prüfbedarf und Rot eine ausdrücklich negative technische Bewertung. Statusangaben enthalten immer auch Text. Die bestehenden Energie- und Zustandsbewertungen behalten ihre eigene beschriftete Skala. Die vier Prozessphasen benötigen keine vier konkurrierenden Farbpaletten mehr.

**Warum:** Farben sollen beim Finden und Unterscheiden helfen. Ein farbiger Hintergrund allein erklärt weder eine Bewertung noch eine notwendige Handlung. Die Farbwerte sind eigene Gestaltungsentscheidungen, keine wissenschaftlich vorgeschriebene Palette.

**Paper-Bezug:** Patel et al. behandeln visuelle Hierarchie, Farbe und konsistente Organisation [2, G01 und G11–G14]. Goetz und Neider untersuchen den Einfluss von Einfachheit und Konkretheit von Icons auf die visuelle Suche [3].

**Eigene Umsetzung und Grenze:** Einfache Linienicons werden mit Text kombiniert. Wiederkehrende Bereiche verwenden dasselbe Icon. Labels und Tastaturfokus sind ergänzende Bedienbarkeitsentscheidungen. Die Icon-Experimente beweisen keine Verringerung von Information Overload bei VvE-Mitgliedern. Auch die konkrete Bedeutung von Grün, Gelb und Rot wird dort nicht für diesen Kontext validiert.

Dateien: `app/icons.tsx`, `app/information-design.css`; bestehende `app/rating-badges.tsx`.

## 5. Filter und Sortierung: sichtbar, unmittelbar und umkehrbar

**Entscheidung:** Der Vergleich kann alle Szenarien, Szenarien mit offenen Prüfungen oder als machbar markierte Szenarien zeigen. Sortierung erfolgt auf ausdrücklichen Wunsch nach Name oder unterem Investitionsschätzwert. Bei unterschiedlichen Investitionsgrundlagen wird die Kostensortierung gesperrt. Die Oberfläche zeigt Ergebniszahlen und eine Rücksetzmöglichkeit. Auch die Suche in längeren Eingabelisten zeigt Trefferzahl und „Clear search“. Kategorienfilter bieten einen direkten Rückweg zu allen Kategorien.

**Warum:** Nutzer sollen wissen, welche Einträge gerade ausgeblendet sind. Filtern und Sortieren dürfen weder Daten löschen noch die gespeicherte Reihenfolge oder die bevorzugte Variante verändern. Fehlende Investitionswerte stehen bei Kostensortierung am Ende. Ein niedriger Preis wird nicht automatisch als beste Entscheidung gewertet.

**Paper-Bezug:** Ahlberg et al. beschreiben unmittelbar sichtbare Ergebnisse und rasche, umkehrbare Abfragen [4]. Ihr Experiment betraf das Periodensystem und 18 Chemiestudierende; dies ist keine Untersuchung von VvE-Entscheidungen. Die konkrete Auswahl unserer Filter folgt den vorhandenen Projektdaten.

**Offene Punkte:** Ob eine freie Textsuche oder zusätzliche Filter im Szenarienvergleich gebraucht werden, sollte mit Nutzern geprüft werden. Es wird keine automatische Rangfolge durch KI hinzugefügt.

Dateien: `lib/scenario-view.ts`, `app/scenario-comparison.tsx`, `app/record-list.tsx`, `app/assessment.tsx`.

## 6. Vergleich: gleiche Kriterien nebeneinander, Quellen erreichbar

**Entscheidung:** Kriterien stehen in Zeilen, Szenarien in Spalten. Technischer Status, Investitionsspanne und -grundlage, jährlicher Energieeffekt, offene Punkte und verfügbare Quellen sind in der kurzen Ansicht erreichbar. Weitere Details ergänzen Maßnahmen, technische Befunde, Energiebezugsgröße und verknüpfte geplante Instandhaltung. Bei vielen Szenarien kann die Tabelle horizontal gescrollt werden.

**Warum:** Die gleiche Frage lässt sich für mehrere Optionen direkt vergleichen. „Not estimated“ und „Source not recorded“ benennen fehlende Angaben. Eine fehlende Quelle wird nicht durch einen erfundenen Nachweis ersetzt. Bereits geplante Instandhaltung wird als Referenz gezeigt; sie wird nicht automatisch von Sanierungskosten abgezogen.

**Paper-Bezug:** Häubl und Trifts untersuchen interaktive Entscheidungshilfen einschließlich einer Vergleichsmatrix in einer simulierten Einkaufsumgebung [5]. Der Vergleich gleicher Kriterien ist die übernommene Idee. Die konkreten Sanierungskriterien und Sicherheitsregeln folgen unserem Datenmodell und der fachlichen Aufgabe.

**Grenze:** Das Paper zeigt nicht, dass die günstigste Sanierungsoption die richtige ist. Unsere Oberfläche vergibt keinen Gesamtscore und trifft keine Szenarioentscheidung. Quellenverweise stammen aus den vorhandenen Daten; der Vergleich erzeugt keine neue Evidenz.

Dateien: `app/scenario-comparison.tsx`, bestehende manuelle Eingaben in `app/feasibility.tsx`. Die vorhandenen Ollama-Funktionen und ihre Bestätigungsschritte bleiben erhalten.

## 7. Bauteile, Instandhaltung und Chat

Bauteile bleiben mit ihrer Instandhaltung verbunden. Bestehende Kategorien, Zustandsanzeigen, aufklappbare Einträge und Filter werden weitergenutzt. Neue Filterhinweise machen die aktuelle Auswahl deutlicher. Die Darstellung ändert keine Verknüpfungen, importierten Werte oder historischen Einträge.

Der allgemeine Chat bleibt eine eigene Seite. Schrittbezogene Hilfe bleibt am aktuellen Arbeitsschritt erreichbar. Der auf dem Dashboard verfügbare Chatbutton liegt unten rechts, damit er keine Überschrift verdeckt. Hintergrund und technische Umsetzung werden nicht als zusätzliche Pflichttexte in den Arbeitsablauf aufgenommen.

Dies sind Kontinuitäts- und Bedienbarkeitsentscheidungen. Für die Weiterverwendung einzelner vorhandener Buttons gibt es keine gesonderte empirische Aussage aus einem Paper. Das übergeordnete Prinzip erreichbarer Zusatzinformationen wird durch [1] gestützt.

## Prüfung und verbleibende Evaluation

Durchgeführte Prüfungen:

- TypeScript-Prüfung mit `tsc --noEmit`: erfolgreich.
- Gesamte Testsuite mit `node --experimental-strip-types --test tests/*.test.mjs`: **269 Tests erfolgreich**. Dazu gehören die vorhandenen Tests für Feldhilfen, Schrittfragen, Importe, Speichern und Abschlusslogik sowie neue Prüfungen zu Vergleichsfiltern, unbekannten Werten, Quellenzugriff und den Einstellungen.
- Produktions-Build mit `next build --webpack`: erfolgreich.
- Browserprüfung mit einer eigenen Datenbank und fiktiven Daten: Detailstufe und Fragevorschläge nach Neuladen; alle vier Phasen auswählbar; Fragezeichen öffnet den passenden Schrittchat und übergibt die Feldfrage; Vergleichsfilter und Sortierung mit Trefferzahl; Rücksetzen stellt alle Szenarien wieder her; Quellenhinweis lässt sich öffnen.
- Darstellung von Dashboard, Workflow und eigener Chatseite bei 390 Pixel Bildschirmbreite geprüft. Die Ansichten passen in die Bildschirmbreite. Breite Vergleichstabellen haben einen eigenen Scrollbereich.

Ein vorhandener Test für gleichnamige Bauteile erhielt passende zukünftige Instandhaltungseinträge: Der bestehende Filter „Only upcoming work“ blendete die alte, unverbundene Testdatenkonstellation bereits im Ausgangsbranch aus. Daten der vorhandenen Anwendung wurden für die Browserprüfung nicht übernommen oder verändert. Die Prüfung des Chat-Einstiegs ist keine Bewertung der fachlichen Richtigkeit einer KI-Antwort.

Für eine spätere Evaluation sind folgende Aufgaben sinnvoll: den nächsten Arbeitsschritt finden; eine fehlende Angabe erkennen; zwei Varianten anhand gleicher Kriterien vergleichen; eine Quelle öffnen; einen Filter zurücksetzen; eine Feldhilfe und eine vordefinierte Frage verwenden. Dazu können Zeit, Fehler, Rückfragen und wahrgenommene Informationsbelastung erhoben werden. Die Rückmeldungen von Lehrenden oder Fachleuten sind getrennt von Erfahrungen tatsächlicher VvE-Mitglieder zu berichten.

## Quellen im IEEE-Stil

[1] M. Arnold, M. Goldschmitt, and T. Rigotti, “Dealing with information overload: a comprehensive review,” *Frontiers in Psychology*, vol. 14, art. 1122200, 2023, doi: [10.3389/fpsyg.2023.1122200](https://doi.org/10.3389/fpsyg.2023.1122200). [Freier Volltext](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2023.1122200/full).

[2] A. M. Patel, W. Baxter, and T. Porat, “Toward Guidelines for Designing Holistic Integrated Information Visualizations for Time-Critical Contexts: Systematic Review,” *Journal of Medical Internet Research*, vol. 26, art. e58088, 2024, doi: [10.2196/58088](https://doi.org/10.2196/58088). [Freier Volltext einschließlich Tabelle 2 mit G01–G60](https://www.jmir.org/2024/1/e58088/).

[3] J. N. Goetz and M. B. Neider, “Keep it real, keep it simple: the effects of icon characteristics on visual search,” *Behaviour & Information Technology*, vol. 43, no. 15, pp. 3676–3695, 2024, doi: [10.1080/0144929X.2023.2286527](https://doi.org/10.1080/0144929X.2023.2286527). Online zuerst 2023. [Autorenwebsite mit frei zugänglichem PDF](https://www.markneider.com/publications).

[4] C. Ahlberg, C. Williamson, and B. Shneiderman, “Dynamic Queries for Information Exploration: An Implementation and Evaluation,” in *Proceedings of CHI ’92*, 1992, pp. 619–626, doi: [10.1145/142750.143054](https://doi.org/10.1145/142750.143054). [Freies Autoren-PDF](https://www.cs.umd.edu/users/ben/papers/Ahlberg1992Dynamic.pdf).

[5] G. Häubl and V. Trifts, “Consumer Decision Making in Online Shopping Environments: The Effects of Interactive Decision Aids,” *Marketing Science*, vol. 19, no. 1, pp. 4–21, 2000, doi: [10.1287/mksc.19.1.4.15178](https://doi.org/10.1287/mksc.19.1.4.15178). [Frei zugängliche PDF-Kopie](https://static.aminer.org/pdf/PDF/000/249/485/product_heterogeneity_moderating_effect_on_online_consumer_behavior.pdf).
