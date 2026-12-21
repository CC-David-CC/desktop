# Use Desktop with browser QCodex 0.179

## Signed browser check on 21 December 2026

[ksu.codes](https://ksu.codes/) · browser QCodex 0.179.0 · viewer `daa756588e8b`

The signed-in directory listed **182 launchable apps**. Seven apps exposed model tools. Desktop and Catalog added two service entries, for 184 directory entries in total. Opening an app and editing its contents use different capabilities. Ask QCodex to list entries from `mcp__catalog__app_index` with their tool counts.

In the PdfCraft run, QCodex saved a new PDF and opened the copy by its exact path. Desktop kept the original window on the same workspace. The browser identified separate windows and checked the account and path of each one. The original file kept its bytes and the copy reopened in a fresh browser with only page 2 rotated.

## Follow a saved PDF copy

In the catalog build, QCodex can open a copy just created by its linked
PdfCraft window. The original stays open with its draft and undo history.
Desktop verifies the exact path, Files revision and digest again, then checks
both windows during writer setup. The permission is single use and belongs
to the same conversation and workspace. It cannot select an arbitrary file.

Run `node --test tests/qcodex-pdf-copy.test.mjs`. The tests cover a successful
transfer, edits and replacements during the handoff, busy editors and
cancellation. The original keeps its link when setup fails.

## Earlier browser checks

**20 December 2026** · [Desktop source 8de3a881](https://github.com/CC-David-CC/desktop/tree/8de3a881728b2470f38803798b0c800f23a34d0e) · [WebOS assembly 12f69a08](https://github.com/CC-David-CC/WebOS/tree/12f69a08059add02c2d55c896c86af15d8858b2f)

## Find and arrange a window

Sign in and open **Apps → Programming → qcodex → Open terminal**. Use Bash while the assistant loads. Run `qcodex` when ready. **Terminal (ARM64)** is a separate shell available to guests as well.

> Find the Files window on this workspace. If there is just one, put it on the right half of the desktop. Leave my other windows where they are and check the result.

From guest Bash, `webos apps files` finds the launcher and `webos windows` lists windows and access. In QCodex, **Apps → Open windows** shows the window number, workspace, access and connection state. On a small screen use **View** and **Back to qcodex** to switch between the linked editor and terminal. A single-window display cannot tile two apps.

## Five Desktop MCP functions

[Desktop](../active-system/desktop-apps.js) supplies the controls to the [QCodex adapter](https://github.com/CC-David-CC/webos-qcodex/blob/de18716d6ec49d66dcc00c91184d7ac40e89d58c1914970efd3f06015f979597/desktop-mcp.mjs). The namespace is `mcp__desktop`. The five functions were offered in the signed 28-function profile on `e0108600` and are also in the 274-function review catalog.

| Function | How it works |
| --- | --- |
| `list_apps` | Filter launchable apps by name or app ID. |
| `list_windows` | Get the window state, workspace, bounds, access and available targets. |
| `launch_app` | Use the exact app ID. For a saved document use `mcp__files__open_document`. |
| `focus_window` | Restore and focus a chosen window on the current workspace. |
| `arrange_window` | Choose left, right, top, bottom, maximize, restore, minimize or explicit bounds in desktop pixels. |

For example, `mcp__desktop__arrange_window` needs a fresh `target` from `list_windows`. Targets expire after two minutes and can become invalid when a window moves or the layout changes. List windows again after a change. Close an open menu or dialog and return focus to the terminal before requesting a foreground action.

## Edit one document together

Open a disposable DOCX from Files. In QCodex, find its exact window in **Apps** and choose **Edit together**. Verify the filename in the link bar before asking for an edit. When a WordCraft startup passes 90 seconds, keep the original tab and editor open. You can change workspaces while it loads.

- **View** shows the linked editor. Changing focus, minimizing or switching workspaces keeps the same target. After you type, have QCodex reread the document and reselect text before editing.
- **×** on the link bar or `/exit` disconnects the editor. Reconnect explicitly to get a fresh link. Window access badges describe editor controls. The signed Files mount remains available to Bash.

## Integration and release evidence

The viewer needs [Desktop’s launcher](../active-system/app.js), a signed session, matching browser QCodex and relay, and the editor wrapper and engine. `qcodexEditors` in `viewer-profile.json` limits the editor providers. The signed profile included WordCraft, Desktop, Files and Weather. An installed launcher alone gives no proof of editor access.

- **Live Intel UHD 620** on `e0108600` passed an R730 WordCraft edit with a typed note and workspace round trip. Separate Undo and Redo, a downloaded DOCX and a fresh reopen confirmed both changes. On an earlier signed release, the direct Bash command `webos open wordcraft` kept focus in the other workspace during a 101-second delayed launch.
- **Live SwiftShader** passed minimize, restore, tab and workspace changes, Esc, Ctrl+C, disconnect and reconnect without model generation.
- **Isolated checks** cover [targeting and layout](../tests/qcodex-desktop.py), [delayed startup](../tests/qcodex-wordcraft-delay.test.mjs), [provider selection](../tests/qcodex-editions.test.mjs) and a [390 × 844 phone layout](../tests/qcodex-launcher.test.mjs). Repeat with two active signed sessions and a physical phone. The joint edit exercised WordCraft calls and leaves full live coverage of the five Desktop functions open.
