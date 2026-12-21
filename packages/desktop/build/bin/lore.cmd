@echo off
rem lore: the Lore-Forge command-line tool (lore check, lore codex, ...), installed with the app.
rem It runs the app's own Electron as plain Node. Add this folder to PATH to type "lore" anywhere.
setlocal
set "RES=%~dp0.."
if not defined LORE_FORGE_FONTS set "LORE_FORGE_FONTS=%RES%\fonts"
rem The cover fonts sit in the app archive, where the app itself reads them.
if not defined LORE_FORGE_COVER_FONTS set "LORE_FORGE_COVER_FONTS=%RES%\app.asar\dist\renderer\fonts\cover"
set ELECTRON_RUN_AS_NODE=1
rem Terminals in VS Code and Cursor pass on the editor's crash report pipe, which prints a CreateFile error once closed.
set "CHROME_CRASHPAD_PIPE_NAME="
"%RES%\..\Lore-Forge.exe" "%RES%\app.asar\dist\cli.cjs" %*
