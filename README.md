# DPART-VvE-Retrofit-Prototyp

This prototype was developed as part of the DPART research project. It explores how a digital workspace could help the board of a Dutch homeowners’ association (VvE) manage information and prepare a renovation decision.

The project workflow follows the four phases described in the T3 VvE renovation process. The workspace uses the actual saved building record and an editable feasibility study. No example scenarios, costs or energy estimates are inserted into a new project.

## What you can try

Open **Project workflow → 1.3 Assess the building** to enter building details, components and installations, planned maintenance, energy consumption, notes and extra properties. Add a source reference to each item where available. Unknown numerical values stay empty rather than becoming zero. Multiple roofs or installations are separate component records. Components have one visible Category selection; technical types from older imports remain metadata, with incompatible types reset when the category is changed. Linked maintenance inherits its component category. The condition field shows the 1–6 score and short rating; the technical standard remains available through the question mark.

Use **Save building data**, then open **2.1.1** to review exactly the saved record, its source references and missing information. Drafts remain available while navigating within the workspace; save before reloading or closing the page. A failed save keeps the draft, and concurrent edits in another tab cause a conflict rather than silently overwriting data. New or cleared databases start with blank building fields and empty lists. Opening the app removes only an exact, untouched legacy Den Hof seed (revision 0); saved user data and directly modified records are preserved. No example building values are added automatically.

Open **Project workflow → 2.1 Study feasibility** to access the five substeps:

1. **2.1.1 Review the building and energy advice** – review the saved 1.3 assessment, existing MJOP or DMJOP, available energy advice and open checks. A DMJOP is not a prerequisite.
2. **2.1.2 Define renovation scenarios** – define named alternatives, their measures and links to the recorded building components.
3. **2.1.3 Check technical feasibility** – record open technical questions and identify specialist assessments to take forward under 2.2 after D2.
4. **2.1.4 Compare estimated costs and energy benefits** – enter indicative investment ranges and annual energy savings or generation on a stated scope. Unknown estimates can remain empty with an explanation.
5. **2.1.5 Prepare the scenario decision** – select a preferred scenario, explain the choice and download the actual decision brief for D2. This does not record a vote or approve work.

The dashboard shows the saved building name, homes and component count, progress and the next step. The VvE chat connects to a local Ollama model and reads the saved building and feasibility data. Each of the five feasibility steps can be saved, completed and reopened; changing an earlier section reopens dependent later steps while preserving their inputs.

## Editable feasibility study (2.1)

The study stores review notes, up to 20 scenarios with component links, technical findings and specialist questions, estimate ranges, a common energy scope/baseline and the proposed decision. Each step offers Save feasibility data and Complete/Reopen. A technical rejection excludes an option from the recommended choice; unknown estimates require an explanation rather than invented figures. Energy generation is labelled separately from savings, and percentages are shown only for savings against a known positive annual baseline. A whole-calendar-year kWh/MWh record in 1.3 can be explicitly selected as the baseline; gas volume is not automatically converted.

Data and step completion use dedicated typed SQLite tables. Writes reject stale study/building revisions, invalid ranges, missing component links and injected completion fields. Browser-only demo progress is no longer authoritative. Drafts remain available between views; a failed save retains them. The chat reads a bounded snapshot of the saved study, and step guidance uses current feasibility checks instead of fictional scenarios. The decision brief is an editable draft for further study, downloadable as Markdown.

Detailed view explains the purpose, goal, required information and completion action for each of the five stages. Substeps have no repeated five-task sidebar or bottom checklist. Guidance identifies one next action, including saving, any earlier completion dependency and the explicit Complete 2.1.x action.

The 2.1 overview presents its five status cards in a vertical sequence connected by arrows, with a completion bar, recorded outputs and a direct link to the next unfinished step. Detailed view adds folded purpose/requirements explanations. The 2.1.1 summary uses a sidebar for Building, Components, Energy and Notes/values. Component categories match 1.3; each component starts collapsed and keeps its maintenance and open checks together. Whole-building work has a separate navigation entry. Past planned years, current/upcoming work and undated work remain distinct; a past year does not prove completion. Quick view hides sources; Detailed view provides folded sources. The edit link back to 1.3 and review confirmation remain at the end.

Condition ratings use one combined label, for example **Condition 4 (Moderate)**. Traffic-light colours are green for scores 1–2, amber for 3–4 and red for 5–6; energy labels A (including supported plus classes) and B are green, C–D amber and E–G red. Unknown values stay grey. The same presentation appears in structured lists, fields, dashboard labels, PDF comparisons and reviewed chat changes; source quotations remain unchanged. In 1.3 and 2.1.1, the condition uses normal-weight inline text beside the category and location; condition dropdown values also use normal weight. Collapsed component headings list every current/upcoming action with its recorded year; expanded reviews show the full work details before open checks. The sort dropdown shares the section-title row, wrapping only when space is narrow. In 2.1.1, **Sort components** offers default saved order, maintenance year in either direction, best/worst condition and name A–Z/Z–A. Undated work and unknown scores sort last. Sorting changes only the displayed order and uses recorded planned years, without assuming that past work was completed.

## Mr VvE, the workspace assistant

Open **VvE chat** for the full conversation history. In 1.3 and the five 2.1 substeps, Mr VvE combines current-step guidance and a compact composer. Each step has its own browser-stored conversation, separate from the general VvE chat and other steps. Every step-chat request includes the current task; short follow-ups refer to it rather than an old general-chat topic. Step chat neither retrieves nor creates general-chat memories. Use the left arrow to expand or collapse the conversation; the composer and guidance stay visible. Attach files and Send are stacked beside the input. The web-search switch remains below Send. A clear energy-label statement in that conversation (for example, I have A+) or confirmation can prepare an evidence-backed change card. It reuses an existing label property and never saves until Save selected changes is selected. Multiple labels require a specific target. Prepared edits get a brief fixed acknowledgement instead of another generated how-to; an unknown label means not recorded here, not that no official label exists.

Mr VvE uses retrieval-augmented generation through SQLite FTS5. Each generation includes the full application guide and workflow, plus relevant building records and document passages. The guide explains the difference between chatting about an attachment and importing suggested building values in 1.3. Building records are read fresh, so saved edits and deleted components take effect in subsequent answers. Search uses words and BM25 ranking, with a small set of German/Dutch field aliases.

After a completed response in the general VvE chat, a bounded local classification selects durable user-reported project details and preferences. A memory is stored only when it has a verbatim supporting quote in the user's message. Repeated quotes are deduplicated. Questions, temporary requests and assistant claims are excluded by the classification instructions. Invalid or timed-out classifications are skipped so the answer can complete. **Saved details** provides a folded list with a **Forget** action. Memories remain user-supplied evidence and current saved building details take precedence.

Use **Attach files**, drag a file into the chat, or paste a screenshot with Ctrl+V. Attach up to three PDF, Word (.docx), Excel (.xlsx), PNG, JPEG or WebP files per message, each up to **25 MB**. The server indexes up to **1,000,000 extracted characters per document**; chat PDFs may contain up to **300 pages**. A partial extraction is explicitly marked. Word includes main-body paragraphs and table text. Excel includes worksheet names, cell addresses and saved cell values, including cached formula results. PDF extraction needs a selectable text layer. Document bytes are processed in memory; extracted text is stored in the workspace knowledge index. New screenshot uploads also retain their original image bytes for previews. Building PDF import in 1.3 retains its separate import limits.

### Screenshots

Screenshot reading uses a separate downloaded vision model through Ollama's local image API. Install it once with `ollama pull qwen3-vl:8b`. The default is `qwen3-vl:8b`; set `OLLAMA_VISION_MODEL` in `.env.local` to use another installed vision model, then restart the app. The text-chat model remains unchanged. The server checks that the image model is local and reports vision support before sending image bytes. It creates a description and transcription for the chat and releases the vision model after reading. Image readings can be wrong: check proposed numbers against the original screenshot. New screenshot uploads appear as image cards before and after sending. Click a preview to enlarge it. Original image bytes are retained in a separate local image table, so previews survive reloading without filling browser storage with base64 data. Earlier uploads that retained only extracted text still show a file card; upload them again for an image preview. The text-chat model continues to use the description and transcription. PNG images are limited to 40 million pixels. SVG, GIF and HEIC are not supported.

### Edit building data in chat

For example, write **“Set the construction year to 1992 and the number of homes to 30”**, or attach a report and ask **“Enter the building details from this document in 1.3.”** An explicit editing request creates **Review building changes** in the assistant's reply. It shows current and proposed values, source quotes and individual checkboxes. **Save selected changes** writes those selected values to the same building record used by 1.3 and 2.1.1. The workspace refreshes immediately. Merely discussing a document or preparing a preview saves no building values.

Chat can update existing building fields and entries, or add components, maintenance, energy, notes and extra properties. The planner uses the latest request, recent conversation, current saved entries and excerpts from recent attachments. It does not analyse every passage of a long document; use the PDF importer in 1.3 for a more extensive document review. Deleting entries remains in 1.3. Unsaved form edits must be saved or discarded before applying chat changes. Previews expire after 24 hours and cannot overwrite a record changed since the preview was created. Saved previews cannot be applied twice.

The server validates an allowlist of fields, exact source quotes, all selected values and references, and the saved record revision. The model never generates executable SQL. Pending changes are stored separately from building values and excluded from retrieval. Preview IDs survive browser-history reloads; the server keeps the proposed operations so the client submits only the ID and selected indexes. As elsewhere in this prototype, this assumes a private local deployment rather than shared multi-user hosting.

### Draft and edit feasibility data in chat

In 2.1.2, ask **"Create renovation scenarios based on the saved information in 1.3."** In 2.1.3, ask **"Draft the technical findings and specialist checks for these scenarios."** In 2.1.5, first select and save a preferred scenario, then ask **"Write a reason for my preferred scenario and put it in the field."** The chat prepares **Review feasibility changes** with current/proposed values and individual selections. **Save selected changes** updates the actual feasibility fields immediately. Generated content is labelled as an AI draft, distinct from recorded evidence. Merely generating a reply or preview never writes study data.

The planner reads the saved building inventory, maintenance, energy information and existing scenarios. It preserves unrelated scenarios, uses only existing component IDs, leaves unsupported costs/savings unknown and treats technical screening as preliminary. A named, explicit user-supplied technical conclusion can be recorded; AI suggestions cannot certify feasibility. Reviews and step completion still require the user's actions. Save or discard unsaved building/study form edits before applying a card. Both building and study revisions are checked, stale/replayed cards are rejected, and an earlier edit reopens dependent completions while retaining later data. Feasibility preview IDs survive chat reloads and use the same local reviewed-save endpoint as building changes. Named component score requests (including a clear score of 1–6) also prepare a building-change card; repeated component names require a location.

PDF readers pass a real copy of the input bytes to the worker, preserving the original file buffer and byte count. Document cards show extracted text characters separately from file size; embedded image bytes do not count as text. Chat request preparation accepts legacy zero-size PDF metadata as unknown and sends only bounded attachment excerpts and supported fields, without deleting the stored conversation. Validation messages distinguish attachment details, step context and a genuinely overlong prompt. The step conversation is rendered directly inside its guidance panel, avoiding portal/ref state feedback and duplicate sibling keys.

Messages accept up to **100,000 characters**. The complete message remains in browser history. Above 40,000 characters, relevance-ranked passages and the ending are supplied for a generation, with a visible notice. Documents are searched by passage, so the model does not receive a whole million-character document at once. Follow-up questions can retrieve other passages. The recent conversation is limited to 24 messages and 50,000 prepared context characters. The local model uses a 32,768-token window and up to 1,024/2,048 output tokens for Quick/Detailed view. These are generation ceilings, not target response lengths. Actual usable context depends on tokenization.

### Optional web research

Set OLLAMA_API_KEY in the server's .env.local and restart the app. Obtain the key through your [Ollama account](https://ollama.com/settings/keys). Enable **Search the web** and ask a question normally. The local model prepares a public query using the question and recent conversation, with instructions to generalise private details. The search is scoped to the Netherlands and excludes .de domains. The generated query goes to [Ollama's web search API](https://docs.ollama.com/capabilities/web-search); retrieved snippets and source links are supplied to the answer model. Errors such as an unavailable service or exhausted search quota are shown in the chat.

The answer model defaults to OLLAMA_CHAT_MODEL, then OLLAMA_MJOP_MODEL, then qwen3:14b. The app checks that it is a downloaded local model. Web search receives the generated query. Chat history remains in this browser; extracted document text and remembered notes live in the workspace SQLite database. This prototype assumes the same private/local deployment as the building workspace.

## Current-step assistance and completion

Current-step guidance updates automatically from saved values and unsaved draft checks. Required completion facts take precedence over generated prose: when all required fields are present there are no open data-entry tasks; an unsaved complete draft only asks to save. A completed step shows No to-dos open for this step. Missing sources, an MJOP, optional ratings and energy advice are never completion blockers. The toolbar above Mr VvE saves the building or completes 1.3. Step navigation sits below the 1.3 heading and above the save toolbar, linking to 2.1 with 1.2 disabled because it is not implemented.

**Complete 1.3** becomes available once the essential checks are saved: building name/location; year/homes; a dated condition summary; at least one component; and energy use with amount, period and scope. Sources and an MJOP are optional. The folded checklist shows what remains. Floor area and optional advice may remain unknown. Completion is stored in the workspace and shown in Project workflow; later building edits reopen the check. **Reopen 1.3** also allows manual reopening.

The chat uses smaller text and compact file cards showing file type and size. The example-record badge and successful local-import connection badges have been removed from 1.3; connection errors still provide a retry.

## Interface and level of detail

The four workflow phases have distinct colours, phase labels and icons, repeated on the available task pages (1.3 and 2.1). Colour is an additional cue; phase numbers and text remain visible. Arrows connect the steps inside each phase and the phases themselves; the phase columns stack in sequence on smaller screens. Project workflow shows 2.1 as one entry; its five substeps are available in the separate 2.1 overview. Completed steps share one green SVG check icon. Only the next unfinished workflow entry has a grey background; the 1.3 and 2.1 links have no permanent highlight. Specialist assessments are numbered 2.2 (If applicable), followed by Plan the finances 2.3 and Specify the plan 2.4. Additional approvals are 3.4 (If applicable). Votes have a ballot icon and visible owners' vote or formal approval vote labels, with D3 retaining its conditional approval wording. Vote markers use neutral grey and If applicable uses a neutral dashed outline, independent of phase colours. The assessment uses a shared full-width layout for the PDF import, save toolbar and editor, with a section menu on desktop and wrapping section buttons on smaller screens.

**Settings → Level of detail** controls answer length and optional review detail. The server appends an Answer precise instruction only to the generation request, without modifying visible messages or saved history. Quick view asks for concise, complete and understandable answers; Detailed view adds relevant explanation. Neither view cuts generated answers by word count or removes later instructions. Quick view shows core building, component, maintenance and consumption inputs. The building floor area is directly available with the identity fields; Building sources has its own optional group, without a More building details wrapper. Secondary record fields such as source references, component areas, evidence status and recurrence cycles remain available under closed More details sections in both views. Existing values are retained when switching views. Detailed view adds descriptions without expanding or removing those disclosures. Lists continue without pagination.

All six PDF categories show current and proposed values. Quick view omits If selected, Compare fields, source-reference controls, skipped-proposal notices, document checks and the global conflict banner. Those notices remain available in Detailed view; conflicting alternatives still start unchecked and the one-value-per-field rule applies in both views. Detailed view keeps comparisons and evidence available in collapsed sections. Conflicting values for one building field and same-named extra properties appear next to one another; the one-value-per-building-field selection rule remains enforced. Every proposal stays individually selectable.

The Ollama installation walkthrough is removed from the application; setup instructions remain in this README. The UI shows availability and a retry control.

The information hierarchy draws on Arnold et al. (2023), section 4.1.3, p. 8 ([DOI: 10.3389/fpsyg.2023.1122200](https://doi.org/10.3389/fpsyg.2023.1122200)): present a manageable, customizable amount of information and make background detail easy to access. Category views, collapsible records and phase cues are design choices for this prototype. The review does not establish that these particular colours or layouts reduce overload for VvE boards; that requires evaluation with the target users.

## Building PDF import

In **1.3 Assess the building**, choose any PDF containing building information (for example an MJOP/DMJOP, energy report, inspection, quotation or specification) and select **Analyze PDF**. **Local Ollama is now the default.** No OpenAI key, payment card or API credits are needed for a downloaded local model. The existing proposal preview and SQLite storage are shared by both providers.

The input document type is unrestricted: an energy report or quote does not need to be an MJOP/DMJOP. The model extracts only supported information into the existing form fields and extra properties; missing information remains unknown. Quoted actions/costs can be proposed without inventing a schedule or approval. Irrelevant PDFs can return no proposals with an explanatory warning.

The building's **maintenance plan type** is separate from the input document type. Unambiguous full names such as `Meerjarenonderhoudsplan` and `Duurzaam Meerjarenonderhoudsplan` are normalized to MJOP/DMJOP while preserving the original page/quote. Other non-empty document/plan descriptions are retained in a sourced extra property and do not overwrite or invent a maintenance plan type. The parser does not coerce other field types or skip source checks. Existing size/page limits and the local text-layer/OCR limitation still apply.

### Local setup (Windows, macOS or Linux)

1. Install [Ollama](https://ollama.com/download) and start it on the **same computer as the Next.js server**.
2. Download the default model once:

   ```bash
   ollama pull qwen3:14b
   ```

   This model's Q4_K_M download is about 9.3 GB. It is the starting choice for a machine with an RTX 4080 and 32 GB RAM; actual speed and GPU memory use depend on the context size and other running applications. If necessary, use the smaller `qwen3:8b` model instead (`ollama pull qwen3:8b` and `OLLAMA_MJOP_MODEL=qwen3:8b`).
3. Run `npm install` after updating the project, then `npm run dev`. Existing installations need the new PDF text-extraction dependency as well.
4. Open **1.3 → Import building information from PDF → Check again**. The app checks Ollama connectivity and local model metadata without running an analysis or downloading a model.

No `.env.local` is required for the defaults. If you already have this file, keep unrelated settings and add or update:

```dotenv
MJOP_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MJOP_MODEL=qwen3:14b
```

Restart Next.js after changing these settings. A previously configured `OPENAI_API_KEY` is ignored in local mode. If `ollama` is not recognized in a Windows terminal after installation, open a new terminal. If Ollama is not already running as an app/service, start it with `ollama serve` in a separate terminal.

Only loopback Ollama addresses and downloaded GGUF text models are accepted. The importer checks `/api/show` for remote-model metadata before sending any PDF text; cloud-tagged models and remote aliases are blocked. It never falls back to OpenAI. To disable cloud features for Ollama itself as well, set `OLLAMA_NO_CLOUD=1` in the environment of the **Ollama process**, then restart Ollama (setting it only in Next.js's `.env.local` does not configure a separately running Ollama app). See the [Ollama local FAQ](https://docs.ollama.com/faq).

The local app reads each PDF page's text layer with `unpdf`, preserving physical page numbers. It sends small text sections sequentially to the local model with a strict JSON schema, then combines their results. It uses a 16,384-token context and disables Qwen's thinking output for this extraction task. Large pages are split with overlap instead of silently truncated. A section timeout, incomplete or unreadable response envelope, or excessive combined record count rejects the whole analysis. Invalid individual proposals, including unsupported source pages or missing source quotes, are omitted with review details while other validated proposals remain available. Cancellation aborts the active model request. The overall local time limit is 30 minutes and each model section is limited to five minutes. Run this prototype directly on your computer; a hosted server cannot reach Ollama on your laptop through its own `localhost`.

### PDF limitations and review

Both providers accept PDFs up to **10 MB and 80 pages**. Local import additionally limits extracted text to 60,000 characters per page and 500,000 per document; split larger reports. The PDF bytes/text are processed in memory and the original PDF is not saved by this prototype. Keep your original file: the preview opens it locally, and accepted values retain its filename, PDF page and a short source extract.

**Local import currently reads selectable PDF text only.** It does not interpret images, drawings or visual table layout. Image-only scans need local OCR first (export a searchable PDF, then import it). Pages with little/no text are explicitly listed in the preview warnings; reports without usable text are rejected. Table columns, maintenance years, quantities and VAT/cost bases must be checked against the original. This is especially important when extracting multi-column maintenance schedules.

Source quotes are checked for presence in the supplied local text section after whitespace normalization; this does **not** verify the interpretation of a fact. Model output may still be wrong or incomplete. Repeated components are matched conservatively by kind, name and location; the first source is retained, and additional/conflicting details are flagged for manual review rather than attaching a misleading quote from another page. Identical building facts are combined only after validation, retaining all original pages/quotes. Different values for the same field remain separate alternatives with a named field/page warning. No conflicting alternative is preselected, even for a fresh record. The preview permits selecting at most one value per building field, and application validates that choice again. All source quotes for the chosen value are retained in Notes in chunks within the database text limits; multi-source building references point to those Notes. Source metadata is runtime-only and is not requested from the model. There is a limit of 200 source references per proposed fact and 30 distinct fact proposals; excessive records fail without truncation. Review all proposals before saving.

The model's output schema explicitly separates text facts (`name`, `city`, `address`, `assessmentDate`, `summary`, `maintenancePlan`, `energyAdvice`) from numeric facts (`constructionYear`, `homes`, `floorAreaM2`). Each fact must populate exactly the appropriate value slot and set the other to null. Unknown facts are omitted. Extra properties likewise have exactly one text or numeric value. Date fields request complete ISO dates. Runtime import normalizes only complete, unambiguous date strings (numeric European/US forms, explicit year-first dates, named Dutch/German/English months and ISO timestamps while retaining the written calendar date). For example 13-12-2024 becomes 2024-12-13, while 03/04/2024 is not assigned a date order. Partial, ambiguous, invalid or unrecognized assessment/energy-period dates are kept in sourced extra properties marked for review, leaving the typed date field unknown and adding a warning. A full date is never constructed from a year/month alone; impossible calendar dates are never assigned to date fields. Original quotes remain unchanged. Other extracted facts remain available and source-quote checks still apply to the retained date text. Runtime validation remains independent so a nonconforming proposal produces a field-specific review reason.

For local JSON/schema-format errors, the same section is regenerated **at most once** with its original PDF text, schema and sanitized validation rules. The failed response is not echoed back, imported, or merged into the new proposals; text/number values are not automatically coerced. If a completed second response still contains invalid proposals, validation isolates each proposal and omits only those that fail. Source-evidence failures go directly to this per-proposal review without a correction request. Every retained proposal still passes schema, reference and local source-quote checks. Invalid or ambiguous component keys also exclude dependent maintenance, notes and properties rather than linking them to another component. The remaining PDF sections continue to be analyzed.

The preview's **skipped proposals** notice identifies the field or list position, section, physical PDF pages and validation reason. Rejected values and quotes are not returned, selectable or saved. For example, a quote longer than 240 characters excludes its associated proposal; it is never blindly truncated. The model is instructed to select a short continuous verbatim excerpt. Existing building values remain unchanged unless another valid proposal is explicitly selected; missing values can be entered manually in 1.3. If all proposals fail, the preview states that no usable proposals remain. Up to 200 skipped-entry details are displayed, with the full skipped count disclosed when more exist. This is a reviewable partial extraction, not a claim that the document was fully extracted.

Incomplete model output, unreadable JSON after the correction attempt, invalid top-level response structure, section/combined record limits, provider/network failures and cancellation still stop the entire analysis without a partial preview. The overall timeout and one-import-at-a-time guard still apply. The optional OpenAI provider uses the same per-proposal schema recovery without the local correction loop or local text-evidence check.

The input-field audit also aligns generation constraints with the saved assessment: names/cities have a 200-character limit, addresses 300; construction year and home count are bounded integers; areas, costs and consumption are non-negative; maintenance years/cycles and condition scores have explicit bounds. Required labels, notes and source quotes cannot be whitespace-only. Electricity/heat allow kWh/MWh; m³ is reserved for gas. Numeric strings, currency-formatted strings and ambiguous units are not silently coerced. References, duplicate keys, reversed energy periods and source evidence remain validated. Regression checks exercise every import section through draft application, including valid zero values versus unknown nulls.

### Diagnose a failed local import

Being able to discuss a PDF in a chat does not prove that its output meets this import's typed schema, cross-references and source-evidence rules. Invalid proposals are listed in the preview with their reasons. Critical failures still stop the analysis. The app shows **Import diagnostics** with the failing section number, physical PDF pages, validation stage, attempt count, field path and rule. Fact value-slot errors also identify the building field (for example assessmentDate) and its readable label without exposing its value. Use **Copy diagnostics** to share this report. It deliberately omits PDF text, model output, unexpected object keys and extracted building values. Up to ten schema issues are shown. Validation and source checks still apply; failures do not save any data.

To isolate the local importer from the web UI, run this in another terminal in the project root (Ollama must be running; Next.js does not need to be running):

```bash
npm run diagnose:pdf -- --self-test
```

This generates a small two-page synthetic MJOP in memory, calls the real local model and validates the full response. It additionally checks that the synthetic building name and construction year were extracted. It prints a safe summary or the same structured diagnostic as the app and returns exit code 1 on failure. A passing self-test only establishes that this small example worked; it does not validate accuracy on a real maintenance report.

Then test the actual report:

```bash
npm run diagnose:pdf -- "C:/Users/YourName/Downloads/report.pdf"
```

The original `diagnose:mjop` command remains an alias. This command always selects local Ollama, even if MJOP_PROVIDER is set to openai. It reads optional local-model settings from .env.local, processes the supplied PDF without writing it or updating SQLite, and prints record counts rather than extracted values. Press Ctrl+C to cancel. Reports with skipped proposals or conflicting facts use status review_required. The review object lists the skipped count and sanitized reasons without rejected values or quotes. Conflicts list field names, labels and pages in conflictingFields without disclosing values; choose an alternative in the web preview. A failure identifies the first failing section; subsequent sections are not analyzed. The previously failed model response is not retained, so rerun the analysis after updating to collect these details.

- **json:** the response was not valid JSON.
- **schema:** a type, allowed value, reversed energy period, one-value rule, unique key or component reference failed. Uncertain date text itself is retained for review rather than rejecting the report.
- **evidence:** the stated quote could not be found on the stated page in that section.
- **model_output:** the response was incomplete or reached the output token limit.
- **merge:** combined section results failed final validation.

An import record-limit error is not a timeout. The combined PDF result and saved assessment support **1,000 maintenance entries**, with 100 entries each for components, energy, notes and extra properties; imports also allow 30 distinct building-fact proposals. Local extraction works in small text sections with at most 100 maintenance proposals per model response, then merges all sections into the larger plan. The editor uses the same saved-record limits, and saves accept request bodies up to 8 MB. Valid rows are never silently trimmed to fit: exceeding a combined limit rejects the import or save without changing the existing record. A merge error names the category, count and maximum with a record_limit diagnostic. Increasing a timeout does not change these limits, and multiple imports still share the saved-record capacity.

If the small self-test works but the report fails, use the section/pages in the diagnostic to investigate the document-dependent output. Do not remove validation to make an invalid response importable.

### Optional OpenAI provider

The existing OpenAI path remains available only when explicitly selected with `MJOP_PROVIDER=openai`. Set `OPENAI_API_KEY` and optionally `OPENAI_MJOP_MODEL` in the server's `.env.local`; never use a `NEXT_PUBLIC_` variable for keys or commit the actual `.env.local`. The default cloud model is `gpt-6.2-sol`. Cloud use sends the PDF inline to the Responses API and incurs API usage costs; it can also handle scans when the selected model can read them. Its request sets `store: false`, which does not imply zero provider-side retention. The API project's data handling settings still apply. The availability check for OpenAI confirms that a key is set, without verifying quota or model access.

The preview groups proposals into building facts, components, maintenance, energy, notes and extra properties. Existing building values are unchecked by default; explicitly check one to replace it. Matching components receive only missing values, and existing maintenance/notes/properties are retained. Apply the selection to your draft, review the form, then **Save building data**. If the draft changed while the preview was open, the selection is refreshed before application. Matching uses conservative names, locations, dates and import IDs, so differently named items may still need manual consolidation.

PDF imports update the existing building draft. Select replacement facts explicitly, then use **Apply selected**; unselected fields and other existing records remain unchanged. No separate new-building option is shown. SQLite changes only after **Save building data**. Costs preserve the document's stated VAT basis in their source reference instead of guessing tax amounts. AI-imported technical records are marked **To check**.

The API currently allows one import at a time per Node process. It is intended for this private/local prototype, not an unauthenticated public upload service. Keep API routes behind the same private access as the workspace when deploying.

## Storage

### Field help and building groups

Selecting a field's question mark expands Mr VvE and explicitly scrolls the shared panel into view, including when a response has already disabled its input. Save/Complete/Reopen actions appear once, above Mr VvE. The chat composer places Attach files beside Send, with Search the web underneath; it omits the line-break hint and shows a character count only near the limit. The PDF import starts collapsed with a left-hand disclosure arrow, upload icon and title visible; the arrow points right when closed and down when open. Expand it to choose a file; its explanation appears only in Detailed view. Upload MJOP opens the same disclosure before the file picker. The import selection has Cancel import controls in its header and footer; cancelling clears only the preview and selection, preserving the existing draft and saved building values.

The dynamic workspace opts out of automatic page translation with `translate="no"` and the standard no-translate metadata. This mitigates React DOM reconciliation errors caused by translation extensions replacing live text nodes. The application remains English; this does not add an in-app language selector.

In 1.3, the question marks beside **Energy label**, **Condition score** and the energy **Unit** open Mr VvE and automatically ask for an explanation and where to find the value. The question includes the current field or component, with no form submission or change to the record. Answers follow the selected level of detail. The built-in guide includes official references from [RVO (energy labels)](https://www.rvo.nl/onderwerpen/wetten-en-regels-gebouwen/ep-online), [NEN (condition inspections)](https://www.nen.nl/bouw/beheer-en-onderhoud/conditiemeting/achtergrond-conditiemeting) and [ACM ConsuWijzer (annual energy bills)](https://consument.acm.nl/elektriciteit-en-gas/wat-betaal-ik-voor-mijn-energie/de-energierekening). No web search is required for these explanations; the optional web-search setting still controls live searches.

Components and Maintenance share sidebar filters: **Roof, Exterior, Interior, Installations, Structure & foundations, Grounds, Other**, plus **All**. This simplified interface is inspired by the element families of [NL-SfB](https://ketenstandaard.nl/nl-sfb-facts/documentatie-over-nl-sfb/), rather than its official codes. **Category** is selectable separately from Component type, including Grounds for gardens, paving, fences and courtyards. Automatic grouping still uses type, location and name when no category is selected. Linked maintenance inherits its component's category; unlinked work can have its own category. New records inherit the open filter and receive focus immediately. Categories persist in optional typed columns added automatically to existing databases, preserving current records and links. Filtering does not merge or delete records.

The Node.js API at `/api/assessment` reads and writes a local SQLite database. It uses ordinary relational tables: `buildings`, `components`, `maintenance`, `energy_records`, `building_notes` and `building_properties`. Extra properties are individual typed text/number rows; no JSON columns are used. JSON is only the HTTP request/response format.

By default the database is created at `data/vve.sqlite`, which is ignored by Git. Set `VVE_DATABASE_PATH` to an absolute database file path to use another location. Keep this file and its directory on persistent, writable storage when deploying; this prototype requires a Node server and does not work as a static export. It currently has one building workspace and no account-based access control. Use it locally or behind private access; do not expose its building-data API publicly.

## How to run it

Use Node.js **22.13 or newer** (Node 24 recommended); SQLite uses the built-in `node:sqlite` module. From the repository root, run:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Run `npm run build` to create a production build and `npm start` to serve it.

Run `npm test` for persistence, concurrency, validation, transaction, PDF validation and import merge checks, and `npm run typecheck` for TypeScript validation. Tests create temporary databases and do not touch the workspace data. Import tests read generated PDFs with the real local PDF parser and mock the model responses. They cover local-only routing, readiness, batching, physical source pages, evidence checks, merge conflicts, scan/OCR messages, incomplete output, cancellation, typed generation rules, bounded correction attempts, per-proposal recovery, skipped-entry reports, rejected-component dependencies, field-specific diagnostics, localized date normalization, review of uncertain dates, duplicate consolidation, retained source evidence and explicit conflict choices, as well as the existing OpenAI path. They do not call a live model, require a key or verify model extraction accuracy on real MJOPs.

The [original standalone HTML demo](firstPrototype/VvE_Renovation_Prototype.html) documents an earlier design.
