# Application architecture

The prototype runs Next.js and Ollama on the same computer. React provides the browser interface. Next.js API routes run on Node.js and connect to a local SQLite database per project. Web research and Cloud chat are the optional external connections.

## System overview

```mermaid
flowchart TB
  subgraph Browser["Browser"]
    UI["React interface: dashboard, workflow, forms and chat"]
    BrowserData["Local storage: chat histories and display settings"]
    UI <--> BrowserData
  end
  subgraph Server["Next.js server on Node.js"]
    API["API routes"]
    Project["Building and feasibility services"]
    Chat["Chat orchestration, retrieval and step guidance"]
    Documents["Document readers and import validation"]
    Database[("SQLite: project data, search index, images and proposals")]
    API --> Project
    API --> Chat
    API --> Documents
    Project <--> Database
    Chat <--> Database
    Documents <--> Database
  end
  subgraph Models["Local Ollama service"]
    Text["Qwen3 text model"]
    Vision["Qwen3-VL vision model"]
  end
  Search["Optional Ollama web-search service"]
  Cloud["Optional Ollama Cloud text model"]
  UI <-->|"HTTP requests and streamed replies"| API
  Chat <-->|"Chat, guidance and draft changes"| Text
  Documents <-->|"Structured PDF extraction"| Text
  Documents <-->|"Screenshot reading"| Vision
  Chat <-->|"Public search queries and results"| Search
  Chat <-->|"Opt-in Cloud research and answer generation"| Cloud
```

The default model tags are `qwen3:14b` and `qwen3-vl:8b`. [The AI guide](AI.md) explains overrides and smaller alternatives. The local-model client accepts loopback addresses and checks downloaded-model metadata before inference.

## Main components

| Layer | Responsibility | Main files |
| --- | --- | --- |
| Interface | Navigation, building forms, feasibility substeps, comparisons and chat | [`workspace.tsx`](../app/workspace.tsx), [`assessment.tsx`](../app/assessment.tsx), [`feasibility.tsx`](../app/feasibility.tsx), [`chat.tsx`](../app/chat.tsx) |
| Browser state | Editable drafts, current view, preferences and separate general/step conversations | [`assessment-state.tsx`](../app/assessment-state.tsx), [`feasibility-state.tsx`](../app/feasibility-state.tsx), [`chat-model.ts`](../lib/chat-model.ts) |
| Project services | Validated reads/writes, component links, saved progress and revision checks | [`assessment-db.ts`](../lib/assessment-db.ts), [`feasibility-db.ts`](../lib/feasibility-db.ts) |
| Chat and guidance | Current-step context, local generation, optional search, memories and change planning | [`chat-service.ts`](../lib/chat-service.ts), [`task-guidance.ts`](../lib/task-guidance.ts), [`chat-changes.ts`](../lib/chat-changes.ts), [`feasibility-changes.ts`](../lib/feasibility-changes.ts) |
| Documents | Text extraction, physical PDF pages, screenshot reading and import review | [`chat-documents.ts`](../lib/chat-documents.ts), [`chat-images.ts`](../lib/chat-images.ts), [`mjop-local.ts`](../lib/mjop-local.ts), [`mjop-service.ts`](../lib/mjop-service.ts) |
| Retrieval | Application guide, live building/study data, uploaded text and evidence-backed memories | [`chat-knowledge.ts`](../lib/chat-knowledge.ts), [`chat-pdf-context.ts`](../lib/chat-pdf-context.ts) |

## How information becomes project data

1. A user enters form data, asks a question or uploads a document.
2. The server extracts PDF, Word or Excel text. Images go through the local vision model first. The separate 1.3 PDF importer reads selectable text in sections.
3. Chat combines relevant saved project information, source passages and workflow instructions. The local text model generates an answer or proposes structured changes.
4. Application code validates proposed values, evidence, component links and record revisions.
5. The user reviews the proposed changes. Chat review cards save selected values directly; PDF import first adds accepted values to a draft, followed by Save building data. Manual fields use their normal Save action.
6. Saved data refreshes the forms, comparisons and task guidance. Completing a workflow step requires a separate explicit action.

Generating an answer or preparing a proposal does not itself overwrite building values. Application code performs database writes; the model does not execute SQL.

## API routes

| Routes | Purpose |
| --- | --- |
| `/api/assessment`, `/api/assessment/completion`, `/api/assessment/mjop` | Building record, completion and maintenance-plan intake. |
| `/api/feasibility` | Scenarios, estimates, technical checks, decision brief data and substep completion. |
| `/api/chat`, `/api/guidance` | Model availability, streamed conversations and current-task guidance. |
| `/api/chat/attachments`, `/api/chat/attachments/[id]` | Read uploaded documents/images and serve attachment content. |
| `/api/chat/changes`, `/api/chat/knowledge` | Review/apply proposed edits and manage saved knowledge. |
| `/api/mjop-import` | Check local availability and analyse a building PDF. |
| `/api/projects` | List project summaries, create a project or rename one. |
| `/api/demo-reset` | Clear the active project after confirmation. |

## Storage and retrieval

The server creates `data/vve.sqlite` by default. `VVE_DATABASE_PATH` can select another persistent location. This original database also holds the project catalogue. Each new project gets a separate SQLite file in the adjacent `.projects` directory. The `project` URL parameter selects a catalogue ID for each page and API request. An omitted ID keeps the original workspace. [Project routing](../lib/project-db.ts) binds the database path to each asynchronous request, so parallel tabs can use different projects. Back up the original database and the adjacent directory together while the server is stopped.

Typed tables hold buildings, components, maintenance, energy, notes, extra properties and feasibility scenarios. Other tables retain extracted text and PDF pages, image bytes, user-reported memories and pending change proposals. Original PDF/Word/Excel files are read in memory; keep source files separately.

Retrieval uses **SQLite FTS5 keyword search and BM25 ranking**, including a temporary index for current saved project records. Explicit page requests can retrieve physical PDF pages. It does not use vector embeddings. Relevant passages and project/workflow context are added to local-model requests. Screenshot text joins this flow after vision-model reading.

Browser local storage holds conversations by project and preferences by browser. Save drafts before switching projects or reloading.

## Deployment and external access

All browsers with access to the server can open all projects. This prototype is intended for private local use. Detailed editors cover 1.3 and 2.1; the interface provides orientation through the full renovation process.

Local chat does not send documents to an external model service. If Search the web (Cloud) is enabled, query planning, answer generation and any requested change draft run on Ollama Cloud. Relevant project information and selected document passages are sent to the hosted model. Public queries go to the web-search endpoint. The app does not silently switch to a local model if Cloud fails.
