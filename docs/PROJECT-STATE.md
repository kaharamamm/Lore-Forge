# Project state

Where Lore-Forge stands and what comes next, so work can resume without earlier conversations. Updated 21 December 2026.

## Now

- **Released:** 1.3.0 (21 December 2026): Windows installer, `.deb`, AppImage and macOS disk images (Apple Silicon and Intel) from the Release workflow, with the update feeds. Later changes collect under `[Unreleased]` in [CHANGELOG.md](../CHANGELOG.md).
- **Branch:** `main` is the only long-lived branch.
- **Licence:** MCVC Games License 1.1 since 13 December 2026; versions up to 1.2.0 stay MIT ([LICENSE](../LICENSE), [NOTICE](../NOTICE)).

## Decisions (owner, December 2026)

| Decision | Scope | Rejected, and why |
| --- | --- | --- |
| AI choices come from what is found, not fixed lists: Ask AI and Connect AI list only the AI apps on the computer; Ask AI offers the models and efforts each app reports; Connect AI → Pictures lists the image models a key can use. | Ask AI, Connect AI | Fixed model lists: they go stale with every new model. |
| Picture services are adapters (`packages/mcp/src/images.ts`, one per service), so a new service is one adapter. | Pictures | |
| Writing styles, picture styles and New book starts can be saved by the user (`own-presets.json` in the user-data folder) next to the ready ones. | World settings, New book | Editing the ready ones in place: a later update could not change them any more. |
| Cursor is no longer offered in Connect AI; other apps connect with **Copy the settings**. | Connect AI | |
| The icons are Lore-Forge's own: drawn for the app, then traced to vectors, carved style, same names as before, so books keep their emblems. No third-party icon credit is needed. Approved by the owner on 21 Dec 2026; the master drawings and vectors are kept in the studio's asset library, not in this repository. | All icons | Keeping the old icon set (it needs a credit line); tracing the old set (not original). |
| Credits: About shows MCVC Games and Ahmet Kadir Zengin, the library has a footer, the installer metadata names the studio (`© 2026 MCVC Games · Ahmet Kadir Zengin`). Open-source licences sit behind **Open-source licences** in About. Exported books carry no Lore-Forge or studio branding. | About, library, installers | Branding in users' books: the books are theirs. |
| The app icon is an open book on a golden anvil under a burning star, in the app's gold and dark blue-grey, with a ribbon in the studio's red (approved by the owner on 21 Dec 2026). Book and anvil come from one 3D model, so they share one perspective. The generator is kept in the studio's asset library. | App, installers, exported websites, README | The earlier icon (soft glow and thin outlines looked blurry); the same drawing all in the studio's red; a bronze or blue ribbon; StreamCamels' tile with the offset red edge (each product has its own design). |
| README and advertising pictures promote the app: the app icon as a real forge, real screens of the app rising from the book, one short headline per picture. Approved by the owner on 21 Dec 2026. Files are `docs/media/lore-forge-<subject>-v<version>`; the masters and the recording tools are kept in the studio's asset library. | README, link preview, GIF, trailer | Pictures built from the sample book's own art (they advertise the book, not the app); gold-framed callouts. |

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

- **Trailer.** A 67-second trailer for 1.3.0 is made but not in the repository; the owner uploads it, then the README gets its link.
- **Link preview.** `docs/media/lore-forge-social-v1.3.0.png` has to be set by hand in the GitHub repository's settings (Social preview).
- **Patch notes in 1.3.0.** The app's own Patch notes in 1.3.0 still say the download got smaller; the changelog and the release page were corrected after the build. The next release carries the corrected text.
