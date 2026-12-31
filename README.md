<div align="center">

<img src="./assets/preview.webp" alt="TinyASR HF preview" width="100%">

</div>

## What is TinyASR HF?

TinyASR HF is a local web app for [TelegramMessenger/TinyASR](https://huggingface.co/TelegramMessenger/TinyASR), a small speech recognition model that runs entirely inside the browser with WebAssembly. It supports live microphone recording, file upload and drag and drop, punctuation, word timestamps, SRT export, automatic language detection, and around 90 language variants with an SVG flag picker.

The backend is a single Deno file that serves the static app and downloads model packs from Hugging Face on demand. It is based on the [static Space by mrfakename](https://huggingface.co/spaces/mrfakename/tinyasr) and the [tinyasr library by dkaraush](https://github.com/dkaraush/tinyasr).

## Prerequisites

A browser with WebAssembly SIMD support (Chrome, Edge, Firefox, Safari). The multi-threaded engine needs cross-origin isolation, which the server enables with COOP and COEP headers.

## Start the Backend

Run the commands from the repository root because the server resolves `public/` from the current working directory.

```bash
deno task start
```

Then open <http://127.0.0.1:8080> in your browser.

For development with automatic restart on source changes:

```bash
deno task dev
```

You can also run the entry file directly, it needs full permissions for networking, reading static files, writing downloaded models, and reading environment variables:

```bash
deno run -A src/index.ts
```

### Environment Variables

| Variable | Default     | Description                      |
| -------- | ----------- | -------------------------------- |
| `HOST`   | `127.0.0.1` | Hostname the Deno server binds.  |
| `PORT`   | `8080`      | Port the Deno server listens on. |

```bash
PORT=9000 deno task start
```

## How Model Downloads Work

Model loading is lazy on both the server and the browser. Starting the server never downloads anything.

1. On page load the worker only fetches the small core files from `/models/`: `silero_vad.onnx.gz`, `tinylid.bin.gz`, and `tinypar.tpar.gz` (about 6.5 MB total). No language pack is loaded yet.
2. When you pick a language or let automatic detection choose one, the worker requests that pack from `/models/<pack>.gz`, for example `id-ms.tzf.gz` for Indonesian and Malay or `en-ru-uk.tzf.gz` for English, Russian, and Ukrainian. Each pack is about 30 to 40 MB.
3. The browser decodes the gzip file and stores it in the Cache API under `tinyasr-7a22af6`, so each language pack is downloaded once per browser profile.
4. The server checks `public/models/<file>.gz`. If the file exists, it is streamed directly. If it is missing, the server fetches the same filename from the pinned Hugging Face commit `7a22af6ecb5b28aab96afb92be6b528b079a4d7d` into `public/models/<file>.gz.part`, writes it to disk, and renames it atomically when complete. Concurrent requests for the same file wait on the same pending download, and downloaded files persist across restarts.
5. If the upstream download fails, the server removes the partial `.part` file and returns HTTP 502 to the browser.

In short, a fresh server only downloads the language packs that are actually used. The complete catalog is 41 files and about 1.36 GB, and `public/models.tsv` lists every filename with its byte size from the pinned commit. To use an offline copy, place the matching `.gz` files inside `public/models/` before starting the server.

## Checks

```bash
deno task check
```

This runs `deno fmt`, `deno lint`, and `deno check` for the backend.

## Credits and License

- Original static Space interface: [mrfakename/tinyasr](https://huggingface.co/spaces/mrfakename/tinyasr).
- TinyASR model and WebAssembly builds: [TelegramMessenger/TinyASR](https://huggingface.co/TelegramMessenger/TinyASR) and [dkaraush/tinyasr](https://github.com/dkaraush/tinyasr), GPL-3.0.
- Flags: [lipis/flag-icons](https://github.com/lipis/flag-icons), MIT, see `public/assets/flags/LICENSE`.

This project is licensed under the GNU General Public License v3. See the [LICENSE](LICENSE) file for details.
