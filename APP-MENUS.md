# Illustrated app menus

The KSU desktop has original artwork for 151 built-in non-game apps. This includes the Help and Support entries at the top level. Account-specific entries still follow the viewer's access settings. The [Games catalog](GAME-MENUS.md) has its own set of 41 illustrations.

Each menu requests a 192-pixel-wide WebP for its illustrated rows when it opens. A desktop pointer or keyboard focus that stays on a row for 220 milliseconds can load a 960-pixel-wide preview. It opens to the left of all menu panes when space permits. Phones keep the thumbnail and one-tap launch. Failure to load a thumbnail restores the original icon.

The launcher matches an app ID and the identity of the registered catalog entry. Personal apps keep their icons, including when their names match built-in apps. Menu items keep their text labels and original click and keyboard behavior. The images are decorative for screen readers.

## Files

* [151 image prompts](app-menu-prompts). The built-in OpenAI image generation tool produced the paintings. FFmpeg encoded both WebP sizes from the original PNG files.
* [Thumbnails and desktop previews](active-system/assets/desktop/app-menus/6d9dc25cbff79c6af39c5372a17ec419568795ad95ae9194e6e453c34066e6df/). The directory name is the SHA-256 digest of the ordered inventory of relative paths, lengths and hashes in the test.
* [Launcher source](active-system/app.js). The production desktop also integrates independent service changes including Support. The release applies the menu changes to the live script and preserves those changes.

## Check the release

```sh
node --check active-system/app.js
node --test tests/app-menus.test.mjs tests/game-menus.test.mjs
```

In Chromium, open APPs and visit Office. Hover over a row or focus it with the keyboard. Verify the preview leaves the menu clear and closes on scroll or selection. On a narrow touch screen, verify that the text wraps, the Back button works, and a tap opens the application or its original sign-in prompt.
