# Games menu artwork

The standard Games menu has 36 game illustrations and five category illustrations. A 224-pixel-wide WebP is loaded when its submenu opens. A larger painting appears after a short hover or keyboard focus when the desktop has room on the left. Phones only request the small illustrations. The original icon is restored on image failure. A disabled game stays disabled.

All 41 paintings are original OpenAI image generation outputs converted to WebP. The exact production prompts are in [game-menu-prompts](game-menu-prompts). The source includes the full [artwork directory](active-system/assets/desktop/game-menus/2609bfb6ce7f88a467abfefa280a61d27071fd3dd41b5f77d86d692d3c5de7cc/). Its name is the SHA-256 digest of the ordered WebP inventory.

The change to `active-system/app.js` is limited to the game menu and display names. The illustrated rows preserve the original selection, launching and availability rules. The deployed desktop also includes separate service updates. Apply the menu changes to the current viewer when publishing.

Run `node --check active-system/app.js` and `node --test tests/game-menus.test.mjs`. The tests cover the artwork inventory, narrow menus, disabled entries and personal application isolation.
