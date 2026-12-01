// The Void Compass plugin SDK (sdk 1, 5.8.7), for your editor: put this file beside your plugin (or reference it
// with /// <reference path="vc.d.ts" />) and `vc` autocompletes. PLUGINS.md beside Void Compass is the guide.

type Json = null | boolean | number | string | Json[] | {[key: string]: Json};

interface VcInfo {
  id: string; name: string; version: string; sdk: number; app: string;
  permissions: string[]; theme: {palette?: Record<string, string>; skin?: string}; main: string;
  overlays: {id: string; title: string; width: number; height: number}[];
}

interface VcNote { id?: string; system: string; body?: string; text: string; label?: string; coords?: [number, number, number]; }
interface VcCue { id?: string; title: string; detail?: string; score?: number; minutes?: number; severity?: "info" | "warn"; body?: string; }
interface VcFile { name: string; bytes: number; modified: string; }
/** A crewmate's own display in a page, as their overlay draws them. */
declare module "/__void/crew-display.js" {
  export function createCrewDisplay(host: HTMLElement, options?: {reducedMotion?: boolean}): Promise<{
    readonly shown: string;
    readonly canvas: HTMLCanvasElement | null;
    show(identity: string): void;
    state(state: "idle" | "speaking" | "listening" | "working" | "alert", level?: number): void;
    destroy(): void;
  }>;
}
interface VcTrack { id: string; title: string; artist: string; album: string; duration: number; missing?: boolean; }

interface Vc {
  readonly sdk: 1;
  /** "main" (main.js, a Worker), "page", "overlay", "panel" or "face". */
  readonly role: "main" | "page" | "overlay" | "panel" | "face";
  readonly overlayId: string;
  readonly ready: Promise<VcInfo>;
  info?: VcInfo;

  /** Journal events by name ("FSDJump"), "journal", "status", "exploration", "thought", "cargo", "navroute", "market",
   *  "shiplocker", "feed", "overlay", "voice", "music", "message", "settings", "model", "commander", "talk", "command",
   *  "hotkey", "stream". Returns a function that stops listening. */
  on(name: string, handler: (data: any, event?: any) => void): () => void;
  off(name: string, handler: (data: any, event?: any) => void): void;
  call(method: string, args?: Record<string, Json>): Promise<any>;

  /** The whole Local API (API.md), without /api/v1: GET needs "read", its actions "control". */
  api: { get(path: string, query?: Record<string, string | number>): Promise<any>; post(path: string, body?: Record<string, Json>): Promise<any>; };
  /** Its own data, for each commander (1 MB in all). */
  storage: { get(key: string): Promise<any>; set(key: string, value: Json): Promise<boolean>; remove(key: string): Promise<boolean>; };
  /** The settings its plugin.json declares, as the commander chose them. */
  settings: { get(): Promise<Record<string, any>>; set(key: string, value: Json): Promise<any>; };
  /** Words for the companion on watch ("speak"): a line, or lines for each crewmate by id ("watcher", "aster", "axiom",
   *  "meridian", "lyra", "nova"...) with "any" for the rest; one of whoever's on watch is picked. */
  say(text: string | Record<string, string | string[]>, options?: {speak?: boolean; heading?: string}): Promise<any>;
  /** Read aloud for its page (a film's narration, say) in a crewmate's own voice: `as` names them ("aster"), or whoever is
   *  on watch reads it. Nothing shows on the overlay. `spoken` is false when that voice is off or hushed; the "voice"
   *  event (with "read") says when it has finished ("speak"). */
  narrate(text: string, options?: {as?: string; audio?: false}): Promise<{spoken: boolean; voice: string | null}>;
  /** The same line made in that crewmate's voice as a WAV, for its page to play or record (a film): null when their
   *  voice isn't downloaded. Nothing is said aloud. */
  narrate(text: string, options: {as?: string; audio: true}): Promise<{audio: Blob | null; voice: string}>;
  notify(title: string, text?: string, options?: {severity?: "info" | "warn" | "error"; seconds?: number}): Promise<any>;
  feed(text: string, options?: {tag?: string; severity?: string}): Promise<any>;
  overlay: { update(model: Json, id?: string): Promise<boolean>; clear(id?: string): Promise<boolean>; onModel(handler: (model: any, message?: any) => void): () => void; };
  companion: { say(text: string, options?: {aloud?: boolean; mood?: string}): Promise<boolean>; reply(text: string, options?: {aloud?: boolean; mood?: string}): Promise<boolean>; onWatch(): Promise<boolean>; };
  /** Its face page's state: `familiar` is true while the companion's familiar (a second voice) is the one speaking. */
  face: { onState(handler: (state: {name: string; accent: string; mood: string; text: string; speaking: boolean; familiar: boolean}) => void): () => void; };
  send(data: Json): Promise<boolean>;
  /** Copies text, or a picture (a PNG Blob), from a button press on its page ("clipboard"). */
  copy(text: string | Blob): Promise<boolean>;

  /** Everything you could do on the command deck ("control"), what each page shows ("read"). */
  deck: {
    command(page: string, operation: string, payload?: Record<string, Json>): Promise<boolean>;
    action(action: string, payload?: Record<string, Json>): Promise<boolean>;
    data(page?: string): Promise<any>;
    show(page: string): Promise<boolean>;
    /** A postcard or a screenshot, small, as its album shows it (its id from vc.deck.data("postcards") or "screenshots"). */
    picture(kind: "postcard" | "postcard-full" | "screenshot", id: string): Promise<Blob>;
    /** Every page, operation and action it can send, with their payload keys (deck-commands.json). */
    commands(): Promise<any>;
  };
  /** Void Compass's settings: keys read as "<hidden>" ("settings"). */
  config: { get(keys?: string[]): Promise<Record<string, any>>; set(values: Record<string, Json>): Promise<{changed: string[]; refused: Record<string, string>}>; };
  /** Its own files, for each commander (8 MB each, 64 MB in all) ("storage"). */
  files: {
    write(name: string, data: string | Json | Uint8Array | ArrayBuffer | Blob): Promise<{name: string; bytes: number}>;
    read(name: string, options?: {binary?: false}): Promise<string>;
    read(name: string, options: {binary: true}): Promise<Uint8Array>;
    readJSON(name: string): Promise<any>;
    list(): Promise<{files: VcFile[]; bytes: number; max: number}>;
    remove(name: string): Promise<boolean>;
    /** Something it made for you (a card, a picture, a video, up to 512 MB), kept without asking where: in
     *  plugins/<id>/saved/<commander>/. A name already there gets " (2)". `folder` is where, to tell you. */
    save(name: string, data: Blob | Uint8Array | ArrayBuffer | string): Promise<{name: string; folder: string; bytes: number}>;
  };
  /** Its cache: what it worked out, kept beside Void Compass from one run to the next, for every commander (no
   *  permission). Up to 64 MB a thing, 256 MB in all, the one used longest ago going first. Names: letters, numbers, _ . - */
  cache: {
    get(name: string): Promise<ArrayBuffer | null>;
    set(name: string, data: Blob | Uint8Array | ArrayBuffer | string): Promise<{name: string; bytes: number}>;
    remove(name: string): Promise<boolean>;
  };
  /** Added to Void Compass's own pages, overlays and TALK ("extend"). */
  places: { note(note: VcNote): Promise<VcNote>; set(notes: VcNote[]): Promise<number>; clear(id?: string): Promise<number>; list(): Promise<VcNote[]>; };
  cues: { add(cue: VcCue): Promise<boolean>; clear(id?: string): Promise<number>; };
  talk: { reply(text: string, options?: {aloud?: boolean; heading?: string}): Promise<boolean>; };
  stream: { reply(ask: string | {ask: string}, text: string): Promise<boolean>; };
  /** A .mp3, .ogg or .wav in the plugin, or a sound it made (WAV, MP3 or OGG bytes) ("notify"). stop() stops them. */
  sound: {
    play(sound: string | Uint8Array | ArrayBuffer | Blob, options?: {volume?: number; type?: string}): Promise<boolean>;
    stop(): Promise<boolean>;
  };
  /** Your music library, for its own pages to play (a film's music, say) ("music"). No file paths: a track is its id. */
  music: {
    library(): Promise<{tracks: VcTrack[]; playlists: any[]}>;
    /** A track's audio (its own file: MP3, FLAC, OGG, WAV...), to decode and play in the page. */
    track(id: string): Promise<Blob>;
  };
  /** The galaxy as Void Compass looks it up ("read"). */
  galaxy: {
    system(name: string): Promise<any>; bodies(name: string): Promise<any>; traffic(name: string): Promise<any>;
    position(name: string): Promise<{system: string; position: [number, number, number]} | any>;
    stations(name: string, service: string, options?: {size?: number}): Promise<{stations: any[]}>;
    /** The galaxy's region (the Codex's) at a position, or at each of up to 2000 positions; null outside them. */
    region(position: [number, number, number]): Promise<{id: number; name: string} | null>;
    region(positions: [number, number, number][]): Promise<({id: number; name: string} | null)[]>;
  };
  log(...parts: any[]): Promise<void>;
  warn(...parts: any[]): Promise<void>;
  error(...parts: any[]): Promise<void>;
}

declare const vc: Vc;
