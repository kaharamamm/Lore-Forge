# Project state

Where Lore-Forge stands and what comes next, so work can resume without earlier conversations. Updated 20 December 2026.

## Now

- **Released:** 1.2.0 (9 November 2026). Everything under `[Unreleased]` in [CHANGELOG.md](../CHANGELOG.md) is on `main` but not released yet.
- **Branch:** `main` is the only long-lived branch.
- **Licence:** MCVC Games License 1.1 since 13 December 2026; versions up to 1.2.0 stay MIT ([LICENSE](../LICENSE), [NOTICE](../NOTICE)).

## Decisions (owner, December 2026)

| Decision | Scope | Rejected, and why |
| --- | --- | --- |
| AI choices come from what is found, not fixed lists: Ask AI and Connect AI list only the AI apps on the computer; Ask AI offers the models and efforts each app reports; Connect AI → Pictures lists the image models a key can use. | Ask AI, Connect AI | Fixed model lists: they go stale with every new model. |
| Picture services are adapters (`packages/mcp/src/images.ts`, one per service), so a new service is one adapter. | Pictures | |
| Writing styles, picture styles and New book starts can be saved by the user (`own-presets.json` in the user-data folder) next to the ready ones. | World settings, New book | Editing the ready ones in place: a later update could not change them any more. |
| Cursor is no longer offered in Connect AI; other apps connect with **Copy the settings**. | Connect AI | |
| The icons are Lore-Forge's own: drawn for the app, then traced to vectors, carved style, same names as before, so books keep their emblems. No third-party icon credit is needed. | All icons | Keeping the old icon set (it needs a credit line); tracing the old set (not original). |
| Credits: About shows MCVC Games and Ahmet Kadir Zengin, the library has a footer, the installer metadata names the studio (`© 2026 MCVC Games · Ahmet Kadir Zengin`). Open-source licences sit behind **Open-source licences** in About. Exported books carry no Lore-Forge or studio branding. | About, library, installers | Branding in users' books: the books are theirs. |

## Build, run and check

See [DEVELOPMENT.md](DEVELOPMENT.md) for the full setup. The usual checks before a commit:

```bash
npm run typecheck
npm test
(cd packages/desktop && node build.mjs)
LORE_FORGE_SMOKE=1 LORE_FORGE_OPEN=$PWD/packages/core/test/fixtures/shifting-sands npx electron packages/desktop
```

The smoke run prints `SMOKE OK {...}` or `SMOKE FAIL ...` and takes four to six minutes. To keep its window off the screen on a desktop, see [the smoke test](DEVELOPMENT.md#headless-smoke-test).

## Open work

- **Icon approval.** The new icons are in the app. Their master drawings and vectors wait for the owner's approval before they are filed in the studio's asset library.
- **Next release.** A 1.3.0 release with the `[Unreleased]` changes waits for the owner's go-ahead. At release, refresh the README pictures and GIF where they no longer match the app (new icons, About, the footer, the model pickers).
