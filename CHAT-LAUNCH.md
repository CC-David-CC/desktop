# Opening signed-in apps

Choose **Office → Open WebUI** after signing in. A guest following the Open WebUI link should see **Sign in to use Open WebUI**. Cancel returns to the desktop. AI Chat and MailCraft have their own sign-in prompts.

## Sources and tools in signed-in chats

Open **AI Chat** or **Open WebUI**. A chat area at least 980 pixels wide and 370 pixels high starts with a panel on the right. **Hide** collapses it. In smaller windows use **Sources and tools** above the chat. **Close**, Escape or a click outside closes the drawer. **Files**, **Settings** and **Tools** move to the corresponding section.

The [OpenViking walkthrough](https://github.com/CC-David-CC/open-webui/blob/webos/assistant-sidebar/webos/USING-OPENVIKING.md) includes practice notices and steps for both clients. The signed-in **Assistant** window manages the shared profile, memories, prompt skills and each app’s defaults.

### Integration and local checks

A launcher calls `bar.attachLayout(element, frame)` after placing the bar and iframe directly inside the window content. Keeping the iframe mounted preserves the draft and Desktop focus tracking. The launcher owns `bar.sources` and handles `webos:sources-refresh`. It calls `bar.contextReady()` after confirming the conversation and `bar.clearContext()` on navigation and reload. A separate settings-only selection returns the confirmed thread without copying highlighted text. Only an explicit new-chat reply can address defaults.

Settings load when the menu is visible. Option writes include the pair the user saw and browser tool writes include a revision. Both are rechecked by the service. The desktop invalidates controls on navigation, discards late replies and refreshes on a late committed write. File access and tool execution remain subject to their existing conversation and confirmation checks.

Run these sealed tests with Python, Playwright and Chromium installed. Set `CHROMIUM` to use a local executable.

```sh
python3 tests/assistant-sidebar.py
python3 tests/assistant-window.py
node --test tests/chat-launch-feedback.test.mjs
```

## SolidCraft draft selection

A verified `new_design` can open another editor beside an unsaved part. A requested title travels only on the fresh launch ticket. A draft reference belongs to the terminal and chat that created it. It contains no writer credential. Other editors remain private in the human picker.

The account bridge consumes a new authenticated `execute` request for each `document.list` and `document.activate`. An activation checks the workspace, owner, editor, file binding and revision. It transfers the active writer only when the target is ready. Cancelled calls, changes made in an unlinked draft, changing conversations and Stop invalidate those references. The window and its undo history remain with the user.

Saving consumes the writer for the saved part. The Files binding can change before the call returns. A verified save retires that draft ID and keeps untouched sibling drafts available. A different path creates a new file. First saves with no path check the complete account inventory, skip existing names and still require exclusive creation.

## Browser checks on 2026-12-15

Chromium rendered the Desktop guest launch controls with both Intel UHD Graphics 620 (Mesa OpenGL) and SwiftShader (software Vulkan). The sign-in form, cancellation and blocked launch feedback worked at 1366×768, 820×1180, 390×844 and 320×640. The test used an isolated browser context with the candidate Desktop script and the existing site assets.

For a regression check, open the guest desktop with `?open=open-webui`. Check the app name, confirm each button label fits on a single line, and cancel. Verify the sign-in form closes. Narrow screens may put Cancel on its own row.

Run `node --test tests/chat-launch-feedback.test.mjs` to check window ownership and guest refusal without contacting a service. These results cover launch controls only. They establish no graphics requirements for the applications themselves. No model or billing requests were tested.
