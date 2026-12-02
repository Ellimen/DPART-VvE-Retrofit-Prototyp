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

Run `npm test` for persistence, concurrency, validation and transaction checks, and `npm run typecheck` for TypeScript validation. Tests create temporary databases and do not touch the workspace data.

The [original standalone HTML demo](firstPrototype/VvE_Renovation_Prototype.html) documents an earlier design.

