# Desktop / Workspace viewer source

This independent repository owns the existing Desktop/Workspace viewer, as shown on beta.ksu.codes. It is source organized for future development. No desktop rewrite, recoloring or replacement is intended.

The source lives under `active-system/`, keeping its original paths and bytes:

- `index.html`: existing page entry.
- `bootstrap.js`: existing script loading and worker-release handling.
- `app.js`: existing Desktop/Workspace viewer, windows, rail, menus and account presentation.
- `desktop-apps.js`: existing app hosting/operation glue.
- `reference.js`: existing menu, icon and reference settings.
- `style.css`: existing presentation, including dark workspace/rail and bottom APPs placement.
- `assets/`: existing icons, wallpaper and captured notices.

All92 retained source/asset files matched the original Desktop-Preview source during the source-organization correction. The later, explicitly authorized ksu.codes integration changes only bootstrap/account/app/lifecycle wiring in bootstrap.js, app.js and desktop-apps.js. The stylesheet, reference data, page entry and artwork remain unchanged. Public Accounts keeps credentials; the viewer receives verified session metadata and a shared account-file capability. The original rail, workspace and window implementation remain the viewer.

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
