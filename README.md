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

Create `.env.local` from [`.env.example`](.env.example). In PowerShell, this preserves an existing configuration:

```powershell
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

On macOS/Linux, use `cp -n .env.example .env.local`. The defaults use **qwen3:14b** for text chat and PDF import, and **qwen3-vl:8b** for screenshots. Local AI needs no API key.

## Run

Keep Ollama running, then start the application:

```bash
npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)**. Start with **Project workflow → 1.3 Assess the building**, then continue to **2.1 Study feasibility**. Save form changes before reloading the page.

If Ollama is not already running as an app or service, run `ollama serve` in another terminal. Restart the Next.js server after changing `.env.local`. If port 3000 is occupied, use `npm run dev -- --port 3001`.

For a production build on your own computer:

```bash
npm run build
npm start
```

## Data and checks

The app creates `data/vve.sqlite` automatically. Project data, extracted document text, images and AI change proposals are stored there; chat histories and display settings are saved in the browser. Use **Dashboard → Demo tools → Reset demo** to clear the workspace. Back up the database before resetting it.

```bash
npm test
npm run typecheck
```

For setup problems, use the [AI guide](docs/AI.md#troubleshooting). The [architecture diagram](docs/ARCHITECTURE.md) shows the application, local AI and storage connections. This research prototype uses one shared workspace per server and should be run privately.
