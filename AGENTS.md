# Lore-Forge: start here

For anyone taking up this project, a person or an AI assistant, without the chats it was built in. Read this page first,
then follow its links. Check a fact here against the files before you act on it.

## What this is

**Lore-Forge** is a desktop app (Electron; Windows, macOS, Linux) for building story worlds and writing the book set in
them. It checks the story against the world and shows every contradiction. A world is a plain folder of text files, and
AI apps can work on it through a built-in MCP server. Made by **MCVC Games**, owner Ahmet Kadir Zengin. Public
repository `kaharamamm/Lore-Forge`, MCVC Games License ([LICENSE](LICENSE), [NOTICE](NOTICE)).

## Current state (24 December 2026)

- **Latest release:** 1.4.0, 22 December 2026, for all three systems. Nothing is waiting for the next one.
- **Branch:** `main` only. A push to `main` releases nothing.
- **State, decisions and open work:** [docs/PROJECT-STATE.md](docs/PROJECT-STATE.md). That page holds the facts; keep it
  current instead of copying it here.
- Verify before you report: `git fetch`, `git status -sb`, `git log -1`, `gh release list`.

## Next

The open work is listed at the end of [docs/PROJECT-STATE.md](docs/PROJECT-STATE.md#open-work): two known limits (saving,
numbered lists in Word) and two steps for the owner (upload the trailer, set the link preview picture). No feature is
planned. Bug reports and requests from users come first: `gh issue list`.

## Read in this order

| Document | What it answers |
| --- | --- |
| [docs/PROJECT-STATE.md](docs/PROJECT-STATE.md) | Where it stands, the owner's decisions with what was rejected, how saving stays safe, open work |
| [README.md](README.md) | The user's view: what the app does, download, data, command line |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Architecture, folders, commands, tests, packaging, releases, updates, voices, troubleshooting, tech stack |
| [docs/FORMAT.md](docs/FORMAT.md), [docs/INTEGRATION.md](docs/INTEGRATION.md) | The world format, field by field, and how other tools read and write it |
| [docs/USER-GUIDE.md](docs/USER-GUIDE.md), [docs/CLI.md](docs/CLI.md), [docs/MCP.md](docs/MCP.md) | The app, the `lore` command and the MCP server in use |

## Rules

**Product**
- Keep the app lean. A new feature needs a real gap or a user's request behind it. Say so when an idea is only nice to
  have, or when improving something that exists would do more.
- A user's text is never lost and never overwritten. Every write goes through the checked save described in
  [How saving stays safe](docs/PROJECT-STATE.md#how-saving-stays-safe).
- The world stays a plain folder that people and other programs can read. A change to the format also changes the
  schemas, FORMAT.md and INTEGRATION.md.
- Exported books carry no Lore-Forge or studio branding.
- AI apps, models and picture services are found on the computer or asked from the service, never a fixed list. A new
  picture service is one adapter.
- Icons are Lore-Forge's own. Do not add a third-party icon set.
- `worlds/camelamamm` is the only world in the repository. Never commit another one.

**Texts**
- Every text in the app exists in English and Turkish (`packages/desktop/src/shared/locales/tr/`); a test checks this.
- Plain words. No long dashes and no advertising words, in the app, the documents and the commit messages.
- Both changelogs, [CHANGELOG.md](CHANGELOG.md) and [CHANGELOG.tr.md](CHANGELOG.tr.md), get the change under
  `## [Unreleased]`, written for the person who uses the app.

**Publishing**
- The owner sees a change to the screens, the icon or the pictures before it is committed.
- A release, a force-push or a history rewrite happens only when the owner asks for exactly that.
- Commits carry the owner's name and GitHub no-reply address. No AI is credited in commits, pull requests or files.
- This repository is public: no keys, private data or paths of someone's computer.
- A library that ships in the app needs its licence text; the build stops without it.

## Where things are

| To change | Go to |
| --- | --- |
| A canon rule | `packages/core/src/rules/`, and the test world `packages/core/test/fixtures/shifting-sands`, where every rule fires once |
| Dates, parsing, story checks | `packages/core/src/` |
| PDF and Word | `packages/pdf/src/` |
| What AI apps can do | `packages/mcp/src/`; the guide they read is `guide.ts` |
| The `lore` command | `packages/cli/src/main.ts` |
| Screens | `packages/desktop/src/renderer/components/`, styles in `styles.css` |
| Files, dialogs, updates | `packages/desktop/src/main/`; the bridge to the screens is `src/shared/api.ts` |

The full map is in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md#project-structure).

## Run and check

Node.js 22.18 or newer (24 recommended), npm 11.

```bash
npm install
npm run dev         # build and start the app
npm run typecheck
npm test
```

Then the smoke test, which opens every view in the real app and takes four to six minutes. On a desktop use the variant
that keeps its window off the screen: [headless smoke test](docs/DEVELOPMENT.md#headless-smoke-test).

## Finish a change

1. Type check, tests and, for anything the app does or shows, the smoke test. Look at the changed screen yourself, in
   both languages.
2. Update the changelogs, the user guide when the use changes, and the README when what it says or shows has changed.
3. Update [docs/PROJECT-STATE.md](docs/PROJECT-STATE.md) (state, decisions, open work) and this page if a rule changed.
4. Commit and push to `main`. Releases run from **Actions → Release**:
   [how a release works](docs/DEVELOPMENT.md#releases).
