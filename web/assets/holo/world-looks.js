// What each kind of world looks like, by Elite's own name for it: its tint for the small ones in a row, and what worlds.js
// paints the big ones with. Nothing here draws anything.
//
// paint: low ground (or sea, or the dark bands), middle, high ground (or the pale bands), and the odd one out (frost, cloud,
// a storm). The numbers are how much of each there is: relief, craters, cracks, sea, cloud, caps, bands, shine.
export const LOOKS = {
  metal: {name: 'Metal rich', tint: '#b3aaa0', paint: ['#211f23', '#6a5d58', '#b7a28c', '#d8935a'], relief: 1.15, craters: .7, cracks: .55, shine: 1.6},
  hmc: {name: 'High metal content', tint: '#c08a5e', paint: ['#4a2f22', '#9a6a48', '#d9ae80', '#6b4a3c'], relief: 1.25, craters: .7, cracks: .3, shine: .25},
  rock: {name: 'Rocky', tint: '#b09a86', paint: ['#4b443e', '#8d7f72', '#cabda9', '#665a50'], relief: 1, craters: 1, cracks: .12, shine: .05},
  rockice: {name: 'Rocky ice', tint: '#a9bcc6', paint: ['#4b433d', '#83776c', '#b3a89c', '#e3f3fb'], relief: .9, craters: .7, cracks: .3, frost: .9, shine: .3},
  ice: {name: 'Icy', tint: '#cfe9f4', paint: ['#7fa6bd', '#bfdbe8', '#f1fbff', '#8a7f78'], relief: .45, craters: .45, cracks: 1, shine: .6},
  earth: {name: 'Earthlike', tint: '#63b98a', paint: ['#0d3f78', '#3d7a48', '#a89763', '#ffffff'], air: '#7db8ff', relief: .9, sea: .52, cloud: .55, caps: .86, shine: .7},
  water: {name: 'Water world', tint: '#4c9fe0', paint: ['#083a78', '#1c6fa8', '#5f8f6a', '#ffffff'], air: '#86c4ff', relief: .6, sea: .8, cloud: .6, caps: .93, shine: 1},
  ammonia: {name: 'Ammonia world', tint: '#cf9f52', paint: ['#5d3a1d', '#a8742f', '#dcb774', '#f4e2b8'], air: '#e6c27a', relief: .8, sea: .46, cloud: .46, shine: .3},
  watergiant: {name: 'Water giant', tint: '#9cc9e2', paint: ['#4f86ad', '#82b3d0', '#cde6f3', '#ffffff'], air: '#b6e0ff', bands: .45, storm: .2},
  gas1: {name: 'Class I gas giant', tint: '#dbb58b', paint: ['#7f5136', '#c2936a', '#ead0ac', '#c0492c'], air: '#f0cda0', bands: 1, storm: 1},
  gas2: {name: 'Class II gas giant', tint: '#cfd6da', paint: ['#74838f', '#adb9c1', '#dfe5e6', '#a98f78'], air: '#dfeaf2', bands: .75, storm: .6},
  gas3: {name: 'Class III gas giant', tint: '#4f7fd0', paint: ['#1f3f8f', '#3f6fc4', '#83abeb', '#d5e4ff'], air: '#78a8ff', bands: .35, storm: .25},
  gas4: {name: 'Class IV gas giant', tint: '#8f8a6c', paint: ['#33322a', '#7a7457', '#bdb287', '#d0783f'], air: '#b9ac7c', bands: .85, storm: .5},
  gas5: {name: 'Class V gas giant', tint: '#c98a86', paint: ['#4f2a33', '#a8666a', '#eac1ae', '#ff9d6a'], air: '#ffab86', bands: .8, storm: .4},
  gaswater: {name: 'Gas giant, water life', tint: '#86c3b4', paint: ['#2f6f72', '#6fb2a4', '#d9efdf', '#f7fbf2'], air: '#a6ead9', bands: .9, storm: .7},
  gasammonia: {name: 'Gas giant, ammonia life', tint: '#d99a4b', paint: ['#7c4520', '#cd8638', '#f3cf8a', '#7fa06a'], air: '#ffc777', bands: 1, storm: .8},
  helium: {name: 'Helium gas giant', tint: '#e0d6b4', paint: ['#95885f', '#c4b88f', '#e9e0c0', '#ffffff'], air: '#f2ead0', bands: .4, storm: .15},
};
// By Elite's PlanetClass. A class we've never met is drawn as plain rock.
const BY_CLASS = [[/^metal.rich/i, 'metal'], [/^high metal/i, 'hmc'], [/^rocky ice/i, 'rockice'], [/^rocky/i, 'rock'], [/^icy/i, 'ice'], [/^earth/i, 'earth'], [/^water giant/i, 'watergiant'], [/^water/i, 'water'], [/^ammonia/i, 'ammonia'],
  [/water.based life/i, 'gaswater'], [/ammonia.based life/i, 'gasammonia'], [/helium/i, 'helium'], [/class v\b/i, 'gas5'], [/class iv\b/i, 'gas4'], [/class iii\b/i, 'gas3'], [/class ii\b/i, 'gas2'], [/giant/i, 'gas1']];
export const lookOf = (planetClass) => BY_CLASS.find(([words]) => words.test(String(planetClass || '')))?.[1] || 'rock';
export const isGiant = (look) => Boolean(LOOKS[look]?.bands);
// The colour a thin atmosphere gives the edge of a world you can land on.
const AIR = [[/carbon dioxide/i, '#e6c7a2'], [/sulphur dioxide/i, '#dfc765'], [/ammonia/i, '#d3b777'], [/methane/i, '#8fcbe0'], [/neon/i, '#f0a06f'], [/argon/i, '#b793e6'], [/oxygen/i, '#8bbcff'], [/nitrogen/i, '#93b4ff'], [/water/i, '#aedaff'], [/helium/i, '#e6dcff'], [/silicate/i, '#ffb98a']];
export const airOf = (words) => words && !/^\s*(no(ne| atmosphere)?)?\s*$/i.test(words) ? AIR.find(([which]) => which.test(words))?.[1] || '#c9d6e0' : '';
// A world's own pattern, the same every time you see it.
export const seedOf = (name) => { let n = 7; for (const c of String(name || '')) n = (n * 31 + c.charCodeAt(0)) % 9973; return n / 9973 * 40; };
// A ring, by its class.
export const RINGS = {icy: ['#e8f4fb', '#9fb9c8'], rocky: ['#c9b59a', '#7f6f60'], metalrich: ['#b7a893', '#6d6156'], metallic: ['#9c9794', '#544f4c']};
export const ringOf = (kind) => RINGS[String(kind || '').toLowerCase().replace(/[^a-z]/g, '')] || RINGS.icy;
