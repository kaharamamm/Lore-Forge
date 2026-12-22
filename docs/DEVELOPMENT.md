# Development, building and releases

Where the project stands, the latest decisions and the open work: [PROJECT-STATE.md](PROJECT-STATE.md).

## Architecture

```text
packages/core  (@lore-forge/core)      types, dates, parser and serializer, rule engine, rules,
    │                                  story extraction and checks, document model, schemas
    │
    ├── packages/pdf  (@lore-forge/pdf)   PDF (pdfkit) and Word (docx) rendering of the documents
    │
    ├── packages/mcp  (@lore-forge/mcp)   MCP server for AI apps: book tools, picture services,
    │                                     AI app settings
    │
    ├── packages/cli  (@lore-forge/cli)   lore check / export / codex / book / duplicate / mcp
    │
    └── packages/desktop  (@lore-forge/desktop)
            ├── main process (Electron)   files, dialogs, exports, settings, recent worlds,
            │                             folder watching, Connect AI
            ├── preload                   window.lore: the only bridge between the two
            └── renderer (Preact)         library, editor, views, story, previews
```

Core has one runtime dependency (`yaml`) and runs anywhere Node runs. The same `check` the CLI prints is what the desktop app shows live; the same document the PDF is drawn from is what the in-app preview shows, so the preview and the file never disagree.

The desktop renderer runs sandboxed with context isolation and a strict content security policy (`default-src 'self'`). It reads and writes nothing itself: every file operation goes through `window.lore` (defined in `packages/desktop/src/shared/api.ts`) to the main process, which refuses any path outside the open world's folder.

Edits save automatically, a moment after you stop typing, to the entry's own file. A save writes only the files that changed and keeps any fields it does not know.


## Project Structure

```text
packages/
  core/
    src/
      types.ts                 world, entry, calendar and book types
      dates.ts                 date parsing and comparison on custom calendars
      parse.ts                 Markdown + YAML front matter to entries and back
      world-index.ts           ids, names, aliases and links across a world
      engine.ts, rules/        rule engine; one file per rule family, builtinRules in rules/index.ts
      story.ts, extract.ts     story chapters and the proposal extractor
      story-pictures.ts        pictures in a chapter: the picture line, and the text without them for prose readers
      story-check.ts           live checks of what the story says
      relation-kinds.ts        which relation types fit which entry types
      entry-icons.ts           default pictures, race icons, suggestion icons
      views/                   timeline, family tree and relationship web layouts
      publish/                 World Codex and Story Book document model, Markdown output
      icons.ts                 the app's own icons as SVG path data
    schemas/                   *.schema.json (JSON Schema draft 2020-12)
    test/                      node:test tests; test/fixtures/shifting-sands is the rule test world
  pdf/
    src/index.ts               PDF layout: cover, front matter, chapters, running heads, page numbers
    src/docx.ts                the same book for Word
    src/fonts.ts               bundled and system cover fonts
    fonts/                     Liberation fonts for covers
  mcp/
    src/server.ts              the MCP tools and the write_story prompt; runStdio for `lore mcp`
    src/books.ts               what the tools do to a world: entries, links, chapters, checks, pictures
    src/guide.ts               the playbook and field reference the assistant reads, built from core's tables
    src/library.ts             the shelf as the app sees it: user-data folder, worlds folder, sample
    src/clients.ts             Claude Desktop, Claude Code and Codex settings (Connect AI)
    src/images.ts              the picture services, one adapter each (OpenAI, Gemini and Grok by key, ChatGPT through
                               Codex without one): model lists, model choice, making a picture, ai-images.json
    src/codex-images.ts        a picture drawn by `codex exec` on the user's ChatGPT plan
  cli/
    src/main.ts                lore check / export / codex / book / duplicate / mcp
  desktop/
    src/main/main.ts           Electron main process and IPC handlers
    src/main/watch.ts          watches the open world and the library for changes from outside
    src/main/write-checked.ts  core's checked save, told of the app's own writes
    src/main/ai.ts             Connect AI: AI app settings and the picture service
    src/main/ask.ts            Ask AI: runs Claude Code or Codex, asks them for their models (ask-ai/models.json)
    src/main/own-presets.ts    the user's own writing and picture styles and book starts (own-presets.json)
    src/shared/api.ts          the window.lore API shared by main, preload and renderer
    src/renderer/
      app.tsx                  world app shell, navigation, autosave, headless smoke test
      components/              library, editor, views, story, dialogs, pickers
      styles.css               the whole theme
    build.mjs                  esbuild bundling, fonts and assets
    electron-builder.yml       installers
worlds/
  camelamamm/                  the sample world, shipped with the app
scripts/
docs/
  INTEGRATION.md               how other tools read and write worlds
```


## Development

### Prerequisites

- Node.js 22.18 or newer (Node 24 recommended, see `.nvmrc`)
- npm 11 (it asks to approve install scripts; the approved ones, `esbuild` and `electron-winstaller`, are listed under `allowScripts` in `package.json`)
- git

```bash
# Node 24 via nvm (skip if you already have it)
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
source ~/.nvm/nvm.sh
nvm install 24 && nvm use 24
```

### Commands

```bash
npm install                 # dependencies (Electron fetches its binary on its first start)
npm run dev                 # build and start the desktop app
npm test                    # all unit, rule, schema, PDF and CLI tests
npm run typecheck           # TypeScript across all packages and the tests
npm run build               # build every package
npm run lore -- check packages/core/test/fixtures/shifting-sands   # exits 1: the test world breaks canon on purpose
npm run watch -w @lore-forge/desktop                               # rebuild the desktop app on change
```

In watch mode, Ctrl+R in the app reloads renderer changes; restart for main-process changes.

### Tests

Tests use Node's built-in test runner with native TypeScript type stripping: no test framework and no build step. `--conditions=source` resolves the workspace packages to their `.ts` sources.

- `packages/core/test/` covers dates, parsing, every rule, the story extractor and checks, layouts, schemas and the document model.
- `packages/pdf/test/` renders real PDFs and Word files and checks their page order, running heads, page numbers and fonts (page text checks use `pdftotext` when it is installed).
- `packages/mcp/test/` drives the MCP server through an in-memory client: a whole book written with the tools, the read-only sample, picture services with a fake `fetch`, model choice, and the AI app settings files.
- `packages/cli/test/` runs the real `lore` commands, including `lore mcp` over stdio.

`packages/core/test/fixtures/shifting-sands` is the rule test world. It breaks canon on purpose so every rule fires once, and its README maps each rule to the entry that triggers it. It is a test fixture and does not show on the shelf.

### Headless smoke test

The desktop app has a built-in end-to-end run that loads a world, exercises every view, dialog and preview at 1024 × 640, 1280 × 720, 1920 × 1080 and 2560 × 1440 (including the first-run tour, Duplicate, the shelf width and title fitting, and a test `.glb` in the 3D viewer), checks that the sample world is unchanged afterwards, and exports the PDFs and a `.docx`:

```bash
LORE_FORGE_SMOKE=1 LORE_FORGE_OPEN=$PWD/packages/core/test/fixtures/shifting-sands \
  xvfb-run -a -s "-screen 0 2600x1500x24" npx electron packages/desktop --no-sandbox
```

It prints `SMOKE OK {...}` and exits 0, or exits 1 on a failed check, a renderer error, a crash or a failed export. It works on a temporary copy of the world and a throwaway library, so nothing real is touched. The virtual screen must be a little larger than the biggest size checked. Set `LORE_FORGE_SMOKE_OUT=<dir>` to keep the exported files.

On a desktop (Windows), the run would show its window while it measures. To keep it out of the way, load `packages/desktop/scripts/hidden-window.cjs`, which parks every window just past the left edge of the main screen; the main screen must be at least 2560 × 1440 for the largest check:

```bash
cd packages/desktop
LORE_FORGE_SMOKE=1 LORE_FORGE_OPEN=$PWD/../core/test/fixtures/shifting-sands NODE_OPTIONS="--require $PWD/scripts/hidden-window.cjs" npx electron .
```

Node on Windows needs a Windows path in `NODE_OPTIONS`: in Git Bash use `$(pwd -W)` in place of `$PWD`. The same helper keeps a run with `--remote-debugging-port` (for screenshots) off the screen, at 1920 × 1080.

### Ask AI without an AI

`packages/desktop/src/main/ask.ts` runs Claude Code or Codex for the Ask AI panel; `ask-stream.ts` (command lines and reading their JSON output) is covered by `packages/desktop/test/ask.test.ts`. To try the panel without an AI app or its usage, point `LORE_FORGE_ASK_SCRIPT` at a Node script that reads the prompt on stdin and prints Claude Code's `stream-json` events: the app then runs it (with its own Node) as Claude Code.

```bash
LORE_FORGE_ASK_SCRIPT=$PWD/my-fake-claude.cjs npx electron packages/desktop
```

### Pictures without a picture service

`LORE_FORGE_PICTURE_FILE` points **Make a picture**, **Draw one with AI…** (a new map) and **Picture…** in the Story at a picture file instead of a service: the app "draws" by copying it, after `LORE_FORGE_PICTURE_DELAY` milliseconds. Nothing is sent anywhere and no key is used.

### Icons

The icons are Lore-Forge's own, drawn for the app in one style (a solid silhouette with a few bold cut lines) and kept as SVG path data on a 512 × 512 canvas in `packages/core/src/icons.ts`, one entry per name. The master drawings and the tracer that turns them into paths are kept in the MCVC Games studio library, not in this repository. A new icon is drawn in the same style, black on white, traced, and added under its name; directional icons keep the direction the app expects (`plain-arrow` points down, and the styles turn it). The app icon's source is `packages/desktop/src/renderer/icon.svg`, with `icon-small.svg`, a simpler drawing, for sizes up to 32 px and the browser tab of exported websites; `npm run icons -w @lore-forge/desktop` renders the installer icons into `packages/desktop/build/` (it runs Electron, so it needs a display or `xvfb-run -a`).

## Build, Packaging, and Releases

### Local builds

```bash
npm run dist:linux     # AppImage and .deb
npm run dist:win       # NSIS installer (best run on Windows; on Linux it needs wine)
npm run dist:mac       # disk image (needs macOS)
```

Each builds every package first, then runs electron-builder with `--publish never`, so nothing is uploaded. The files go to `packages/desktop/release/`.

| Setting | Value |
| --- | --- |
| App id | `dev.kaharamamm.loreforge` |
| Product name | Lore-Forge |
| File names | `Lore-Forge-<version>-<os>-<arch>.<ext>` |
| Windows | NSIS installer, with a choice of install folder |
| macOS | disk image, signed ad hoc (no Apple Developer certificate), hardened runtime off |
| Linux | `.deb` (its installer adds an AppArmor profile on Ubuntu 24+, so the sandbox stays on) and AppImage (category Office, with a desktop entry, executable `lore-forge`) |
| Bundled resources | the sample world `worlds/camelamamm` (read-only), the DejaVu fonts and their licence |
| Electron | pinned to an exact version (`45.8.2`), which electron-builder requires |

Only the sample world is packaged; other folders in `worlds/` stay private.

The app's code is bundled by `build.mjs`, so the package needs only the libraries that stay outside the bundle. `packages/desktop/package.json` lists just those as `dependencies` (electron-updater, pdfkit, onnxruntime-node); everything else is a `devDependency`, which electron-builder leaves out. Add a new library as a `devDependency` unless it is marked `external` in `build.mjs`. Source maps are not packaged.

The build writes `dist/THIRD-PARTY-NOTICES.txt` (`scripts/notices.mjs`): every package esbuild put into a bundle, the ones left outside it, the fonts, the voices and Electron, each with its licence text. A package that ships no licence file has its text in `packages/desktop/licences/`; a part without any text stops the build.

### Releases

Write what changed under `## [Unreleased]` in `CHANGELOG.md` and `CHANGELOG.tr.md` as you go. **Actions → Release → Run workflow** (`.github/workflows/release.yml`) makes a release. Choose a bump (patch, minor, major) from the newest `vX.Y.Z` tag, or type an exact version, and optionally a few words for the top of the release page. The workflow:

1. works out the version (`scripts/release-version.mjs`) and stops if that tag already exists;
2. turns `## [Unreleased]` into `## [X.Y.Z] - <date>` in both changelogs, with the compare link (`scripts/stamp-changelog.mjs`; it stops when there are no notes for the version), then runs the typecheck and the tests;
3. commits the two changelogs to the branch as whoever ran the workflow (`Changelog for X.Y.Z`) and builds from that commit; pull afterwards, before you push again;
4. builds the Windows installer, the `.deb` and AppImage, and the macOS disk images and zips on GitHub's machines, passing the version to electron-builder (`-c.extraMetadata.version`), so no `package.json` is bumped by hand;
5. creates the tag on that commit and the release, with that version's changelog section as its notes, the versioned files, their `.blockmap`s and `latest.yml`, `latest-linux.yml`, `latest-mac.yml` (which the app's updater reads; `scripts/update-feeds.mjs` writes them, pointed at the stable names), plus copies under stable names: `Lore-Forge-Setup-x64.exe`, `Lore-Forge-amd64.deb`, `Lore-Forge-x86_64.AppImage`, `Lore-Forge-mac-arm64.dmg`, `Lore-Forge-mac-x64.dmg`. Links of the form `https://github.com/kaharamamm/Lore-Forge/releases/latest/download/<stable name>` always fetch the newest version.

It only uses the workflow's own `GITHUB_TOKEN` (`contents: write`). The version the app shows (About, Updates, the credit lines of the exports) comes from the build: `APP_VERSION` in the workflow, else the newest `vX.Y.Z` tag of the checkout (`packages/desktop/build.mjs`), so nothing is edited by hand for a release.

### Self-update

`packages/desktop/src/main/updater.ts` uses electron-updater with the GitHub provider (the `publish` block in `electron-builder.yml`). The states and the version logic are in `src/shared/update-state.ts` with unit tests. It is off when running from source, in the smoke test and with `LORE_FORGE_NO_UPDATE=1`. To try it locally, serve a folder with a newer build and its `latest-linux.yml` and start an installed build with `LORE_FORGE_UPDATE_URL=http://localhost:8000/`; `LORE_FORGE_UPDATE_SUDO=sudo` replaces the `pkexec` prompt of the `.deb` install (for a terminal without a desktop).

A feed must list every package an installed build updates itself from: `latest-linux.yml` names the AppImage and the `.deb`. The `.deb` build asks electron-updater for a file ending in `.deb`; the 1.1.0 and 1.2.0 feeds named only the AppImage, and its download failed with "Cannot read properties of undefined (reading 'info')". `packages/desktop/test/update-feeds.test.ts` runs electron-updater's own choice of file against the feed, so a feed that leaves a package out fails the tests.

### The MCP server

`lore mcp` (in `packages/mcp`) is bundled into `dist/cli.cjs` with the rest of the CLI. **Connect AI** writes AI app settings that start the app's own executable with `ELECTRON_RUN_AS_NODE=1` on that file, plus `LORE_FORGE_DATA` (the app's user-data folder), so the server sees the same library and settings as the app. The settings point at the running app, so connecting from a source checkout uses `packages/desktop/dist/cli.cjs` and the checkout's `worlds/` folder (`LORE_FORGE_WORLDS`). The AppImage cannot be connected, since its path changes on every start.

To try the server with a client without touching any app's settings, Claude Code can load it for one session: `claude --mcp-config <file> --strict-mcp-config`, with the server in the file's `mcpServers` and `LORE_FORGE_DATA`/`LORE_FORGE_WORLDS` pointing at a scratch folder.

### Book files from the file manager

`fileAssociations` in `electron-builder.yml` registers `.loreforge` (the Windows installer, the `.deb` with its MIME type, macOS). A book file given on the command line (a double-click) waits in the main process until the window takes it (`takeBookFiles`). A packaged Lore-Forge started with a book file while another one runs hands it over through the single-instance lock and quits; a start without one still opens its own window. macOS sends `open-file` instead. From source, `npx electron packages/desktop <file>.loreforge` opens one the same way, and a `.loreforge` file dropped on the window opens too.

### The `lore` command in the packages

`packages/desktop/build/bin/lore` and `lore.cmd` are copied to `resources/bin` and run `resources/app.asar/dist/cli.cjs` with the app's own Electron (`ELECTRON_RUN_AS_NODE=1`), pointing `LORE_FORGE_FONTS` and `LORE_FORGE_COVER_FONTS` at the packaged fonts. The `.deb` scripts in `packages/desktop/build/linux/` are electron-builder's defaults plus the `/usr/bin/lore` link; compare them with `node_modules/app-builder-lib/templates/linux/` after upgrading electron-builder.

## Built-in voices

Read aloud's English voices are Kokoro-82M (Apache 2.0) run with ONNX Runtime (`onnxruntime-node`) in a process of their own (`src/voice/voice-process.ts`, an Electron utility process). The model and the voice packs (about 100 MB) are not in git: `node packages/desktop/scripts/fetch-voices.mjs` downloads them into `packages/desktop/voices/` from a pinned revision and checks their checksums; the release workflow does the same before packaging. Without them the app reads with the system's voices only. The pronunciation dictionaries (`packages/desktop/voice-data/`, from Misaki, Apache 2.0) are in git; `scripts/build-lexicons.mjs` makes them again. English text becomes phonemes in `src/voice/english.ts`: the dictionaries, word stems, numbers, and the NRL letter-to-sound rules for names nobody has listed. No GPL component is involved. ONNX Runtime has no build for Intel Macs, so that build leaves the voices out (`build/after-pack.cjs`).

Voices made from someone's recordings with the Voice Studio (`tools/voice-studio`, see its README) are Piper models, each in a folder of `packages/desktop/voices/piper/` with `model.onnx`, Piper's `config.json` and a `lore-forge.json` (name, language, gender); the app lists every such folder. They read English through the same dictionaries, written as IPA (`src/voice/ipa.ts`), and Turkish through `src/voice/turkish.ts`, the same phonemes their training used.

## Troubleshooting

### Electron aborts on Ubuntu 23.10+ / 24.04

AppArmor blocks Chromium's user-namespace sandbox, and `node_modules/electron/dist/chrome-sandbox` is not a root setuid helper, so unpackaged Electron aborts. `npm run dev` detects this and passes `--no-sandbox` to the development process only; packaged builds are unchanged. To keep the sandbox on during development, fix the helper once (it is reset by `npm install`):

```bash
sudo chown root:root node_modules/electron/dist/chrome-sandbox
sudo chmod 4755 node_modules/electron/dist/chrome-sandbox
```

`LORE_FORGE_NO_SANDBOX=1` forces `--no-sandbox`.

### AppImage does not start on Linux

- *"AppImages require FUSE to run"*: Ubuntu 22.04 and later no longer install FUSE 2. Install it (`sudo apt install libfuse2t64` on Ubuntu 24.04, `libfuse2` on 22.04), or use the `.deb`.
- *"GPU process isn't usable. Goodbye."* right after start: Ubuntu 23.10 and later block the sandbox Chromium uses unless the app has an AppArmor profile, which the `.deb` installs and an AppImage cannot. Use the `.deb`, or start the AppImage with `--no-sandbox` (this turns Chromium's sandbox off for Lore-Forge).

### Windows or macOS refuses to open the app

The builds are not code-signed. On Windows choose **More info → Run anyway**; on macOS use **System Settings → Privacy & Security → Open Anyway**. See [Download](../README.md#download).

### The Electron binary is missing

The `electron` package fetches its binary on its first start, so `npx electron --version` gets it. If that fails, run `npx install-electron`.

### Running Electron from a VS Code terminal

VS Code's integrated tools can set `ELECTRON_RUN_AS_NODE=1`, which makes Electron behave as plain Node and reject its own options (`bad option: --no-sandbox`). Unset it first: `env -u ELECTRON_RUN_AS_NODE npm run dev`.

### A cover font shows as DejaVu in the PDF

The chosen font is not bundled and not installed as a TrueType or OpenType file, or it has no letters for some of the title. The export says so in a note. Pick a bundled font or install the font file.

### An image is missing from a PDF

PDFs embed PNG and JPEG only. WebP and GIF images are listed by file name; convert them to embed them.

### A world does not show on the shelf

The shelf lists the worlds folder (Settings), the worlds you opened from elsewhere, and the sample world. A folder without a valid `world.json` is not a world; **Open a world folder…** says why.

## Tech Stack

| Category | Library |
| --- | --- |
| Desktop shell | Electron 45 |
| UI | Preact 10, TypeScript 5.9 |
| Build | esbuild 0.28, electron-builder 26 |
| Relationship web | React Flow (`@xyflow/react` 12) through `preact/compat` |
| Pan and zoom | d3-zoom and d3-selection 3 |
| Motion | `@formkit/auto-animate`, CSS transitions and the Web Animations API |
| World files | `yaml` 2 |
| PDF | PDFKit 0.20, DejaVu fonts, `hyphen` (en-US patterns) |
| Word | `docx` 9, `fflate` |
| Fonts | Cinzel (headings), 16 bundled cover fonts from Fontsource and Liberation |
| Icons | Lore-Forge's own, drawn for the app (`packages/core/src/icons.ts`) |
| AI apps | `@modelcontextprotocol/sdk` 1 (MCP server, stdio), zod 4 |
| Tests | `node:test` with native TypeScript type stripping, ajv for the schemas |
