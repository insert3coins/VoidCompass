// How a kind of life is marked wherever it's named (6.0.1): the colour it comes in, and whether your Codex has it yet. Apart
// from life-models.js, so a list of names never waits for every plant to load.
// The colours, as the Codex names them.
export const COLOURS = {
  Lime: '#b5e34f', Green: '#5fce7a', Emerald: '#35c98a', Teal: '#33b5ab', Turquoise: '#43d6cc', Aquamarine: '#86e8d2', Cyan: '#5bdcf2', Blue: '#5a9bf5',
  Cobalt: '#4c7df0', Indigo: '#7c79f2', Amethyst: '#a97eea', Mauve: '#c8a2e2', Mulberry: '#c9558f', Magenta: '#e45cc6', Maroon: '#b84d52', Red: '#f0605a',
  Orange: '#f79b45', Ocher: '#d19b46', Gold: '#f2c654', Yellow: '#f3e26b', Sage: '#a3c08d', Grey: '#b7bfc7', White: '#f1f5f8', Peach: '#f7b899',
};
// And what each of these really looks like: its name says it in Latin, or not at all.
const OWN = {
  'roseum brain tree': '#d9568c', 'gypseeum brain tree': '#b9d3a4', 'ostrinum brain tree': '#a58fb8', 'viride brain tree': '#9db07f',
  'lividum brain tree': '#6fae83', 'aureum brain tree': '#f0b04e', 'puniceum brain tree': '#f2a3c4', 'lindigoticum brain tree': '#c3b4dc',
  'luteolum anemone': '#f0a24a', 'croceum anemone': '#e08a3c', 'puniceum anemone': '#8a86ac', 'roseum anemone': '#e0644a',
  'rubeum bioluminescent anemone': '#3fb6a8', 'prasinum bioluminescent anemone': '#c9bd63', 'roseum bioluminescent anemone': '#e8b7a6', 'blatteum bioluminescent anemone': '#c25a56',
  'blatteum sinuous tubers': '#e0568f', 'caeruleum sinuous tubers': '#6f86e8', 'lindigoticum sinuous tubers': '#b79be0', 'roseum sinuous tubers': '#e88aa6',
  'prasinum sinuous tubers': '#7fbf7a', 'albidum sinuous tubers': '#e9e6df', 'violaceum sinuous tubers': '#a77ae0', 'viride sinuous tubers': '#9cc069',
  'bark mounds': '#b0706a', 'crystalline shards': '#b7bfc7', 'amphora plant': '#d9b93a', 'radicoida unica': '#bf8a70',
  'common thargoid barnacle': '#9dc46b', 'large thargoid barnacle': '#9dc46b', 'thargoid barnacle': '#9dc46b',
};
// "Anemone Prasinum Bioluminescent" is the Codex's "Prasinum Bioluminescent Anemone": the same words, whatever their order.
const words = (name) => String(name || '').toLowerCase().split(' - ')[0].match(/[a-z]+/g)?.map((one) => one.replace(/s$/, '')).sort().join(' ') || '';
const BY_WORDS = Object.fromEntries(Object.entries(OWN).map(([name, colour]) => [words(name), colour]));
// "Stratum Tectonicas - Lime", or a name with no colour in it: null when that isn't known.
export const colourOf = (name) => COLOURS[/ - (\w+)/.exec(String(name || ''))?.[1]] || BY_WORDS[words(name)] || null;

// The Codex flags, as the Survey overlay has always drawn them: filled for what your Codex has never had, an outline for what it hasn't
// from this region, and a quiet tick for what it has. Nothing when that isn't known, or they're switched off.
export const FLAGS = {new: 'New to your Codex', region: 'New in this region', logged: 'In your Codex'};
export const flag = (how) => !FLAGS[how] ? '' : `<svg class="flag ${how}" viewBox="0 0 10 12" role="img" aria-label="${FLAGS[how]}">${how === 'logged' ? '<path d="M1.2 6.6 4 9.4 9 2.6"/>' : '<path d="M1.5 .5V11.5"/><path d="M2.2 1.2 9 3.9 2.2 6.6Z"/>'}</svg>`;
