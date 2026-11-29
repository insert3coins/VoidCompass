"""A new plugin to start from (5.8.7): Settings › Plugins › NEW PLUGIN writes these into plugins/<id>/."""
from __future__ import annotations

import json


def files(plugin_id, name):
    manifest = {
        "id": plugin_id, "name": name, "version": "0.1.0", "sdk": 1, "author": "",
        "description": f"{name}: a plugin of my own.",
        "permissions": ["journal", "read", "page", "storage"],
        "events": ["FSDJump", "Location"],
        "main": "main.js",
        "page": {"file": "page.html", "title": name, "icon": "✦"},
        "settings": [{"key": "greeting", "type": "text", "label": "What it says when you jump", "default": "Another one."}],
    }
    return {
        "plugin.json": json.dumps(manifest, indent=2, ensure_ascii=False) + "\n",
        "main.js": f"""// {name}'s background: it runs while the plugin is on. PLUGINS.md beside Void Compass is the guide;
// plugin_examples/sdk/vc.d.ts gives your editor the whole SDK.
let jumps = 0;

vc.on("FSDJump", async (jump) => {{
  jumps += 1;
  await vc.storage.set("jumps", jumps);
  vc.send({{system: jump.StarSystem, jumps}});            // its page hears this ("message")
  vc.log(`Jumped to ${{jump.StarSystem}}`);             // Settings › Plugins › LOG
}});

(async () => {{
  jumps = (await vc.storage.get("jumps")) || 0;
}})();
""",
        "page.html": f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>{name}</title>
  <link rel="stylesheet" href="/__void/vc.css">
  <script src="/__void/vc.js"></script>
</head>
<body class="vc-page">
  <h2>{name}</h2>
  <section class="vc-tiles">
    <div class="vc-tile"><span>YOU ARE IN</span><b id="system">…</b></div>
    <div class="vc-tile"><span>JUMPS SO FAR</span><b id="jumps">0</b></div>
  </section>
  <script src="page.js"></script>
</body>
</html>
""",
        "page.js": """// The page: where you are (the Local API), and what main.js tells it.
const show = (id, text) => { document.getElementById(id).textContent = text; };

vc.api.get("/commander/location").then((here) => show("system", here.system || "Somewhere")).catch(() => {});
vc.storage.get("jumps").then((jumps) => show("jumps", String(jumps || 0)));
vc.on("message", (data) => { show("system", data.system); show("jumps", String(data.jumps)); });
""",
        "README.md": f"""# {name}

A Void Compass plugin. Change `main.js` (its background), `page.html` and `page.js` (its page), and `plugin.json`
(what it is and what it asks for). In Settings › Plugins, turn on **Reload when its files change** while you work.
""",
    }
