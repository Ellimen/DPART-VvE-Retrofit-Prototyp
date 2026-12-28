# DPART VvE Retrofit Prototype

A local workspace for Dutch homeowners’ associations (VvEs) to record building information, compare renovation scenarios and prepare decisions with an AI assistant.

## Requirements

- [Node.js](https://nodejs.org/) **22.13 or newer**, including npm.
- [Ollama](https://ollama.com/download), running on the same computer as the application server.
- Space for the downloaded models. See [AI models and smaller alternatives](docs/AI.md) for GPU memory guidance.

## Local setup

```bash
git clone --branch main https://github.com/Ellimen/DPART-VvE-Retrofit-Prototyp.git
cd DPART-VvE-Retrofit-Prototyp
npm ci
ollama pull qwen3:14b
```

For screenshot reading, also download the vision model:

```bash
ollama pull qwen3-vl:8b
```

Create `.env.local` from [`.env.example`](.env.example).
The defaults use **qwen3:14b** for text chat and PDF import, and **qwen3-vl:8b** for screenshots. Local AI needs no API key. Optional **Search the web (Cloud)** uses the hosted Ollama model and public search service with `OLLAMA_API_KEY` and sends relevant chat and project context to Ollama; leave it off for local chat.

## Run

Keep Ollama running, then start the application:

```bash
npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)**. On **Dashboard**, use the gear on a project card to open **Project settings** for renaming or deletion, or select **New project**. Open a project’s workflow from its card; the VvE chat is available in the header. Project cards keep their creation order when you switch projects. The project selector in the header lets you switch projects. Each tab can work on a different project. Start with **Project workflow → 1.3 Assess the building**, then expand **2.1 Study feasibility** in Project workflow to open the five substeps. The group opens automatically when 2.1 is the next stage. Use the fixed bottom bar to move between tasks, save or discard edits, and complete or reopen a step. Save form changes before reloading the page.

If Ollama is not already running as an app or service, run `ollama serve` in another terminal. Restart the Next.js server after changing `.env.local`. If port 3000 is occupied, use `npm run dev -- --port 3001`.

For a production build on your own computer:

```bash
npm run build
npm start
```

## Data and checks

The app keeps the original project and project list in `data/vve.sqlite` and additional projects in `data/vve.sqlite.projects/`. Existing installations keep their building and chats. Each project has its own workflow, extracted documents, images and AI change proposals. Chat histories are separate per project and browser. Display and suggestion preferences apply to the browser.

Completing 2.1.5 opens a download dialog for the decision brief in PDF and editable Word (.docx) format. You can reopen it from the completed-step guidance or the Decision brief section. The exported paper is written for owners who do not use the application: it explains the current review and next vote in plain language, includes a separate technical status for each option and shows the recorded energy label.

Back up the entire `data/` directory before a migration or deletion. Open the gear on a project card, choose **Delete project** in **Project settings**, and confirm to permanently remove that project’s saved data and this browser’s project chats. Other projects and shared appearance preferences are kept. Deleting the last project leaves an empty dashboard where you can create a new project.

```bash
npm test
npm run typecheck
```

For setup problems, use the [AI guide](docs/AI.md#troubleshooting). The [architecture diagram](docs/ARCHITECTURE.md) shows the application, local AI and storage connections. Everyone with access to this server can open all projects. Run this research prototype privately.
