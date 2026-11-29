# The plugin kit

Not a plugin: what you need beside one while you write it. PLUGINS.md beside Void Compass is the guide.

| File | |
|---|---|
| `vc.d.ts` | The whole SDK for your editor (VS Code and the rest): put it beside your plugin, or add `/// <reference path="vc.d.ts" />` at the top of a script, and `vc.` autocompletes. |
| `vc-mock.js` | A stand-in for the SDK, to try a page, an overlay or `main.js` outside Void Compass: events you send it (`vc.mock.emit`), answers you give the Local API (`vc.mock.answer`), every call it made (`vc.mock.calls`). |

```js
// In Node: try main.js on a jump.
globalThis.vc = require("./vc-mock.js");
require("./my-plugin/main.js");
vc.mock.emit("FSDJump", {event: "FSDJump", StarSystem: "Sol", StarPos: [0, 0, 0], JumpDist: 4.4});
setTimeout(() => console.log(vc.mock.calls), 50);
```

Inside Void Compass, three things help:

- **Settings › Plugins › NEW PLUGIN** makes a plugin to start from.
- **Reload when its files change** (on its card) loads it again each time you save.
- **What the deck can do:** `await vc.deck.commands()` lists every page, operation and action `vc.deck.command` and
  `vc.deck.action` can send, with what each reads.
