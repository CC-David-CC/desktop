# Desktop / Workspace viewer source

The [GuitarCraft integration](https://github.com/CC-David-CC/GuitarCraft/tree/webos-integration/webos) adds **Audio Tools → GuitarCraft** when its bundle is present. Guests can edit in temporary Files. Signed-in browser QCodex can open a score alongside the terminal if `guitarcraft` is enabled in the viewer’s editor list. The two participants share the score, cursor and undo history. A confirmed GP update ends the writer session. A PDF or other export keeps the score connected. The file name in the title bar follows the confirmed project binding.

[Browser QCodex 0.179 on Desktop](docs/browser-qcodex-179.md) covers window controls, editor access and signed release checks.

## Getting a WebOS update

Leave your desktop open as you work. When a different release is ready, an **Update** button appears in the side panel. Save your work and let running commands finish. Choose **Update**, then **Reload now**. Choose **Later** to keep working. WebOS never reloads an open desktop automatically for an update.

Reloading closes apps in this tab, clears unfinished forms and stops commands in the browser. If you have files in a guest session, transfer them to your account first. A pending save or an editor with unsaved changes can also block an update.

### How each tab checks the release

Desktop reads the small public `assets/desktop/cache-manifest.json` before loading the desktop profile and again after loading the scripts. It checks every five minutes while the tab is visible, on returning to the tab, and when the connection returns. Repeated focus checks within 30 seconds are skipped. A failed check leaves your apps alone.

The manifest's `id` is a 64-character SHA-256 hash of the combined bootstrap script, viewer profile and app catalog. Its optional `release` is the 40-character WebOS parent commit. Change the parent commit for each edition, including updates to desktop code that leave the app catalog unchanged. A change to either value signals an update. The check bypasses the browser cache and sends no account credentials or referring URL. It does not turn on the old offline service worker.

See [how WebOS caches public apps and publishes updates](https://github.com/CC-David-CC/WebOS/blob/webos/qcodex-word/deploy/PUBLIC-APP-CACHE.md).

## Use a document from qcodex

Sign in, open **Programming**, choose **qcodex** and select **Open terminal**. Type `qcodex` in Bash. Ask it to open a saved file, make a change and check the result. It can launch an app and connect one WordCraft, GridCraft, CADCraft or PdfCraft window automatically. **Apps** lets you choose a window yourself or pause desktop actions. **Stop** disconnects the editor. You can still work with your files from Bash. Read the [terminal and document guide](https://github.com/CC-David-CC/webos-qcodex/blob/webos/qcodex-word/README.md).

Desktop exposes this connection only to the signed-in qcodex window. The launch menu uses the same filtered registry as the chat clients. The terminal can link one editor at a time. Its linked actions pass through the native command registry, target checks and shared Undo and Redo. Stopping, changing the linked resource, switching conversations or ending the account session invalidates the link. A GridCraft AutoSave must prove it saved the same edit before a command can continue.

WordCraft with a separate writer keeps its own insertion point on the same document. You can click, type, use **View** and change WebOS workspaces while qcodex works. The two windows must stay open on their original workspace. Each action checks the same signed account, document, edit session and native revision. When another writer edits, qcodex receives a fresh view of the draft and a new link before it can plan its next change. A pending WordCraft launch belongs to the originating workspace. An existing editor without the separate writer still uses foreground review.

Use `tests/qcodex-desktop.py` with Playwright and Chromium to check targeting, interruptions, shared history and revocation. Run the existing `tests/assistant-*.py` checks against both chat clients before shipping changes to the shared adapter. Follow the [release steps](https://github.com/CC-David-CC/WebOS/blob/webos/qcodex-word/deploy/QCODEX.md) with matching guest and gateway revisions.

## Source history

This independent repository owns the existing Desktop/Workspace viewer, as shown on beta.ksu.codes. It is source organized for future development. No desktop rewrite, recoloring or replacement is intended.

The source lives under `active-system/`, keeping its original paths and bytes:

- `index.html`: existing page entry.
- `bootstrap.js`: existing script loading and worker-release handling.
- `app.js`: existing Desktop/Workspace viewer, windows, rail, menus and account presentation.
- `desktop-apps.js`: existing app hosting/operation glue.
- `reference.js`: existing menu, icon and reference settings.
- `style.css`: existing presentation, including dark workspace/rail and bottom APPs placement.
- `assets/`: existing icons, wallpaper and captured notices.

All 92 retained files matched the original Desktop-Preview source during the source-organization correction. The ksu.codes integration added account and app lifecycle handling. This branch also adds the Update control and its styling. Public Accounts keeps credentials. The viewer receives verified session metadata and a shared account-file capability. Desktop retains its original rail, workspace and windows.

The unsolicited replacement formerly under `src/` and its two replacement-only test files have been removed from this working source tree. No replacement archive or backup was created. Ordinary pre-existing Git history has not been rewritten. The misleading `mount`/controller package exports and replacement test command are removed; the existing classic-script viewer is not falsely advertised as an interchangeable ESM mount implementation.

## Existing dependencies and ownership

The parent now composes a scoped test release through scripts/build_viewer.mjs. Its immutable viewer-profile.json selects enabled apps and optional capabilities. Linux and voice are off; bootstrap no longer requires a v86 library for startup. Terminal's retained classic source has its own owner. Runtime, account/file services and applications remain separately owned. App-owned asynchronous readiness and close decisions are explicit while mount remains synchronous.

The office integration branch adds GridCraft and DeckCraft to the existing menu,
account resource activation/binding, session lifecycle and saved-layout metadata.
It also restores clean PdfCraft windows through the same allow-list. These
registrations do not enable an app without its parent build profile and qualified
engine. `node --test tests/account-document-hosts.test.mjs` exercises the actual
classic Desktop methods for account isolation, resource identity and restoration;
assembled browser qualification remains a separate gate.

The retained bootstrap can unregister a worker and reload when actually run; it was inspected, not executed in this correction. No website, worker, account state, service or routing was changed. Neither full beta parity nor all old apps running is a source-organization completion gate.

`legacy/reference-tests/` retains original test source separately from application source. The known original negative-control limitation remains documented in OWNED-REFERENCE-TESTS.md; it has not been made passing by changing assertions.

The removed replacement composition remains obsolete. The new scoped composition uses this existing viewer, with Calculator, Files, Text, WordCraft and Help. Unselected menu entries are disabled. Broader app integration is separate work. See the parent's deploy/VIEWER-TEST.md for source/build/qualification limits and the explicitly authorized test rollout.

Text's public file-binding signal is composed into `updateAccountFileBinding`.
Desktop validates the current window/account and confirmed canonical resource,
then updates its owned launch metadata, caption, accessibility label and saved
layout without remounting the editor. Untitled Text binds to a file on its first
confirmed Save; Save As changes that same window's binding. Rejected/cancelled
saves do not change it. No editable Text document is copied into the shell.

Saved Text layouts are restored with an explicit historical-navigation marker.
The app reads current server bytes and reports their actual revision; the old
layout SHA is not a permanent open precondition. Explicit Files-selected launches
still carry an exact selected revision, and recovery drafts retain their own
base revision/conflict checks. Missing/unavailable Text stays identified and
read-only with Retry in the same app view. Login persistence remains separate work.

`activateTextFile` validates the signed-in account and canonical full path, then
finds the existing Text window through its confirmed launch binding. It restores
minimized/rolled state, selects the existing workspace and delegates keyboard
focus to the app. It never reads file bytes, changes the buffer/base revision or
remounts CodeMirror. Save As and first Save use the same binding path as layout
persistence; no second resource registry is maintained. Untitled windows and
different full paths remain independent. A late synchronous lookup before launch
prevents concurrent Files opens from creating duplicate Text windows. Focus
requested before attachment/readiness is delivered only while that window is
still active, avoiding delayed focus theft. WordCraft's internal multi-document
activation is outside this Text-scoped change.

The existing login gate now first asks Accounts to restore a remembered session.
Only a freshly server-validated registered identity opens the desktop and its
account-scoped layout/recovery drafts. The viewer keeps its public projection;
Accounts owns credentials, IndexedDB and signed renewal. The original login form
appears for an absent, invalid or expired login, with a short status message for
invalid retention or unavailable browser storage. A transient renewal outage
keeps account views closed and uses the existing startup reconnect behavior.
Successful refresh and browser reopening do not ask for a password while the
server session remains valid. Sign-out forgets retention before server revocation;
dirty-work decisions and local-draft protections remain unchanged. No layout,
colors, rail order or account-file server behavior changes for this feature.

## Browser compatibility and launch behavior

Local Chromium 141 tests on 2026-12-12 exercised the normal WebOS launcher with Intel UHD 620 and SwiftShader. Both renderers supported zoom on desktop in Weather Maps. New guests start with Apps visible. Open Weather or Weather Maps under **Weather & Maps** when needed. Signed-in users keep their saved layout and preferred forecast city. Files navigation, Text Editor and Calculator ran at 390 and 1366 CSS pixels on Intel graphics and at 390, 820 and 1366 on SwiftShader. Narrow layouts used emulated touch. These workflows did not require a dedicated GPU. Each application still needs its own graphics checks.

The Files title follows the active folder. Text Editor and Calculator request typing focus on keyboard desktops. Touch users tap to edit. If a different window becomes active while the app loads, Desktop checks the active workspace and window before offering focus. Run `node --test tests/*.test.mjs` for component checks.

## Working across windows

On a phone, open a file from Files. Close the editor to return to the same folder. From Document Editor you can also preview a PDF, close it to resume editing and then return to Files. A closed, minimized, inaccessible or off-workspace window stays hidden. Closing a background window leaves the current one active.

The PDF Viewer, Spreadsheet, Image Editor, Document Editor and Data Explorer title bars follow the file when an open or save finishes. The accessible window name changes at the same time without rebuilding the window controls. The tests in `tests/phone-return.test.mjs` and `tests/files-title.test.mjs` cover the return path and delayed updates.

## Protect temporary work

Files saved as a guest live in this tab. Before choosing End session, download anything you need or sign in. When the tab contains saved files, the confirmation shows the count. Choose **Keep working** or press Escape to return, **Open Files** to recover a copy, or **Discard and end** to leave. A browser may also warn before reloading. Browsers cannot guarantee a prompt if a device closes a tab or stops the process.

Signing in with a guest file that would replace an existing name opens **Review duplicate names**. Check the proposed destinations before choosing **Keep both**. Cancel leaves the guest workspace open. Copies preserve extensions and avoid reserved names. A renamed copy does not update links inside other documents. If a connection fails during transfer, some files may already be in the account. Keep the tab open and sign in to that same account to resume.

In local Chromium trials on December 13, 2026, the Intel UHD 620 and SwiftShader both passed cancel, recovery, duplicate review, and fresh sign-in checks. We compared downloaded bytes for both versions. Tests used 390 and 1366 CSS pixels on both renderers plus 820 on software. Touch was emulated. Native mobile browser shutdown and screen readers still need testing.

## Shared name and save prompts

Clicking the confirmation button, tapping it and pressing Enter all submit the same form. The form validates the field before closing. Escape, Cancel and closing the owning window must leave the file unchanged.

Run `python3 tests/desktop-prompt.py` with Python Playwright and Chromium installed. Set `CHROMIUM` to the browser executable to use an existing installation. This isolated test covers focus, validation, one submission per confirmation and cancellation on abort.

In the WebOS browser preview, FontCraft project save, Save As and PNG export each wrote one revision. Invalid names and canceled prompts wrote none. Chromium on Linux passed with NVIDIA RTX PRO 6000 graphics and SwiftShader software rendering at 390, 820 and 1366 CSS pixels. Touch input was emulated. Physical devices and other browsers remain unverified.

## Arduino Simulator titles

The WebOS preview on December 15, 2026 verified that switching examples,
saving firmware and reopening the file updated the visible title and
accessible window name. The guest workflow passed in Chromium with NVIDIA
graphics and with explicitly enabled SwiftShader software rendering.

### PhotoCraft copy windows

The signed qcodex command `mcp__photocraft__flip_copy` opens its own
editor beside the initiating terminal. If the user has already switched
workspaces it opens in the original workspace and leaves focus alone.
The import is for one window and one turn. Closing it, ending the session
or losing access prevents further actions. The new PNG is independent of
the editable project. Undo in the editor changes that draft only.

The Chromium fixture exercised the real Desktop launch method, native
editor and Files controller with synthetic storage and model events.

## Opening a VectorCraft copy from QCodex

The launcher uses a separate window in the requesting workspace for
a horizontal SVG copy. The import and export belong to that window.
Changing workspace leaves the active workspace alone. A draft open in
another window remains independent. Desktop passes the editor a
single-use operation. Closure, cancellation, an account change or lost
access prevents further work. Undo in the editor affects the project.
It leaves the separate SVG in Files intact.

## CADCraft and QCodex

The signed Desktop creates new drawings in the terminal’s workspace.
A new metric drawing gets its millimetre setting before the first mount.
A second workspace can stay active. Focus and layout changes never
give the terminal a different document. A registered drawing shares
its view with the user. The window list shows drawing access and the
current link. Approval for one tool stays with that document version.

After a user edit, QCodex must inspect the drawing again. Undo in
CADCraft still operates on the shared history. The terminal limits
undo and redo to its own uninterrupted edits. A confirmed DXF save
retires the writer. The drawing stays open. Files receives a refresh
for the owner and folder of the confirmed revision.

## OpenCADStudio and linked DXF drawings

A registered user's menu launch, restored blank window, Files launch
and QCodex companion all bind the current account before the editor
starts. An existing window or file belonging to a different owner cannot
be reassigned. A drawing opened through Files still defaults to CADCraft
for DXF. **Open With → OpenCADStudio** and the OpenCADStudio tool use
the same alternative editor, including after a location choice.

A Start screen has no editable drawing. A new QCodex drawing starts in
millimetres. A delayed redraw can invalidate a read during startup.
Failed or replaced mounts retire the pending request. A retry gets
its own window state. The editor checks the active drawing again at
each command, and a confirmed save retires the link. A generic chat
action cannot invoke this private writer.

Run `tests/qcodex-desktop.py` in sandboxed Chromium to check manual
owner binding, failed mounts and same-name DXF resolution. The setup
also covers explicit selection, changed revisions and the default editor.

## Cardboard desktop graphics

In the four-app Cardboard edition, the workshop can draw its 3D preview
on the CPU. VectorCraft still needs WebGL 2. The desktop checks for a
WebGL 2 surface before launching that editor. If access is blocked, the
dialog offers **Back to Cardboard** and **Open Files**. Neither action
changes the project or sends it to a different editor. The browser
checks live in `tests/cardboard/edition.py` in the WebOS parent.
