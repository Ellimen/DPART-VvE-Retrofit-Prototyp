# DPART-VvE-Retrofit-Prototyp

This prototype was developed as part of the DPART research project. It explores how a digital workspace could help the board of a Dutch homeowners’ association (VvE) manage information and prepare a renovation decision.

The project workflow follows the four phases described in the T3 VvE renovation process. The interactive example follows VvE Den Hof, a fictional apartment building in Eindhoven. The board is using its planned roof replacement to consider three insulation packages.

## What you can try

Open **Project workflow → 1.3 Assess the building** to enter building details, components and installations, planned maintenance, energy consumption, notes and extra properties. Add a source reference to each item where available. Unknown numerical values stay empty rather than becoming zero. Multiple roofs or installations are separate component records.

Use **Save building data**, then open **2.1.1** to review exactly the saved record, its source references and missing information. Drafts remain available while navigating within the workspace; save before reloading or closing the page. A failed save keeps the draft, and concurrent edits in another tab cause a conflict rather than silently overwriting data. The example is seeded once, only when the database is first created.

Open **Project workflow → 2.1 Study feasibility** to access the five substeps:

1. **2.1.1 Review the building and energy advice** – review the saved 1.3 assessment, existing MJOP or DMJOP, available energy advice and open checks. A DMJOP is not a prerequisite.
2. **2.1.2 Define renovation scenarios** – compare three packages covering the roof, walls and glazing.
3. **2.1.3 Check technical feasibility** – record open technical questions and identify specialist assessments to take forward under C2 after D2.
4. **2.1.4 Compare estimated costs and energy benefits** – compare extra investment and expected annual heating savings.
5. **2.1.5 Prepare the scenario decision** – review a draft brief for D2, when owners choose which scenario to study in more detail.

The dashboard shows the saved building name, homes and component count, progress and the next step. The simulated VvE chat answers questions about the fictional example and links to the relevant substeps. **Scenarios A–C, their estimates and the chat remain illustrative and are not recalculated from edited building data.** The feasibility pages display this distinction after a record is edited.

## MJOP PDF import

In **1.3 Assess the building**, choose an MJOP/DMJOP PDF and select **Analyze PDF**. The report is sent to OpenAI using the Responses API and strict Structured Outputs. The default model is `gpt-6.2-sol`; the provider call is isolated in `lib/mjop-service.ts`, so a local extractor can be added later without changing the preview or storage model. The first implementation uses OpenAI only.

To enable it:

1. Copy `.env.example` to `.env.local` in the project root.
2. Set `OPENAI_API_KEY` to a key from your OpenAI API project. Keep the key on the server; never use a `NEXT_PUBLIC_` variable or commit the actual `.env.local` file.
3. Optionally set `OPENAI_MJOP_MODEL` to another model that accepts PDF/image input, Structured Outputs and low reasoning effort.
4. Restart `npm run dev` (or your production Node server).

The form shows whether an API key is configured; this does not verify its quota or model access. Model calls can incur API usage costs. There is no model call until the user starts analysis. The API request sets `store: false` and sends the PDF inline, without creating an OpenAI Files API upload. This setting does not imply zero provider-side retention; the API project's data handling settings still apply. The original PDF is not saved by this prototype. Keep your original file: the preview opens it locally, and accepted values retain its filename, PDF page and a short source extract.

The importer accepts PDFs up to **10 MB and 80 pages**, including scans if the model can read them. It validates PDF structure and page count before a model call, validates the extracted schema and source-page bounds afterwards, and rejects incomplete or malformed responses. Reading accuracy and source quotes still require review; they are not independently verified. An import may be incomplete even when its schema is valid. Review the report and warnings before using its values.

The preview groups proposals into building facts, components, maintenance, energy, notes and extra properties. Existing building values are unchecked by default; explicitly check one to replace it. Matching components receive only missing values, and existing maintenance/notes/properties are retained. Apply the selection to your draft, review the form, then **Save building data**. If the draft changed while the preview was open, the selection is refreshed before application. Matching uses conservative names, locations, dates and import IDs, so differently named items may still need manual consolidation.

For a different building or to remove the fictional starting entries, explicitly choose **Start a new building record from this MJOP** in the preview. Only applying this selection replaces the draft; the SQLite record is unchanged until saved. Missing values remain unknown. Costs preserve the document's stated VAT basis in their source reference instead of guessing tax amounts. AI-imported technical records are marked **To check**.

The API currently allows one import at a time per Node process. It is intended for this private/local prototype, not an unauthenticated public upload service. Keep API routes behind the same private access as the workspace when deploying.

## Storage

The Node.js API at `/api/assessment` reads and writes a local SQLite database. It uses ordinary relational tables: `buildings`, `components`, `maintenance`, `energy_records`, `building_notes` and `building_properties`. Extra properties are individual typed text/number rows; no JSON columns are used. JSON is only the HTTP request/response format.

By default the database is created at `data/vve.sqlite`, which is ignored by Git. Set `VVE_DATABASE_PATH` to an absolute database file path to use another location. Keep this file and its directory on persistent, writable storage when deploying; this prototype requires a Node server and does not work as a static export. It currently has one building workspace and no account-based access control. Use it locally or behind private access; do not expose its building-data API publicly.

## How to run it

Use Node.js **22.13 or newer** (Node 24 recommended); SQLite uses the built-in `node:sqlite` module. From the repository root, run:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Run `npm run build` to create a production build and `npm start` to serve it.

Run `npm test` for persistence, concurrency, validation, transaction, PDF validation and import merge checks, and `npm run typecheck` for TypeScript validation. Tests create temporary databases and do not touch the workspace data. Import tests generate PDFs and mock the provider response; they do not call a live model, require a key or verify model extraction accuracy on real MJOPs.

The [original standalone HTML demo](firstPrototype/VvE_Renovation_Prototype.html) documents an earlier design.

