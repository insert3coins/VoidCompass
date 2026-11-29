// A plugin's main.js runs in the background while the plugin is on. `vc` is the SDK
// (PLUGINS.md beside Void Compass lists all of it).

vc.feed("Hello from a plugin. Your jumps show on its page.", {tag: "HELLO"});

vc.on("FSDJump", (jump) => {
  // Every journal event arrives as the game wrote it (the events plugin.json asks for).
  vc.log(`Jumped to ${jump.StarSystem}: ${Number(jump.JumpDist || 0).toFixed(2)} ly`);
  // Tell the plugin's page, if it's open: it hears "message".
  vc.send({system: jump.StarSystem, ly: jump.JumpDist});
});
