# Local AI: models and configuration

## Current setup

The local configuration was checked on **14 December 2026**. Both models below are installed as **Q4_K_M** quantisations. No models were loaded at the time of the check; these are the configured models, rather than a claim that they run continuously.

| Task | Configured model | Selection |
| --- | --- | --- |
| Chat, step guidance, change proposals and general-chat memory extraction | `qwen3:14b` | `OLLAMA_CHAT_MODEL` is unset, so the import model is reused. |
| Building PDF import in 1.3 | `qwen3:14b` | `OLLAMA_MJOP_MODEL=qwen3:14b` in the local configuration. |
| Reading screenshots and images | `qwen3-vl:8b` | Default when `OLLAMA_VISION_MODEL` is unset. |
| Finding relevant project information | SQLite FTS5 with BM25 ranking | Keyword retrieval; no embedding model or vector database is required. |
| Optional web research | Ollama Cloud text model and web-search service | Direct hosted query planning and answer generation; no local chat inference. |

Ollama runs the models. **Qwen3** handles text; **Qwen3-VL** adds image understanding. Screenshot readings become text for the chat and change-planning flow. These are also the repository defaults; `.env.local` or process-level environment variables can override them.

## Installation

Install and start [Ollama](https://ollama.com/download), then download the models once:

```bash
ollama pull qwen3:14b
ollama pull qwen3-vl:8b
```

Use the following entries in `.env.local`:

```dotenv
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MJOP_MODEL=qwen3:14b
OLLAMA_VISION_MODEL=qwen3-vl:8b
```

Chat reuses the import model. To choose another model for chat and guidance, add `OLLAMA_CHAT_MODEL`, for example `OLLAMA_CHAT_MODEL=qwen3:8b`. Restart Next.js after editing the file. The application server and Ollama must run on the same computer: the code accepts loopback HTTP addresses and checks that models are local.

Image reading is optional. Text chat, PDF text extraction and manual forms remain available without the vision model. The step 1.3 PDF importer reads selectable text; it does not use the screenshot model to read scanned pages. Run OCR on an image-only PDF first.

## Smaller models for less GPU memory

The sizes below are approximate **download sizes**, not total GPU memory requirements. The suggested GPU ranges are starting points for testing this app, not measured requirements or guarantees. Runtime memory also depends on context, quantisation, images and other applications. Ollama can place part of a model in system RAM, with a possible reduction in speed.

| Starting point | Text model | Download | Optional image model | Download |
| --- | --- | --- | --- | --- |
| Around 16 GB VRAM | `qwen3:14b` — current setup | 9.3 GB | `qwen3-vl:8b` | 6.2 GB |
| Around 8–12 GB VRAM | `qwen3:8b` | 5.2 GB | `qwen3-vl:4b` | 3.3 GB |
| Around 6–8 GB VRAM | `qwen3:4b` | 2.5 GB | `qwen3-vl:2b` | 1.9 GB |
| Around 4 GB VRAM or mainly CPU use | `qwen3:1.7b` | 1.4 GB | Start without image reading | — |

For example, download a smaller setup:

```bash
ollama pull qwen3:4b
ollama pull qwen3-vl:2b
```

Then change `.env.local`:

```dotenv
OLLAMA_MJOP_MODEL=qwen3:4b
OLLAMA_VISION_MODEL=qwen3-vl:2b
```

Remove an existing `OLLAMA_CHAT_MODEL` override if chat should use that same smaller model. Downloading a model alone does not select it in this app.

The smaller models are candidates for testing, not validated replacements. Check extraction accuracy, sources and scenario comparisons with your own example documents. Smaller models may produce less reliable structured output. Start with short questions and small PDFs when testing `qwen3:1.7b`.

### Context and memory

The code requests **32,768 tokens** for text chat and change planning, and **16,384 tokens** for PDF import, image reading and scenario-component matching. These are application settings, not the models' advertised maximums. Quick view shortens answers but does not reduce these context allocations.

The component-matching button uses the scenario's current draft description and the saved building inventory. Large inventories are checked in batches. Suggestions add to the draft selection and require the normal feasibility save; existing links are retained. The model can ask for more detail or return no match.

Scenario imports check explicit option labels, including maintenance baselines such as S0, across the complete stored text. Missing requested options trigger one correction attempt, followed by an explicit failure if still missing. Existing options are counted separately to avoid duplicate imports. The preview shows the coverage. If a document has no countable option labels, the preview asks the user to compare the proposed scenarios with the original. This check covers extracted text; it cannot recover unreadable image contents or verify the model's interpretation.

The app sends `num_ctx` in each model request. Changing Ollama's global context setting alone does not override those requests. Reducing the app's context would require adjusting request budgets and checking retrieval/import behaviour together.

Close other GPU-heavy applications and use `ollama stop MODEL_NAME` to unload an unused model. Image requests use `keep_alive: 0`, releasing the vision model after reading. A text model can still be resident: the two download sizes are not a guaranteed combined runtime memory budget.

## Check the active configuration

```bash
ollama list
ollama ps
```

`ollama list` shows installed models. `ollama ps` shows models currently loaded and their GPU/CPU placement. An empty running list is normal before the first request or after models unload.

With the app running, inspect these read-only endpoints:

- Chat: [http://localhost:3000/api/chat](http://localhost:3000/api/chat).
- PDF import: [http://localhost:3000/api/mjop-import](http://localhost:3000/api/mjop-import).

Look for `model`, `provider` and `configured`. Screenshot selection is controlled by `OLLAMA_VISION_MODEL`, falling back to `qwen3-vl:8b`. The image reader checks vision support before sending image data. Process-level variables can override `.env.local`, so API status is the better check for a running server.

## Optional web search

Local AI needs no API key. For online search, add an Ollama web-search key to the server's `.env.local` and restart Next.js:

```dotenv
OLLAMA_API_KEY=your_private_ollama_key
```

Enable **Search the web (Cloud)** only when online processing is appropriate. The app directly connects to Ollama Cloud (`https://ollama.com/api/chat`) for query planning and answer generation, using `OLLAMA_API_KEY`; the public search queries go to `/api/web_search` and selected result pages are read through `/api/web_fetch`. Each answer identifies the model route; online sources are listed only when cited in the answer. The default hosted model is `gemma4:31b`; set `OLLAMA_CLOUD_CHAT_MODEL` to another supported hosted model if needed. Relevant project records, message history and selected document excerpts may be sent to Ollama in this mode. With the checkbox off, the assistant uses the local model. Cloud failures do not silently fall back to local generation. Cloud access depends on the account and its quota. Cloud proposals are still validated and require explicit review before saving. Never commit a real key.

## Troubleshooting

| Problem | Action |
| --- | --- |
| `ollama` command is not found | Install Ollama, then open a new terminal. |
| App cannot reach a model | Start Ollama; use `ollama serve` only if no instance is already running. Check `OLLAMA_BASE_URL` and that the server runs on the same computer. |
| Model is unavailable | Run `ollama pull` with the exact configured tag, then retry. |
| Wrong model appears | Check model variables and process-level overrides. Restart Next.js and inspect the API status. |
| Out of memory or very slow generation | Inspect `ollama ps`, try a smaller model and close other GPU-heavy programs. Model size is not the full runtime budget. |
| Screenshot reading fails | Install the configured Qwen3-VL model and update Ollama. Verify extracted values against the image. |
| PDF has no readable text | Export a searchable PDF with OCR. Text-layer import cannot read image-only scans. |
| PDF import times out | Try a smaller model or split the report. Failed analysis does not save partial building data. |

For a local PDF diagnostic:

```bash
npm run diagnose:pdf -- --self-test
npm run diagnose:pdf -- "path/to/report.pdf"
```

These commands call the configured local model and report validation results without saving building data. Unit tests use mocked responses and do not establish smaller-model accuracy.

## Sources and implementation

Tags and sizes were checked against the official [Qwen3 library](https://ollama.com/library/qwen3) and [Qwen3-VL library](https://ollama.com/library/qwen3-vl). See the [Ollama FAQ](https://docs.ollama.com/faq) for context and GPU/CPU placement, [Windows setup](https://docs.ollama.com/windows) and [running-model status](https://docs.ollama.com/api/ps).

Application details come from [`mjop-local.ts`](../lib/mjop-local.ts), [`chat-service.ts`](../lib/chat-service.ts), [`chat-images.ts`](../lib/chat-images.ts), [`chat-web.ts`](../lib/chat-web.ts), [`chat-knowledge.ts`](../lib/chat-knowledge.ts) and [`.env.example`](../.env.example).
