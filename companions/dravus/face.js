// Magos Dravus Haeloch's face. It hears what's happening through vc.face.onState: {name, accent, mood, text, speaking};
// "text" is what he's saying now (empty once he's done). Drawn live in Three.js (face-3d.js); a flat picture if 3D can't
// start (or his sculpted parts can't be made).
const host = document.getElementById("face");
const talkTime = (text) => Math.max(1600, String(text || "").length * 62);

// The flat picture: his pointed hood, the great red optic, the three cyan ones and the grille, the optic lit as he speaks.
function flat() {
  host.innerHTML = `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
    <defs><radialGradient id="glow"><stop offset="0" stop-color="#ff8a70"/><stop offset="1" stop-color="#ff3a24" stop-opacity="0"/></radialGradient></defs>
    <path d="M100 14 C70 40 46 70 44 108 L30 190 L170 190 L156 108 C154 70 130 40 100 14 Z" fill="#7c1411"/>
    <path d="M100 44 C78 52 64 76 64 102 L72 160 L128 160 L136 102 C136 76 122 52 100 44 Z" fill="#c9b791"/>
    <path d="M100 52 C82 59 71 79 71 102 L78 160 L122 160 L129 102 C129 79 118 59 100 52 Z" fill="#100506"/>
    <ellipse cx="100" cy="106" rx="27" ry="33" fill="#24252b"/>
    <circle id="optic" cx="88" cy="98" r="15" fill="url(#glow)"/><circle cx="88" cy="98" r="8" fill="#ff3a24"/>
    <circle cx="112" cy="98" r="9" fill="#5a4426"/>
    <circle cx="109" cy="95" r="2.6" fill="#45e8ff"/><circle cx="115" cy="95" r="2.4" fill="#45e8ff"/><circle cx="112" cy="101" r="2.4" fill="#45e8ff"/>
    <rect x="90" y="112" width="20" height="20" rx="2" fill="#8a6a36"/>
    <g stroke="#15161a" stroke-width="2"><line x1="94" y1="115" x2="94" y2="129"/><line x1="98" y1="115" x2="98" y2="129"/>
      <line x1="102" y1="115" x2="102" y2="129"/><line x1="106" y1="115" x2="106" y2="129"/></g>
  </svg>`;
  const optic = host.querySelector("#optic");
  let talkingUntil = 0;
  vc.face.onState((state) => { if (state.text) talkingUntil = Date.now() + talkTime(state.text); });
  setInterval(() => {
    const on = Date.now() < talkingUntil;
    optic.setAttribute("r", on ? String(14 + 4 * Math.abs(Math.sin(Date.now() / 90))) : "14");
  }, 60);
}

import("./face-3d.js")
  .then((module) => module.start(host, (fn) => vc.face.onState(fn), talkTime))
  .catch((error) => { vc.error("Dravus's face didn't start in 3D:", error); flat(); });
