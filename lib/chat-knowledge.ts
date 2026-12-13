import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { energyLabelState } from "./energy-label.ts";
import { openAssessmentDatabase } from "./assessment-db.ts";
import { feasibilitySteps, phases } from "../app/prototype.ts";
import { fieldHelpGuides } from "./field-help.ts";
import { openFeasibilityDatabase } from "./feasibility-db.ts";
import { feasibilityContext } from "./feasibility-model.ts";
import { boundedPdfSourceText, legacyPdfPage, pdfDocumentSources, requestedPdfPages, type PdfDocumentText } from "./chat-pdf-context.ts";

export type KnowledgeSource = { id: string; title: string; text: string; kind: string };
export const appGuide = [
  { id: "app-demo-reset", title: "Start a blank demo", text: "At the bottom of Dashboard, Demo tools is collapsed by default. Expand it, choose Reset demo and review the confirmation. Delete demo data clears the saved building, scenarios, progress, MJOP answer, uploaded document contents/pages, images, AI memories and change proposals, plus chats and preferences in this browser, then reloads a blank dashboard. Cancel leaves the data in place. The saved demo workspace is shared across this instance, so the reset affects its other users too; chats in other browsers are separate. Only the explicit confirmation performs a reset; never claim it was done from a chat reply." },
  { id: "app-study-attachment-changes", title: "Use uploaded scenario plans and costs in feasibility", text: "The Ollama step chat can use PDF, Word (.docx), Excel (.xlsx) and clearly read PNG/JPEG/WebP images to prepare editable feasibility changes. Use these scenarios/import these options requests a review card for all requested scenarios in 2.1.2, including explicit source costs. In 2.1.4 it can fill existing scenario cost and annual kWh fields from the same sources. Stored extracts and older relevant project documents remain available even in a different step chat; short upload previews are not the complete source. Save selected changes applies the chosen proposals to the visible forms. Values need explicit user figures or matching source quotes; no guessed costs, arithmetic, gas-to-kWh conversions or copied money as energy savings. Each scenario has an Investment basis: Total investment, Additional investment or Not specified. Gross capital budgets stay total; planned maintenance is not automatically subtracted. Preserve source price year, VAT, scope and fictional/example qualifications in estimate notes. Automatic image readings need verification against the original. Unknown/unreadable values stay empty. Scenarios from documents remain preliminary and do not certify technical feasibility or complete workflow steps. This uses the configured local Ollama model and local vision model, without a ChatGPT/OpenAI connection." },
  { id: "app-maintenance-components", title: "Maintenance belongs to physical components", text: "In 1.3, a category such as Installations is not itself a component link. PDF/MJOP import creates source-backed component proposals for identifiable physical elements even when named only in maintenance tables, reuses their names and locations for inspections, servicing and replacement work, and links the work to them. This applies to every category, including lifts, ventilation, doors, roofs, paving and heating. Unknown area, condition and technical details stay unknown; ambiguous identities or locations are not guessed. Selecting a dependent maintenance/note/property proposal includes its required new component in the review; deselecting the component deselects those dependent proposals. Apply the review and save building data to update the inventory. Older imports can be reanalyzed to prepare these linked proposals. Existing components with compatible Other metadata are reused. The maintenance Applies to which component selector initially shows components in the current category and the existing link. Show all components reveals other categories. Whole building / not linked to a component means no specific link is stored; a category alone never proves that the work concerns the entire building." },
  { id: "app-maintenance-cost-reference", title: "Planned maintenance beside scenario investment", text: "In 2.1.4, expand a scenario to see Already planned maintenance above the investment inputs. This read-only reference uses the saved 1.3 maintenance explicitly linked to its components. It shows known recorded costs from the current Netherlands calendar year onwards, with planned years and work grouped by component. Unknown costs and undated work are identified separately; undated and past planned entries are excluded from future totals. Only upcoming work defaults on in Quick view and off in Detailed view. A labelled checkbox within relevant maintenance references replaces the global button above the cost comparison; it is available when there are both upcoming and earlier/undated entries to filter. If no upcoming work is recorded for the linked components, the reference simply says no upcoming maintenance work or costs were found for those components, without empty totals, counts or instructions. This is about recorded data, not a claim that no work will ever be needed. No linked components is a separate state asking the user to link components in 2.1.2. When on, only dated work from the current year onwards is shown; past and undated rows are hidden. Turning it off shows past and undated rows separately without changing future cost totals. The explanatory sentence about past work being performed or paid is removed from both views; do not add it unprompted. Repeat cycles are not projected. Whole-building/unassigned maintenance is shown separately and is never automatically attributed to a scenario. If no components are linked, the panel links to 2.1.2; links remain optional. Estimate additional investment only after checking which existing work the scenario actually replaces at comparable timing and scope. No maintenance amount is automatically copied or subtracted, and no new completion checks are added. Quick view hides sources; Detailed view provides folded sources and extra explanation." },
  { id: "app-pdf-pages", title: "PDF page questions and reading coverage", text: "New chat PDF attachments show the verified number of physical pages, including blank pages. The complete extracted text is retained and indexed, not only the upload preview. Up to 32,000 characters of short attached documents are supplied as complete stored text; larger files are searched across their full text for the latest question. Document references from older messages remain available in the same conversation after the recent-message window is shortened. Complete text-layer reading does not interpret images or drawings. Page-specific questions retrieve text for the requested physical page instead of substituting ranked passages from elsewhere. English page, German Seite and Dutch pagina requests are supported. The last retrieved excerpt is never evidence of a document's total page count. A blank or image-only page can exist without readable text; say that its text is unavailable instead of inventing contents or denying the page exists. Printed page labels can differ from physical PDF positions. Older uploads without verified page counts remain explicitly unknown; reattach the PDF to verify the total. If several documents were attached, use the most recent for this document unless the user names another. Reading an attachment changes no building data." },
  { id: "app-prompt-suggestions", title: "Step guidance and suggested prompts", text: "Mr VvE Step guidance appears on Project workflow, 1.3, the 2.1 overview and all five feasibility substeps, with a separate conversation for each page. Project workflow guidance follows the next unfinished process point; after completing the study it helps prepare D2 without claiming a vote occurred. Settings > Show AI prompt suggestions offers Yes and No. Yes shows two task-specific prompt buttons, including suggesting scenarios from saved 1.3 data, reviewing component links, drafting preliminary technical checks, comparing recorded estimates or drafting the reason for an already selected preferred scenario. Clicking a button opens the step conversation and sends the full suggested request with its current task context. No hides these buttons; automatic next-to-do guidance and manual chat remain available. Suggestions themselves do not run automatically or save fields. Draft field changes still require Save selected changes and cannot certify technical findings, mark a step complete or record a vote." },
  { id: "app-workflow", title: "Workflow sequence and votes", text: "Project workflow connects the steps inside each phase and the phases themselves with arrows. It shows 2.1 as one step; open 2.1 Study feasibility for its five vertically connected substeps. All completed workflow steps use the same green check icon. Only the next unfinished process entry is highlighted grey: 1.3 until completed, then 2.1 until all five substeps are complete, then D2. The 1.3 and 2.1 links have no permanent highlight. Specialist assessments are step 2.2, followed by Plan the finances 2.3 and Specify the plan 2.4. Confirm additional approvals is 3.4. Steps 2.2 and 3.4 retain If applicable; the old C1/C2 display IDs are no longer used. Owners' votes and formal approval votes have a ballot symbol and neutral labels; If applicable uses a neutral dashed label. These markers are separate from the four phase colours. D3 remains a budget decision with an approval vote if needed. A completed preparation step does not establish that an owners' vote has occurred." },
  { id: "app-ratings", title: "Condition, energy colours and review sorting", text: "A condition score and its description are one value, displayed together as Condition 4 (Moderate). Traffic-light colours are green for condition 1-2, amber for 3-4 and red for 5-6. Energy labels A with any supported plus suffix and B are green, C-D amber, E-G red. Unknown/unrecognised values are neutral grey; colour does not establish verification. In 2.1.1 Components, Sort components offers default saved order, oldest/newest maintenance year, worst/best condition and name A-Z/Z-A. Unknown dates and scores sort last. This changes presentation only. In 1.3 and 2.1.1, normal-weight condition text shares the category/location line; condition dropdown values also use normal weight. The sort dropdown sits beside Components and their maintenance. Collapsed component headings list the actual current/upcoming action names and years, not only a count. Expanded components show the full work list before open checks. Dates are recorded planned years; a past year alone does not establish that work was performed." },
  { id: "app-feasibility", title: "Editable feasibility study 2.1", text: "2.1.1 reviews the saved building, optional MJOP and energy information; add review notes and confirm the review. 2.1.2 requires at least one named scenario with measures and optional component links. Additional alternatives and a maintenance-only baseline are optional. 2.1.3 records technical status, findings and specialist checks for each scenario; do not claim a specialist assessment or vote has occurred. 2.1.4 compares additional investment ranges and annual energy savings or generation in kWh on a stated scope. Unknown figures remain empty with an explanation; all sources are optional. A selected full-calendar-year consumption record in kWh or MWh can supply the annual baseline; never infer a gas conversion. Savings percentages require a known positive baseline and are not applied to generation. 2.1.5 selects a viable option, records a reason and meeting questions, and downloads the actual decision brief. D2 is only a selection for further study, not approval of renovation work. Detailed view explains Purpose, Goal, What you need and How to finish for each stage. The substeps have no repeated five-task sidebar or bottom checklist. Save feasibility data before Complete 2.1.x; complete earlier steps first. Earlier edits reopen dependent completions while retaining data. A changed 1.3 revision requires another review. The dashboard uses saved completion, not old browser demo checkmarks. The chat reads current saved feasibility data and clearly labelled unsaved study context. Reviewed chat changes can also create scenarios based on saved 1.3 data, draft preliminary technical findings and specialist checks, and write the reason for the selected preferred scenario. Save selected changes applies these to the saved feasibility forms. The card labels generated content as an AI draft for verification; it cannot complete a step, certify technical feasibility or record a vote. Manual feasibility forms use Save feasibility data. Never claim that generating a chat reply alone saved a scenario or completed a step." },
  { id: "app-chat-values", title: "Chat edits and brief answers", text: "Usable floor area, Energy label and component condition scores use the same reviewed chat-change flow. A user can ask to give a named component a condition score such as 1; this prepares a preview instead of refusing access. If names repeat, resolve the location or ask which one. A clear user statement about the label currently being discussed, such as I have A+, can prepare a review card; a short confirmation can resolve a preceding statement. Only Save selected changes applies it to the building record. Reuse an existing label rather than adding a duplicate; multiple labels need a target. Unknown means not recorded here, not proof that no official label exists. Never claim there is no connection or describe previously saved changes as mere chat text. A prepared review is acknowledged briefly without repeating manual instructions. Quick view requests a precise, concise answer in complete understandable sentences. The server appends Answer precise only for generation, leaving visible history unchanged. There is no post-generation word or character shortening; preserve necessary steps and qualifications." },
  { id: "app-quick-view", title: "Quick view, import cancellation and field help", text: "Quick view shows essential inputs. Secondary component/maintenance/energy fields, sources, component areas, evidence status and repeat cycles are available under closed More details disclosures in both views; stored values remain intact. Building floor area is directly available with the building identity fields, and Building sources has its own optional group without a More building details wrapper. Detailed view adds explanations without expanding or removing the disclosures. Quick import review hides skipped proposals, document checks and the global conflict banner, as well as comparison/source prose. Detailed view provides those notices. Conflicting alternatives still start unchecked and choosing one deselects its alternatives. Cancel import is visible in the preview header and footer and closes only the preview without applying its selected values. The previous draft and saved data stay unchanged. A field question mark expands Mr VvE and scrolls the page to the shared panel even while its message input is disabled during generation. Save building data and Complete/Reopen 1.3 actions appear once above the chat. Previous/Next step navigation is below the 1.3 page heading and above the save toolbar. The PDF import starts collapsed with a left-hand disclosure arrow, upload icon and title visible; the arrow points right when closed and down when open. Expand it to choose a PDF. Its explanation is shown only in Detailed view. Step guidance stacks Attach files and Send beside the message input, with web search below; the line-break hint is omitted." },
  ...fieldHelpGuides,
  { id: "app-groups", title: "Field help and building categories", text: "In 1.3, the question marks beside Energy label, NEN 2767 Condition score, Unit, Category and Applies to which component explain what a value means and where to find it. The compact Mr VvE step panel has its own conversation per step, separate from the general VvE chat. Short follow-ups refer to the current guidance task. The arrow to the left of Mr VvE expands or collapses the conversation; the composer and step guidance remain visible. There is no Open full chat link in the step panel; the general VvE chat has its own history. Required completion checks override generated prose. In 2.1, guidance explains the next missing input, then saving, prerequisite steps and the explicit Complete 2.1.x action. Only a completed step has no open tasks. The save toolbar is above this panel; Complete 1.3 is its rightmost action. Step navigation below the page heading has disabled Previous 1.2 and Next 2.1 Study feasibility. Components and Maintenance use sidebar categories All, Roof, Exterior, Interior, Installations, Structure & foundations, Grounds and Other. These are simplified navigation groups inspired by NL-SfB, not official codes. Components have one visible Category selection covering every sidebar group. Imported technical types remain metadata rather than a second selector. Automatic categorization uses imported metadata, location and name. Changing Category removes incompatible technical metadata. Linked maintenance follows that category without another category selector. Grounds includes gardens, paving, fences, courtyards and outdoor areas. Other includes general work or unclear parts. Applies to which component lists the components entered for this building, including location. Maintenance linked to a component inherits its category; unlinked work can have its own selected category. New entries keep the open category and open for editing immediately; no switch to All is needed. All lists continue without pagination. Quick PDF review shows current and proposed values without If selected, Compare fields or source references. Detailed view retains those folded details. Alternatives for the same building field or extra-property name appear side by side; selecting a conflicting building value deselects its alternatives. Reference: https://ketenstandaard.nl/nl-sfb-facts/documentatie-over-nl-sfb/ ." },
  { id: "app-overview", title: "VvE workspace guide", text: "Mr VvE is the renovation assistant inside the VvE workspace. Every case is in the Netherlands, regardless of the user’s language. Use Dutch rules, Dutch energy labels and Dutch funding schemes. Dashboard shows the saved building and next step. Project workflow shows Onboarding, In-depth, Transaction, Implementation and use. In 1.3 Assess the building, users edit building details, components, maintenance, energy, notes and extra properties. Import building information from PDF > Analyze PDF reads a PDF and proposes values. Review proposals, apply the selected values and select Save building data. The chat's Attach files accepts PDF, DOCX, XLSX and PNG/JPEG/WebP screenshots, including pasted images. New uploads appear as file cards; screenshot images can be enlarged directly in chat. The building record starts empty. 1.3 has Complete 1.3, enabled after saved building identity, condition/components, energy-use essentials are recorded. Optional floor area and later checks can remain unknown. Completion is shown in the workflow; later edits require completing 1.3 again. A Mr VvE panel at the top of each active step generates a next to-do only for that step using current saved data, unsaved edits and progress; its text field opens a contextual conversation. Uploading alone changes no building values. On an explicit request to enter or correct building data, the chat prepares a review card with current and proposed values. The user selects changes and presses Save selected changes; those changes update the same building record shown in 1.3 and used in 2.1.1. Unsaved form edits must be saved or discarded first. Screenshot readings need checking against the original. Step 2.1.1 presents a saved building summary. Each component shows its own open checks and linked maintenance, with an Only upcoming work toggle beside the heading and sort selector. It defaults on in Quick view and off in Detailed view and can be changed manually. When on, only components with work planned from the current year onwards appear; past and undated work is hidden. Turning it off shows all components with folded past and undated work in either view. The past-year explanation is not displayed in either view. Sources are hidden in Quick view and folded in Detailed view. Edit building data in 1.3 and the review confirmation appear at the end. Quick view is concise; Detailed view adds explanation. The five feasibility pages use the actual saved study; new projects have no example scenarios or figures. The assistant can explain, guide and prepare reviewed building changes in chat. It cannot approve renovation work; deleting entries is done in 1.3." },
  { id: "app-fields", title: "Building field glossary", text: "Gebäude building: constructionYear = Baujahr/bouwjaar; homes = Wohnungen/appartementen; floorAreaM2 = floor area in square metres. Components Bauteile/onderdelen: roof Dach/dak, wall Fassade/muur, glazing Verglasung/beglazing, heating Heizung/verwarming, ventilation Lüftung/ventilatie. areaM2 is area; condition is a NEN 2767 inspection score from 1 to 6: 1 Excellent, 2 Good, 3 Fair, 4 Moderate, 5 Poor, 6 Very poor. It measures the technical state of a component and can inform MJOP planning. It is not a generic 1-10 rating; do not convert other scales automatically. Keep other ratings in Notes or extra properties and leave this score unknown. status Documented / Estimated / To check describes evidence, not completion. insulation records known insulation. maintenance year = planned year, cycleYears = recurrence interval, cost = recorded amount with source; unknown is null, not zero. Energy amount, unit, period and scope must be read together. In 1.3, a one-time question asks whether the user has a Multi-year maintenance plan (MJOP). Yes offers an optional PDF upload; No or Not now is remembered, with no further reminders or tasks about obtaining or documenting an MJOP. There is no separate maintenance-plan form. Maintenance contains the actual planned work. Building and Energy both include the same optional Energy label field, sharing one stored value, using the recorded Dutch label, never an inferred rating from construction year or consumption. Different apartments may have different labels; do not present one apartment label as verified for every home. The dashboard shows only the next unfinished step: 1.3 until saved and marked complete, then the first unfinished 2.1 substep. The Energy tab contains Consumption, Period start, Period end, Consumption scope and optional Source reference, plus optional energy advice. All source fields are optional, including condition and components; missing sources never block completion or become required to-dos. Attachment cards report the actual extracted text character count separately from file bytes. The 100,000-character limit concerns a typed user message, not every PDF; embedded image bytes are not counted as PDF text. Use supplied characters metadata for a document count rather than estimating from file size or an excerpt. The current-step next-to-do is always generated automatically regardless of the AI suggestions preference; it concerns only that step. Completed steps display No to-dos open for this step. Do not assign tasks from other steps. Notes contain findings and open questions; imported identity/year/address evidence is kept under Building sources rather than repeated in Notes. Detailed view adds explanation but never automatically opens all entries or sources. MJOP = Meerjarenonderhoudsplan. Always call it Multi-year maintenance plan (MJOP); a DMJOP is its sustainable version. DMJOP adds sustainability planning. VvE = Vereniging van Eigenaars, homeowners association. ALV = owners meeting. The deed of division determines shared responsibilities. Check current official sources and the building's documents for project-specific legal or funding decisions." },
  ...phases.flatMap(phase => phase.steps.map(step => ({ id: "app-" + step.id, title: step.id + " " + step.title, text: phase.title + ". " + step.description }))),
  ...feasibilitySteps.map(step => ({ id: "app-" + step.id, title: step.id + " " + step.title, text: step.description })),
];

export function textChunks(text: string, size = 1600) {
  const chunks: string[] = [];
  for (let start = 0; start < text.length; start += size - 200) chunks.push(text.slice(start, start + size));
  return chunks;
}

export function openKnowledge(path = process.env.VVE_DATABASE_PATH ?? join(process.cwd(), "data", "vve.sqlite")) {
  if (path !== ":memory:") mkdirSync(dirname(resolve(path)), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS chat_knowledge (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, text TEXT NOT NULL, kind TEXT NOT NULL, updated TEXT NOT NULL
    ) STRICT;
    CREATE VIRTUAL TABLE IF NOT EXISTS chat_chunks USING fts5(id UNINDEXED, title, text, kind UNINDEXED, tokenize='unicode61 remove_diacritics 2');
    CREATE TABLE IF NOT EXISTS chat_pdf_documents (document_id TEXT PRIMARY KEY, page_count INTEGER NOT NULL CHECK(page_count BETWEEN 1 AND 300)) STRICT;
    CREATE TABLE IF NOT EXISTS chat_pdf_pages (document_id TEXT NOT NULL, page INTEGER NOT NULL, text TEXT NOT NULL, PRIMARY KEY(document_id,page)) STRICT;`);

  function put(id: string, title: string, text: string, kind: string, pdf?: PdfDocumentText) {
    if (pdf && (kind !== "document" || !Number.isInteger(pdf.pageCount) || pdf.pageCount < 1 || pdf.pageCount > 300 || pdf.pages.length !== pdf.pageCount || pdf.pages.some((page, index) => page.page !== index + 1 || typeof page.text !== "string"))) throw new Error("Invalid PDF page coverage.");
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("DELETE FROM chat_chunks WHERE id = ?").run(id);
      db.prepare("DELETE FROM chat_pdf_pages WHERE document_id = ?").run(id);
      db.prepare("DELETE FROM chat_pdf_documents WHERE document_id = ?").run(id);
      db.prepare("INSERT INTO chat_knowledge VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,text=excluded.text,kind=excluded.kind,updated=excluded.updated")
        .run(id, title, text, kind, new Date().toISOString());
      const insert = db.prepare("INSERT INTO chat_chunks(id,title,text,kind) VALUES (?,?,?,?)");
      if (kind !== "change") for (const chunk of textChunks(text)) insert.run(id, title, chunk, kind);
      if (pdf) {
        db.prepare("INSERT INTO chat_pdf_documents VALUES (?,?)").run(id, pdf.pageCount);
        const insertPage = db.prepare("INSERT INTO chat_pdf_pages VALUES (?,?,?)");
        for (const page of pdf.pages) insertPage.run(id, page.page, page.text);
      }
      db.exec("COMMIT");
    } catch (error) { db.exec("ROLLBACK"); throw error; }
    return id;
  }
  function remove(id: string) {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("DELETE FROM chat_chunks WHERE id = ?").run(id);
      db.prepare("DELETE FROM chat_knowledge WHERE id = ?").run(id);
      db.prepare("DELETE FROM chat_pdf_pages WHERE document_id = ?").run(id);
      db.prepare("DELETE FROM chat_pdf_documents WHERE document_id = ?").run(id);
      db.exec("COMMIT");
    } catch (error) { db.exec("ROLLBACK"); throw error; }
  }
  function search(query: string, limit = 12, documentIds?: string[]) {
    if (documentIds && !documentIds.length) return [];
    const expanded = query + " " + (/dach|dak/i.test(query) ? " roof " : "") + (/heiz|verwarm/i.test(query) ? " heating heat " : "")
      + (/fenster|raam/i.test(query) ? " glazing " : "") + (/kosten|kosten|finanz/i.test(query) ? " cost maintenance " : "");
    const words = [...new Set(expanded.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [])].slice(0, 40);
    if (!words.length) return [];
    const match = words.map(word => '"' + word.replaceAll('"', '""') + '"').join(" OR ");
    const scope = documentIds ? " AND kind='document' AND id IN (" + documentIds.map(() => "?").join(",") + ")" : "";
    return db.prepare("SELECT id,title,text,kind FROM chat_chunks WHERE chat_chunks MATCH ?" + scope + " ORDER BY bm25(chat_chunks,0,3,1,0) LIMIT ?")
      .all(match, ...(documentIds ?? []), limit) as KnowledgeSource[];
  }
  const list = () => db.prepare("SELECT id,title,kind,updated,length(text) AS characters FROM chat_knowledge WHERE kind IN ('memory','document') ORDER BY updated DESC").all();
  const get = (id: string) => db.prepare("SELECT id,title,text,kind FROM chat_knowledge WHERE id = ?").get(id) as KnowledgeSource | undefined;
  const pdfPageCount = (id: string) => (db.prepare("SELECT page_count FROM chat_pdf_documents WHERE document_id=?").get(id) as { page_count: number } | undefined)?.page_count ?? null;
  const pdfPage = (id: string, page: number) => (db.prepare("SELECT text FROM chat_pdf_pages WHERE document_id=? AND page=?").get(id, page) as { text: string } | undefined)?.text;
  return { put, remove, search, list, get, pdfPageCount, pdfPage, close: () => db.close() };
}

export function storeDocument(name: string, text: string, pdf?: PdfDocumentText) {
  const knowledge = openKnowledge();
  try { return knowledge.put("doc-" + createHash("sha256").update(name + "\0" + text + (pdf ? "\0pdf:" + JSON.stringify(pdf) : "")).digest("hex"), name, text, "document", pdf); }
  finally { knowledge.close(); }
}

export function workspaceKnowledge(query: string, detail: "compact" | "detailed", documentIds: string[] = [], documentQuery = query) {
  const database = openAssessmentDatabase();
  let record, mjopAvailability;
  try { record = database.read(); mjopAvailability = database.mjopAvailability(); } finally { database.close(); }
  const feasibilityDb = openFeasibilityDatabase();
  let feasibility;
  try { feasibility = feasibilityDb.read(); } finally { feasibilityDb.close(); }
  const knowledge = openKnowledge();
  try {
    // Rebuild live records so saved edits and deletions are reflected immediately.
    for (const item of appGuide) if (knowledge.get(item.id)?.text !== item.text) knowledge.put(item.id, item.title, item.text, "application");
    const live: KnowledgeSource[] = [
      { id: "building", title: "Saved building record · revision " + record.building.revision, text: JSON.stringify({ ...record.building, recordedEnergyLabel: energyLabelState(record).display || null, mjopAvailability }), kind: "building" },
      { id: "feasibility", title: "Saved feasibility study · revision " + feasibility.revision, text: JSON.stringify({ ...feasibilityContext(feasibility.data), completed: feasibility.completed }), kind: "feasibility" },
      ...(["components", "maintenance", "energy", "notes", "properties"] as const).flatMap(section =>
        record[section].map(row => ({ id: section + "-" + row.id, title: section + " · " + ("name" in row ? row.name : row.id), text: JSON.stringify(row), kind: "building" }))),
    ];
    // Include the actual selectable components even for short follow-ups that
    // share no search terms with their names. Never infer absence from ranking.
    const inventory = { total: record.components.length, complete: true, components: record.components.map(row => ({ id: row.id, name: row.name, location: row.location, kind: row.kind, group: row.group })) };
    while (JSON.stringify(inventory).length > 9000 && inventory.components.length) { inventory.components.pop(); inventory.complete = false; }
    const inventorySource = { id: "component-inventory", title: "Available building components", kind: "building", text: JSON.stringify(inventory) };
    const temporary = new DatabaseSync(":memory:");
    try {
      temporary.exec("CREATE VIRTUAL TABLE live USING fts5(id UNINDEXED,title,text,kind UNINDEXED)");
      const insert = temporary.prepare("INSERT INTO live VALUES (?,?,?,?)");
      for (const item of live) insert.run(item.id, item.title, item.text, item.kind);
      const terms = [...new Set((query + " " + (/dach|dak/i.test(query) ? "roof" : "")).match(/[\p{L}\p{N}]{2,}/gu) ?? [])].slice(0, 40).map(t => '"' + t + '"').join(" OR ");
      const ranked = terms ? temporary.prepare("SELECT id,title,text,kind FROM live WHERE live MATCH ? ORDER BY rank LIMIT 10").all(terms) as KnowledgeSource[] : [];
      const selected = [live[0], live[1], ...ranked.filter(item => item.id !== "building" && item.id !== "feasibility")];
      const scoped = knowledge.search(documentQuery, detail === "detailed" ? 16 : 12, [...new Set(documentIds)].slice(-100));
      const retrieved = [...scoped, ...knowledge.search(query, detail === "detailed" ? 18 : 10).filter(item => (!documentIds.length || item.kind !== "document" || documentIds.includes(item.id)) && !scoped.some(row => row.id === item.id && row.text === item.text))];
      const byRecency = [...new Set([...documentIds].reverse())];
      const named = byRecency.filter(id => { const name = knowledge.get(id)?.title; return name && documentQuery.toLowerCase().includes(name.toLowerCase()); });
      const recentDocumentIds = [...named, ...byRecency.filter(id => !named.includes(id))].slice(0, 3);
      const pdfSources: KnowledgeSource[] = [];
      const fullDocuments: KnowledgeSource[] = [];
      let documentCharacters = 0;
      const requestedPages = requestedPdfPages(documentQuery);
      for (const id of recentDocumentIds) {
        const doc = knowledge.get(id);
        if (doc?.kind === "document" && !requestedPages.length && doc.text.length + 100 <= 32000 - documentCharacters) {
          fullDocuments.push({ ...doc, id: doc.id + "-full-text", title: doc.title + " - complete stored text", text: "[Complete stored extracted text; images and drawings are not interpreted.]\n" + doc.text });
          documentCharacters += fullDocuments.at(-1)!.text.length;
        }
        if (doc?.kind === "document" && /\.pdf$/i.test(doc.title)) {
          const count = knowledge.pdfPageCount(id);
          pdfSources.push(...pdfDocumentSources(doc, count, requestedPages, page => count === null ? legacyPdfPage(doc.text, page) : knowledge.pdfPage(id, page), byRecency.indexOf(id)));
          if (fullDocuments.some(item => item.id === doc.id + "-full-text")) {
            const info = pdfSources.find(item => item.id === doc.id + "-pdf-info")!;
            info.text = JSON.stringify({ ...JSON.parse(info.text), coverage: "Complete stored extracted text supplied separately. Images and drawings are not interpreted.", fullExtractedTextIncluded: true });
          }
        }
        if (doc && !retrieved.some(item => item.id === id)) {
          const parts = textChunks(doc.text);
          const positions = [...new Set([0, Math.floor(parts.length / 2), parts.length - 1])];
          for (const position of positions) if (parts[position]) retrieved.push({ ...doc, text: parts[position] });
        }
      }
      const priority = (id: string) => recentDocumentIds.includes(id) ? recentDocumentIds.indexOf(id) : recentDocumentIds.length;
      const attached = retrieved.filter(item => documentIds.includes(item.id)).sort((a, b) => priority(a.id) - priority(b.id));
      const other = retrieved.filter(item => !documentIds.includes(item.id));
      const orderedPdf = [...pdfSources.filter(item => item.id.endsWith("-pdf-info")), ...pdfSources.filter(item => !item.id.endsWith("-pdf-info"))];
      const pdfSourceIds = new Set(pdfSources.map(item => item.id));
      const fullSourceIds = new Set(fullDocuments.map(item => item.id));
      const sources = [selected[0], inventorySource, ...orderedPdf, ...fullDocuments, selected[1], ...attached, ...selected.slice(2), ...other];
      const budget = (detail === "detailed" ? 11000 : 8000) + inventorySource.text.length + documentCharacters;
      let used = 0;
      const bounded: KnowledgeSource[] = [];
      for (const source of sources) {
        const available = Math.min(fullSourceIds.has(source.id) ? source.text.length : source.id === "component-inventory" ? 9000 : 3500, budget - used);
        const text = pdfSourceIds.has(source.id) ? boundedPdfSourceText(source.text, available) : source.text.slice(0, available);
        if (text === null) continue;
        if (!text) break;
        bounded.push({ ...source, text }); used += text.length;
      }
      return bounded;
    } finally { temporary.close(); }
  } finally { knowledge.close(); }
}

export function newMemoryId() { return "memory-" + randomUUID(); }
