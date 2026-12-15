# Opening signed-in apps

Choose **Office → Open WebUI** after signing in. A guest following the Open WebUI link should see **Sign in to use Open WebUI**. Cancel returns to the desktop. AI Chat and MailCraft have their own sign-in prompts.

## Browser checks on 2026-12-15

Chromium rendered the Desktop guest launch controls with both Intel UHD Graphics 620 (Mesa OpenGL) and SwiftShader (software Vulkan). The sign-in form, cancellation and blocked launch feedback worked at 1366×768, 820×1180, 390×844 and 320×640. The test used an isolated browser context with the candidate Desktop script and the existing site assets.

For a regression check, open the guest desktop with `?open=open-webui`. Check the app name, confirm each button label fits on a single line, and cancel. Verify the sign-in form closes. Narrow screens may put Cancel on its own row.

Run `node --test tests/chat-launch-feedback.test.mjs` to check window ownership and guest refusal without contacting a service. These results cover launch controls only. They establish no graphics requirements for the applications themselves. No model or billing requests were tested.
