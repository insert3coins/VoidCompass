# Void Compass Local API

Void Compass can talk to your own tools. A script, a Stream Deck button, an OBS scene, a Discord bot or a home-made overlay can ask Void Compass what is happening in your game, and tell it to do things: show or hide overlays, put a thought in your companion's head (the Watcher, Aster, Axiom or Meridian), speak through its voice, switch the theme, change track.

Everything is plain HTTP and JSON, so any language works, and there's no key to look after. The API lives at:

```http
http://127.0.0.1:7380/api/v1
```

> The API is version 1. Within version 1, fields and endpoints are added, never renamed or changed in meaning, so what you build keeps working. One goes only when the feature it reads leaves Void Compass, and the release notes say so: in 5.8.7, Void Wrapped (`/api/v1/wrapped`) and the Constellation page became example plugins.

<!-- group: Start here -->

## Quick start

Three steps, and under a minute.

1. In Void Compass, open **Settings › Integrations › Local API** and switch **Local API** on.
2. Settings says **LISTENING**. That's all the setup there is.
3. Ask Void Compass who you are:

**Windows PowerShell**

```powershell
Invoke-RestMethod http://127.0.0.1:7380/api/v1/commander
```

**curl** (built into Windows 10 and later)

```bat
curl http://127.0.0.1:7380/api/v1/commander
```

**Python** (`pip install requests`)

```python
import requests

API = "http://127.0.0.1:7380/api/v1"

me = requests.get(f"{API}/commander").json()
print(me["name"], "is in", me["location"]["system"])
```

**JavaScript** (a page on this PC, or an OBS browser source)

```javascript
const API = "http://127.0.0.1:7380/api/v1";

const me = await (await fetch(`${API}/commander`)).json();
console.log(me.name, "is in", me.location.system);
```

**In a web browser**, just to look: open `http://127.0.0.1:7380/api/v1/commander`. Or press **TRY** on any endpoint in these docs.

This page itself is served by the API: `http://127.0.0.1:7380/api/v1/docs` (the **API DOCS** button in Settings opens it).

## The basics

How the API behaves: who it answers, what it sends back, and what it never sends.

### No key needed

The API answers without a password. It never talks to the internet itself, your keys and secrets are never in its answers, and out of the box it only answers this PC. That keeps it simple: a script, a Stream Deck button or an OBS source just calls it.

Web browsers are the one thing to be careful with, because any website you visit could try to call `127.0.0.1` too. So the API only answers web pages that live on this PC:

| Page | Answered? |
|---|---|
| A file on this PC, opened in a browser | Yes |
| An OBS browser source with **Local file** ticked | Yes |
| A page served from `localhost` or `127.0.0.1` (your own dev server) | Yes |
| These docs | Yes |
| Any website on the internet | No: it can't read anything or change anything |

Programs (scripts, bots, Stream Deck, curl) aren't web pages, so they're always answered.

### Reading and controlling

Reading (every `GET`) is always allowed. Changing things (every `POST`) needs **Allow control**, which is on unless you switch it off. With it off, the API is read-only and every `POST` answers `403`.

### This PC, or your network

Out of the box the API only answers programs on this PC. Switch on **Allow other devices** to reach it from a phone, a tablet or a second PC on your network: use your PC's address instead of `127.0.0.1`, for example `http://192.168.1.20:7380/api/v1`. Windows may ask whether to let Void Compass through the firewall.

With no key, anything on your network can then use the API, so only do this on a network you trust (your home, not a café or a LAN party).

### Sending data

`POST` requests take a JSON body, with `Content-Type: application/json`. Requests without a body are fine where nothing needs saying (for example `POST /overlays/hide-all`).

### Answers and errors

Answers are JSON. When something goes wrong you get an HTTP status and a message:

```json
{"error": {"status": 409, "message": "The voice is off or not downloaded yet (companion page › SETUP)"}}
```

| Status | Means |
|---|---|
| 200 | Done; the answer is in the body |
| 400 | Something in the request is missing or wrong; the message says what |
| 403 | Not allowed: control is off, the call came from another device, a website tried to call it, or that page isn't shared |
| 404 | No such endpoint, page or overlay |
| 405 | Wrong method (a `GET` where a `POST` is needed, or the other way round) |
| 409 | Can't do it right now: the feature is switched off (the message says where to switch it on), or the BGS record isn't open yet |
| 413 | The request body is too big (64 KB at most) |
| 429 | Too many open event streams (16 at most) |
| 503 | Void Compass is closing, or the command deck isn't running |
| 504 | Void Compass was busy for 8 seconds; try again |

### Secrets stay home

Your EDSM, Inara and Raven Colonial keys, Discord webhooks and other secrets are never sent. Anything named like a key, token, webhook, secret or password reads `<hidden>`, and the Settings page isn't shared at all.

## Windows PowerShell

Every Windows PC has PowerShell, so these scripts need nothing installed: no Python, no libraries. They work in Windows PowerShell (built in) and PowerShell 7 alike.

**Running a script**

1. Paste the script into Notepad and save it with a `.ps1` ending, for example `Documents\VoidCompass\explore-popups.ps1`.
2. Right-click the file and choose **Run with PowerShell**. A window opens and the script runs until you close it.
3. If Windows says running scripts is disabled, run it this way instead (from **Start › Windows PowerShell**): `powershell -ExecutionPolicy Bypass -File "$HOME\Documents\VoidCompass\explore-popups.ps1"`. That allows this one script, this once.

To start one with Windows, put a shortcut to that command in `shell:startup` (type it in the Run box, Win+R). On a Stream Deck, use **System › Open** with the same command.

**Example: watch everything happen** (PowerShell)

```powershell
$api = "http://127.0.0.1:7380/api/v1"
$seq = 0
while ($true) {
  try {
    $answer = Invoke-RestMethod "$api/events?since=$seq&wait=25&types=journal,exploration,thought" -TimeoutSec 40
  } catch {
    Start-Sleep -Seconds 5   # Void Compass isn't running yet
    continue
  }
  $seq = $answer.seq
  foreach ($item in $answer.events) {
    $what = switch ($item.type) {
      "journal"     { $item.data.event }
      "exploration" { "$($item.data.kind): $($item.data.body)" }
      default       { $item.data.text }
    }
    "{0:HH:mm:ss}  {1,-12} {2}" -f (Get-Date), $item.type, $what
  }
}
```

A live log of the journal, the Watcher's thoughts and Void Compass's own `exploration` events, one line each. Handy for finding the event names to use in your own scripts.

**Example: exploration pop-ups in your cockpit** (PowerShell)

```powershell
$api = "http://127.0.0.1:7380/api/v1"

function Show-Popup($title, $message) {
  $json = @{ title = $title; message = $message; severity = "success"; seconds = 10 } | ConvertTo-Json
  Invoke-RestMethod -Method Post "$api/overlays/notify" -ContentType "application/json; charset=utf-8" `
    -Body ([Text.Encoding]::UTF8.GetBytes($json)) | Out-Null
}

$seq = 0
while ($true) {
  try {
    $answer = Invoke-RestMethod "$api/events?since=$seq&wait=25&types=exploration" -TimeoutSec 40
  } catch {
    Start-Sleep -Seconds 5
    continue
  }
  $first = $seq -eq 0
  $seq = $answer.seq
  if ($first) { continue }   # start from now
  foreach ($item in $answer.events) {
    $d = $item.data
    if ($d.kind -eq "first_discovery") {
      $value = "{0:N0}" -f $d.value
      Show-Popup "FIRST DISCOVERY" "$($d.body), $($d.class): $value cr"
    } elseif ($d.kind -eq "bio_analysed" -and $null -ne $d.estimated_value) {
      $value = "{0:N0}" -f $d.estimated_value
      Show-Popup "SPECIES ANALYSED" "$($d.species): $value cr"
    } elseif ($d.kind -eq "first_footfall") {
      Show-Popup "FIRST FOOTFALL" "Nobody has walked $($d.body) before you."
    }
  }
}
```

Each first discovery, organic and first footfall pops up over the game with its value. It needs **Allow control** on and the Cockpit Notifications overlay switched on.

**Example: tonight's exploration earnings** (PowerShell)

```powershell
$api = "http://127.0.0.1:7380/api/v1"
$total = 0
$seq = 0
while ($true) {
  try {
    $answer = Invoke-RestMethod "$api/events?since=$seq&wait=25&types=exploration" -TimeoutSec 40
  } catch {
    Start-Sleep -Seconds 5
    continue
  }
  $first = $seq -eq 0
  $seq = $answer.seq
  if ($first) { continue }
  foreach ($item in $answer.events) {
    $d = $item.data
    $value = if ($d.kind -eq "bio_analysed") { $d.estimated_value } else { $d.value }
    if ($value) {
      $total += $value
      $line = "{0:N0} cr held: {1}" -f $total, $d.body
      Set-Content "$HOME\Documents\earnings.txt" $line
      $line
    }
  }
}
```

A running total of what tonight's first discoveries and organics are worth, written to `earnings.txt` for an OBS **Text (GDI+)** source (tick **Read from file**). The total is unsold data: what you'll collect at Universal Cartographics and Vista Genomics.

**More PowerShell in these docs**

- Your system and music as text files for OBS: [OBS Studio](#obs-studio)
- A Discord feed of jumps, discoveries, organics and footfalls: [Discord](#discord)
- BGS tick reports and danger alerts for a squadron: [BGS for your squadron](#bgs-for-your-squadron)
- Your tracked factions, and this tick's report to the clipboard: [BGS](#bgs)
- Hide every overlay from a Stream Deck key: [Overlays](#overlays)
- Talking reminders through the Watcher's voice: [Voice](#voice)
- A warning when you're carrying too much unsold data: [Exploration](#exploration)
- "Next system", "remember this place" and "tick off the next waypoint" on Stream Deck keys: [Route and waypoints](#route-and-waypoints)
- A Captain's log note, and a time capsule, from a key: [Captain's log](#captain-s-log), [Time capsules](#time-capsules)
- One key to start and end a mining run: [Mining, combat and engineering](#mining-combat-and-engineering)
- Today's trading profit: [Trading and colonisation](#trading-and-colonisation)

## OBS Studio

Put your game on your stream, live, or let the game run OBS for you. Three ways, from the simplest to the most powerful. All of them work with OBS Studio 28 and later.

| Way | What you get | What you need |
|---|---|---|
| Browser source | Live widgets: your system, the Watcher's thoughts, now playing, a session tally. Styled however you like | A small `.html` file (below) |
| Text source from a file | Plain text that OBS reads from a file and keeps up to date | A PowerShell window left running |
| obs-websocket | The game drives OBS: scenes change as you dock, land and jump, replays save themselves | Python, and obs-websocket switched on in OBS |

### Browser source widgets

Save one of these as an `.html` file anywhere, for example `Documents\OBS\system.html`. In OBS: **Sources › + › Browser**, tick **Local file**, pick the file and set the size (800 × 200 is plenty). The background is see-through, it updates the moment something happens, and it reconnects by itself whenever Void Compass restarts.

**System and thoughts**

```html
<!doctype html>
<meta charset="utf-8">
<style>
  body { margin: 0; font: 600 28px "Segoe UI", sans-serif; color: #d8e6ee; text-shadow: 0 0 4px #000; }
  #system::before { content: "CMDR IN "; color: #ff8a3d; font-size: 18px; letter-spacing: .1em; }
  #thought { color: #00d1ff; font-style: italic; }
</style>
<div id="system"></div>
<div id="thought"></div>
<script>
  const API = "http://127.0.0.1:7380/api/v1";
  const show = (id, text) => { document.getElementById(id).textContent = text; };

  fetch(`${API}/commander/location`).then((r) => r.json()).then((here) => show("system", here.system));

  const stream = new EventSource(`${API}/events/stream?types=journal,thought&event=FSDJump,Location,CarrierJump`);
  stream.addEventListener("journal", (message) => show("system", JSON.parse(message.data).data.StarSystem));
  stream.addEventListener("thought", (message) => show("thought", JSON.parse(message.data).data.text));
</script>
```

**Now playing**

```html
<!doctype html>
<meta charset="utf-8">
<style>
  body { margin: 0; font: 600 24px "Segoe UI", sans-serif; color: #fff; text-shadow: 0 0 4px #000; }
  #card { display: inline-block; padding: 10px 18px; border-left: 4px solid #00d1ff;
          background: rgba(7, 11, 16, .7); transition: opacity .5s; }
  #card.off { opacity: 0; }
  small { display: block; color: #91a8b7; font-size: 16px; }
</style>
<div id="card" class="off"><span id="title"></span><small id="artist"></small></div>
<script>
  const API = "http://127.0.0.1:7380/api/v1";
  const card = document.getElementById("card");
  const show = (playing, title, artist) => {
    document.getElementById("title").textContent = title || "";
    document.getElementById("artist").textContent = artist || "";
    card.classList.toggle("off", !playing || !title);
  };

  fetch(`${API}/music`).then((r) => r.json()).then((m) => show(m.playing, m.track?.title, m.track?.artist));
  new EventSource(`${API}/events/stream?types=music`).addEventListener("music", (message) => {
    const m = JSON.parse(message.data).data;
    show(m.playing, m.title, m.artist);
  });
</script>
```

**Session tally**

```html
<!doctype html>
<meta charset="utf-8">
<style>
  body { margin: 0; font: 600 22px "Segoe UI", sans-serif; color: #fff; text-shadow: 0 0 4px #000; }
  b { color: #00d1ff; font-size: 30px; margin-right: 4px; }
  span { margin-right: 22px; }
</style>
<span><b id="jumps">0</b> jumps</span><span><b id="ly">0</b> ly</span><span><b id="scans">0</b> bodies scanned</span>
<script>
  const API = "http://127.0.0.1:7380/api/v1";
  const tally = { jumps: 0, ly: 0, scans: 0 };

  new EventSource(`${API}/events/stream?types=journal&event=FSDJump,Scan`).addEventListener("journal", (message) => {
    const e = JSON.parse(message.data).data;
    if (e.event === "FSDJump") { tally.jumps += 1; tally.ly += e.JumpDist || 0; }
    if (e.event === "Scan" && e.ScanType !== "NavBeaconDetail") tally.scans += 1;
    for (const [id, value] of Object.entries(tally)) {
      document.getElementById(id).textContent = Math.round(value).toLocaleString();
    }
  });
</script>
```

The session tally counts from when its source loads: right-click it and choose **Refresh** to start a new one.

Try a widget in your normal browser first: open the file, and if nothing shows, press F12 and the console says why. A widget must stay a file on this PC (or be served from `localhost`): the API doesn't answer web pages from the internet.

The cockpit overlays can go on stream just as they are, too: add a **Window Capture** and pick the overlay's window from the list.

### Text source from a file

OBS's **Text (GDI+)** source can read its words from a file. Leave this running in a PowerShell window and it keeps two files up to date: where you are, and what's playing.

**Example: system and music as text files** (PowerShell)

```powershell
$api = "http://127.0.0.1:7380/api/v1"
$folder = "$HOME\Documents\OBS"
New-Item -ItemType Directory -Force $folder | Out-Null
while ($true) {
  try {
    $here = Invoke-RestMethod "$api/commander/location"
    Set-Content "$folder\system.txt" $here.system
    $music = Invoke-RestMethod "$api/music"
    $song = if ($music.playing -and $music.track) { "$($music.track.title) - $($music.track.artist)" } else { "" }
    Set-Content "$folder\music.txt" $song
  } catch { }
  Start-Sleep 5
}
```

In OBS: **Sources › + › Text (GDI+)**, tick **Read from file**, and pick `system.txt` (or `music.txt`).

### Let the game drive OBS

OBS has a remote control built in, obs-websocket. Switch it on in OBS under **Tools › WebSocket Server Settings**: tick **Enable WebSocket server**, and copy the password from **Show Connect Info**. Then this script listens to Void Compass and runs OBS for you:

- Scenes change as you dock, launch, land, lift off and jump.
- A text source called `System` follows you from system to system.
- The replay buffer saves the moment you die, or find something new for the Codex.

**Example: the game runs your scenes** (Python, `pip install obsws-python requests`)

```python
import time

import obsws_python as obs
import requests

API = "http://127.0.0.1:7380/api/v1"
OBS = obs.ReqClient(host="localhost", port=4455, password="YOUR_OBS_PASSWORD")

# Journal event -> your scene's name in OBS. Leave out any you don't have.
SCENES = {
    "Docked": "Station",
    "Undocked": "Flight",
    "Touchdown": "Surface",
    "Liftoff": "Flight",
    "StartJump": "Hyperspace",
    "FSDJump": "Flight",
}
TEXT_SOURCE = "System"
WATCH = ",".join([*SCENES, "Location", "Died", "CodexEntry"])


def act(event):
    name = event["event"]
    if name == "StartJump" and event.get("JumpType") != "Hyperspace":
        return  # into supercruise, not a jump
    if name in SCENES:
        OBS.set_current_program_scene(SCENES[name])
    if name in ("FSDJump", "Location"):
        OBS.set_input_settings(TEXT_SOURCE, {"text": event["StarSystem"]}, True)
    if name == "Died" or (name == "CodexEntry" and event.get("IsNewEntry")):
        OBS.save_replay_buffer()  # needs the replay buffer started in OBS


seq = 0
while True:
    try:
        answer = requests.get(f"{API}/events", timeout=40, params={
            "since": seq, "types": "journal", "event": WATCH, "wait": 25}).json()
    except requests.RequestException:
        time.sleep(5)  # Void Compass isn't running yet
        continue
    first = seq == 0
    seq = answer["seq"]
    if first:
        continue  # start from now, not from what happened before
    for item in answer["events"]:
        try:
            act(item["data"])
        except Exception as error:
            print(item["data"]["event"], "-", error)
```

Run it with `python obs-pilot.py` while you stream. If a scene or the text source doesn't exist, it says so and carries on.

## Discord

Bring your game into your Discord server, or let your server talk to the Watcher. Both run on your own PC beside Void Compass. The API never talks to Discord itself; your script does.

| Way | What you get | What you need |
|---|---|---|
| Webhook | A channel that posts as things happen: jumps, first discoveries, docking, deaths, the Watcher's thoughts | A webhook link from the channel's settings, and Python |
| Bot | Slash commands in your server (`/where`, `/ship`, `/status`, `/watcher`, and `/say` to give the Watcher a thought, spoken if its voice is on), plus a live feed to a channel | A bot from the Discord Developer Portal, and Python |
| Squadron BGS | A report of your work each tick, danger alerts for your tracked factions, and a `/bgs` command | The webhook or the bot, and factions tracked on the BGS page |

> Whatever you post, everyone who can read that channel sees: where you are, where you're going. Keep the feed in a channel for people you trust.

### Webhook: your game, posted

A webhook only posts, so there's nothing to log in to. The feed below posts, under your commander's name:

- your jumps;
- first discoveries, with what the body is worth to Universal Cartographics;
- organics you've analysed, with what Vista Genomics will pay (five times over on a first-footfall body);
- first footfalls;
- docking and the odd lost ship.

The Watcher's thoughts go out under its own name, **The Watcher**.

1. In Discord, open the channel's settings: **Edit Channel › Integrations › Webhooks › New Webhook**, then **Copy Webhook URL**.
2. Pick Python or Windows PowerShell below (PowerShell is built into Windows: nothing to install). Paste your webhook link into the script.
3. Save and run it, and leave it running while you play:
   - Python: save as `discord-feed.py`, then `pip install requests` and `python discord-feed.py`.
   - PowerShell: save as `discord-feed.ps1`, then right-click it and **Run with PowerShell** (or `powershell -ExecutionPolicy Bypass -File discord-feed.ps1`).

**Python** (`pip install requests`)

```python
import time

import requests

API = "http://127.0.0.1:7380/api/v1"
WEBHOOK = "https://discord.com/api/webhooks/..."


def commander():
    """The commander flying now, as Void Compass knows them."""
    try:
        return requests.get(f"{API}/commander", timeout=10).json().get("name") or "Unknown"
    except requests.RequestException:
        return "Unknown"


def credits(value):
    return f"{value:,} cr" if value is not None else "value unknown"


def words(item, cmdr):
    """(who posts it, what it says) for one event, or None to post nothing."""
    data = item["data"]
    who = f"CMDR {cmdr}"
    if item["type"] == "thought":
        return "The Watcher", f'*{data["text"]}*'
    if item["type"] == "exploration":
        who = f'CMDR {data["commander"] or cmdr}'
        if data["kind"] == "first_discovery":
            return who, f'**{who}** made a first discovery: **{data["body"]}**, {data["class"]} ({credits(data["value"])})'
        if data["kind"] == "bio_analysed":
            bonus = ", first logged" if data["first_logged_bonus"] else ""
            return who, f'**{who}** analysed **{data["species"]}** on {data["body"]} ({credits(data["estimated_value"])}{bonus})'
        if data["kind"] == "first_footfall":
            return who, f'**{who}** took the first footfall on **{data["body"]}**'
        return None
    event = data.get("event")
    if event == "FSDJump":
        return who, f'**{who}** jumped {data.get("JumpDist", 0):.1f} ly to **{data["StarSystem"]}**'
    if event == "Docked":
        return who, f'**{who}** docked at **{data["StationName"]}** in {data.get("StarSystem", "")}'
    if event == "Died":
        return who, f"**{who}** lost their ship. Rebuy time."
    return None


cmdr = commander()
seq = 0
while True:
    try:
        answer = requests.get(f"{API}/events", timeout=40, params={
            "since": seq, "types": "journal,exploration,thought", "wait": 25,
            "event": "FSDJump,Docked,Died,LoadGame,Commander"}).json()
    except requests.RequestException:
        time.sleep(5)  # Void Compass isn't running yet
        continue
    first = seq == 0
    seq = answer["seq"]
    if first:
        cmdr = commander()
        continue  # start from now, not from what happened before
    for item in answer["events"]:
        data = item["data"]
        if data.get("event") in ("LoadGame", "Commander"):
            # Logged in, or switched to another commander: post under their name.
            cmdr = data.get("Commander") or data.get("Name") or cmdr
            continue
        post = words(item, cmdr)
        if post:
            author, text = post
            requests.post(WEBHOOK, timeout=10, json={
                "content": text, "username": author, "allowed_mentions": {"parse": []}})
            time.sleep(1)  # Discord lets a webhook post a few times a second at most
```

**Windows PowerShell** (built into Windows)

```powershell
$api = "http://127.0.0.1:7380/api/v1"
$webhook = "https://discord.com/api/webhooks/..."

function Send-Discord($author, $text) {
  $json = @{ content = $text; username = $author; allowed_mentions = @{ parse = @() } } | ConvertTo-Json -Compress
  # Sent as UTF-8 bytes, so names with accents arrive intact.
  Invoke-RestMethod -Method Post -Uri $webhook -ContentType "application/json; charset=utf-8" `
    -Body ([Text.Encoding]::UTF8.GetBytes($json)) | Out-Null
  Start-Sleep -Seconds 1   # Discord lets a webhook post a few times a second at most
}

function Get-Commander {
  try { (Invoke-RestMethod "$api/commander" -TimeoutSec 10).name } catch { "Unknown" }
}

function Format-Credits($value) {
  if ($null -eq $value) { "value unknown" } else { "{0:N0} cr" -f $value }
}

$cmdr = Get-Commander
$seq = 0
while ($true) {
  try {
    $answer = Invoke-RestMethod -TimeoutSec 40 -Uri ("$api/events?since=$seq&wait=25" +
      "&types=journal,exploration,thought&event=FSDJump,Docked,Died,LoadGame,Commander")
  } catch {
    Start-Sleep -Seconds 5   # Void Compass isn't running yet
    continue
  }
  $first = $seq -eq 0
  $seq = $answer.seq
  if ($first) { $cmdr = Get-Commander; continue }   # start from now, not from what happened before

  foreach ($item in $answer.events) {
    $d = $item.data
    $who = "CMDR $cmdr"
    if ($item.type -eq "thought") {
      Send-Discord "The Watcher" "*$($d.text)*"
    } elseif ($item.type -eq "exploration") {
      if ($d.commander) { $who = "CMDR $($d.commander)" }
      if ($d.kind -eq "first_discovery") {
        Send-Discord $who "**$who** made a first discovery: **$($d.body)**, $($d.class) ($(Format-Credits $d.value))"
      } elseif ($d.kind -eq "bio_analysed") {
        $bonus = if ($d.first_logged_bonus) { ", first logged" } else { "" }
        Send-Discord $who "**$who** analysed **$($d.species)** on $($d.body) ($(Format-Credits $d.estimated_value)$bonus)"
      } elseif ($d.kind -eq "first_footfall") {
        Send-Discord $who "**$who** took the first footfall on **$($d.body)**"
      }
    } elseif ($d.event -eq "LoadGame" -or $d.event -eq "Commander") {
      # Logged in, or switched to another commander: post under their name.
      $cmdr = if ($d.Commander) { $d.Commander } else { $d.Name }
    } elseif ($d.event -eq "FSDJump") {
      $jump = "{0:N1}" -f $d.JumpDist
      Send-Discord $who "**$who** jumped $jump ly to **$($d.StarSystem)**"
    } elseif ($d.event -eq "Docked") {
      Send-Discord $who "**$who** docked at **$($d.StationName)** in $($d.StarSystem)"
    } elseif ($d.event -eq "Died") {
      Send-Discord $who "**$who** lost their ship. Rebuy time."
    }
  }
}
```

What the channel shows (each post under **CMDR Jameson**, the thought under **The Watcher**):

```text
CMDR Jameson jumped 39.1 ly to Colonia
CMDR Jameson made a first discovery: Colonia 4 a, Rocky body (52,340 cr)
CMDR Jameson took the first footfall on Colonia 4 a
CMDR Jameson analysed Bacterium Aurasus on Colonia 4 a (5,000,000 cr, first logged)
CMDR Jameson docked at Jaques Station in Colonia
The Watcher: Another star. It's doing its best.
```

The first-discovery and organic lines come from the `exploration` events (see [Live events](#live-events)): Void Compass works out the values and footfalls, so a script only has to post them. To post something else, add any journal event to `event` and a line for it; `music` and `feed` work as `types` too.

### Bot: commands for your server

A bot can answer. Anyone in your server can ask where you are; only you can make the Watcher speak.

1. Go to **discord.com/developers/applications › New Application**. Under **Bot**, press **Reset Token** and copy the token. It's the bot's password: keep it to yourself.
2. Under **Installation** (or **OAuth2 › URL Generator**), tick the scopes `bot` and `applications.commands` and the permission **Send Messages**. Open the link it gives you and add the bot to your server.
3. In Discord, switch on **Settings › Advanced › Developer Mode**. Right-click the channel for the feed and **Copy Channel ID**; right-click your own name and **Copy User ID**.
4. Put the token and both IDs into the script below, save it as `discord-bot.py`, and run `python discord-bot.py`.

The first time, the slash commands can take a few minutes to show up in your server. `/say` needs **Allow control** on; everything else only reads.

**Example: the Void Compass bot** (Python, `pip install discord.py`)

```python
import asyncio

import aiohttp
import discord
from discord import app_commands

API = "http://127.0.0.1:7380/api/v1"
TOKEN = "YOUR_BOT_TOKEN"
FEED_CHANNEL = 123456789012345678  # where jumps, deaths and thoughts are posted (0 for none)
OWNER = 123456789012345678  # your own user ID: only you can make the Watcher speak


class Bot(discord.Client):
    def __init__(self):
        super().__init__(intents=discord.Intents.default(), allowed_mentions=discord.AllowedMentions.none())
        self.tree = app_commands.CommandTree(self)
        self.http_api = None

    async def setup_hook(self):
        self.http_api = aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=40))
        await self.tree.sync()
        self.loop.create_task(feed())


bot = Bot()


async def get(path, **params):
    async with bot.http_api.get(f"{API}{path}", params=params) as reply:
        return await reply.json()


async def post(path, body):
    async with bot.http_api.post(f"{API}{path}", json=body) as reply:
        return reply.status, await reply.json()


@bot.tree.command(description="Where the commander is right now")
async def where(interaction: discord.Interaction):
    here = await get("/commander/location")
    at = here["station"]["name"] if here["station"] else here["body"] or "open space"
    await interaction.response.send_message(f'**{here["system"] or "Somewhere"}**, {at}')


@bot.tree.command(description="The commander's ship")
async def ship(interaction: discord.Interaction):
    now = await get("/commander/ship")
    name = now["ship"].get("ship_name") or now["ship"].get("ship") or "A ship"
    hull = f'{now["hull_percent"]:.0f}%' if now["hull_percent"] is not None else "unknown"
    cargo = now["cargo"]
    await interaction.response.send_message(
        f'**{name}**, hull {hull}, cargo {cargo["tons"] or 0} of {cargo["capacity"] or 0} t')


@bot.tree.command(description="Is the commander in the game?")
async def status(interaction: discord.Interaction):
    app = await get("/status")
    playing = "flying right now" if app["journal"]["live"] else "not in the game right now"
    await interaction.response.send_message(f'CMDR {app["commander"]} is {playing}.')


@bot.tree.command(description="What the Watcher is thinking")
async def watcher(interaction: discord.Interaction):
    mind = await get("/watcher")
    thought = (mind.get("current") or {}).get("text") or "It's quiet. The eye is watching."
    await interaction.response.send_message(f"*{thought}*")


@bot.tree.command(description="Give the Watcher a thought (spoken, if its voice is on)")
@app_commands.describe(text="What it should think")
async def say(interaction: discord.Interaction, text: str):
    if interaction.user.id != OWNER:
        await interaction.response.send_message("Only the commander can do that.", ephemeral=True)
        return
    code, answer = await post("/watcher/thought", {"text": text, "heading": f"From {interaction.user.display_name}"})
    reply = "Done." if code == 200 else answer["error"]["message"]
    await interaction.response.send_message(reply, ephemeral=True)


async def feed():
    """Jumps, deaths and the Watcher's thoughts, posted as they happen."""
    await bot.wait_until_ready()
    channel = bot.get_channel(FEED_CHANNEL) if FEED_CHANNEL else None
    if channel is None:
        return
    seq = None
    while not bot.is_closed():
        try:
            answer = await get("/events", since=seq or 0, types="journal,thought", event="FSDJump,Died", wait=25)
        except (aiohttp.ClientError, asyncio.TimeoutError):
            await asyncio.sleep(5)  # Void Compass isn't running yet
            continue
        first, seq = seq is None, answer["seq"]
        if first:
            continue  # start from now
        for item in answer["events"]:
            data = item["data"]
            if item["type"] == "thought":
                await channel.send(f'*{data["text"]}*')
            elif data.get("event") == "FSDJump":
                await channel.send(f'Jumped to **{data["StarSystem"]}** ({data.get("JumpDist", 0):.1f} ly)')
            elif data.get("event") == "Died":
                await channel.send("Ship lost. Back soon.")


bot.run(TOKEN)
```

Add your own commands the same way: `/music` from `GET /api/v1/music`, `/hide` with `POST /api/v1/overlays/hide-all`, a cockpit pop-up with `POST /api/v1/overlays/notify`. Keep anything that changes things to `OWNER`, like `/say`.

### BGS for your squadron

Your BGS record can feed a squadron's Discord: a report of your work every tick, a warning when one of your factions is in trouble, and a `/bgs` command anyone can use to check on them. Set it up once; after that it runs while you play.

There are two ways, and you can use both:

| | Tick reports and danger alerts | The `/bgs` command |
|---|---|---|
| What the channel gets | Posts by themselves: your work as each tick ends, and each new danger | An answer whenever someone types `/bgs` |
| What you need | A webhook (two clicks in the channel's settings) | The bot above, already running |
| Script | `bgs-reports.py` (below) | A few lines added to `discord-bot.py` |

**Before either: get your BGS record ready**

1. Switch on the Local API: **Settings › Integrations › Local API**.
2. Open the **BGS** page in Void Compass and let it read your journals (the first time takes a moment).
3. Track the factions your squadron supports: on the BGS page, press the star beside each one so it fills in. Reports cover everything you did; the alerts and `/bgs` follow the factions you track.
4. Check it from a browser: `http://127.0.0.1:7380/api/v1/bgs` should list your tracked factions under `tracked_factions`.

#### Way 1: tick reports and danger alerts

1. In Discord, pick the squadron's BGS channel. **Edit Channel › Integrations › Webhooks › New Webhook**, give it a name (say "BGS"), and **Copy Webhook URL**.
2. Pick Python or Windows PowerShell below and paste the webhook link into the script.
3. Save and run it, and leave the window open while you play (minimise it):
   - Python: save as `bgs-reports.py`, then `pip install requests` and `python bgs-reports.py`.
   - PowerShell: save as `bgs-reports.ps1`, then right-click it and **Run with PowerShell**.

**Python** (`pip install requests`)

```python
import time

import requests

API = "http://127.0.0.1:7380/api/v1"
WEBHOOK = "https://discord.com/api/webhooks/..."


def post(text):
    requests.post(WEBHOOK, timeout=10, json={"content": text[:1900], "allowed_mentions": {"parse": []}})


tick, warned = None, set()
while True:
    try:
        bgs = requests.get(f"{API}/bgs", timeout=20).json()
    except requests.RequestException:
        time.sleep(60)  # Void Compass isn't running yet
        continue
    if "error" in bgs:
        time.sleep(300)  # the BGS record isn't open yet
        continue
    current = bgs["tick"]["current"]
    if tick is not None and current != tick:
        # A new tick: post what you did in the one that just ended.
        detail = requests.get(f"{API}/bgs/activity", params={"tick": tick}, timeout=20).json().get("detail")
        if detail and detail["systems"]:
            post(detail["report"])
    tick = current
    for alert in bgs["alerts"]:
        key = (alert["system"], alert["faction"], alert["text"])
        if alert["level"] == "danger" and key not in warned:
            warned.add(key)
            post(f'**{alert["faction"]}** in {alert["system"]}: {alert["text"]}')
            time.sleep(1)
    time.sleep(300)  # the BGS moves once a day; every five minutes is plenty
```

**Windows PowerShell** (built into Windows)

```powershell
$api = "http://127.0.0.1:7380/api/v1"
$webhook = "https://discord.com/api/webhooks/..."

function Send-Discord($text) {
  if ($text.Length -gt 1900) { $text = $text.Substring(0, 1900) }
  $json = @{ content = $text; username = "BGS"; allowed_mentions = @{ parse = @() } } | ConvertTo-Json -Compress
  Invoke-RestMethod -Method Post -Uri $webhook -ContentType "application/json; charset=utf-8" `
    -Body ([Text.Encoding]::UTF8.GetBytes($json)) | Out-Null
  Start-Sleep -Seconds 1
}

$tick = $null
$warned = @{}
while ($true) {
  try {
    $bgs = Invoke-RestMethod "$api/bgs" -TimeoutSec 20
  } catch {
    Start-Sleep -Seconds 60   # Void Compass isn't running, or the BGS record isn't open yet
    continue
  }
  $current = $bgs.tick.current
  if ($null -ne $tick -and $current -ne $tick) {
    # A new tick: post what you did in the one that just ended.
    $detail = (Invoke-RestMethod "$api/bgs/activity?tick=$tick" -TimeoutSec 20).detail
    if ($detail -and $detail.systems.Count -gt 0) { Send-Discord $detail.report }
  }
  $tick = $current
  foreach ($alert in $bgs.alerts) {
    $key = "$($alert.system)|$($alert.faction)|$($alert.text)"
    if ($alert.level -eq "danger" -and -not $warned.ContainsKey($key)) {
      $warned[$key] = $true
      Send-Discord "**$($alert.faction)** in $($alert.system): $($alert.text)"
    }
  }
  Start-Sleep -Seconds 300   # the BGS moves once a day; every five minutes is plenty
}
```

What the channel sees when a tick ends: your work during it.

```text
BGS Report - Tick: 16 Oct 09:00

Shinrarta Dezhra
- Jameson Holdings: +6 INF, Bounty vouchers 1.2M, Space CZ 2M
- Pilots' Federation Local Branch: Trade profit 850K

Hatchooe
- Jameson Holdings: +3 INF, Cartographic data 4.1M
```

And when one of your factions is in trouble:

```text
Jameson Holdings in Hatchooe: War pending
Jameson Holdings in Ross 128: Control at risk: Ross 128 Gold Mafia is 1.2 points behind
```

When it starts, it posts the danger alerts already standing, then only new ones. Run it on the PC you play on: the record fills as you fly, so the reports are your own work. If several of you run it into one channel, each posts their own report.

#### Way 2: the /bgs command

This adds to the bot from [Bot: commands for your server](#bot-commands-for-your-server); set that up first.

1. Open `discord-bot.py`. At the top, under the other `import` lines, add `from urllib.parse import quote`.
2. Paste the command below into the file, just above the last line (`bot.run(TOKEN)`).
3. Stop the bot (Ctrl+C in its window) and start it again: `python discord-bot.py`. Discord can take a few minutes to show a new command.
4. In your server, type `/bgs`. Leave `faction` empty for all your tracked factions, or fill it in for one.

**Example: the /bgs command, added to discord-bot.py** (Python)

```python
@bot.tree.command(description="How our factions stand")
@app_commands.describe(faction="A faction's name (leave empty for all tracked)")
async def bgs(interaction: discord.Interaction, faction: str = ""):
    if faction:
        found = await get(f"/bgs/factions/{quote(faction, safe='')}")
        if "error" in found:
            await interaction.response.send_message(found["error"]["message"], ephemeral=True)
            return
        lines = [f'**{found["name"]}**: controls {found["controlled"]} of {len(found["systems"])} systems']
        for system in found["systems"][:10]:
            lines.append(f'- {system["system"]}: {system["influence"] * 100:.1f}%{" (controls)" if system["controlling"] else ""}')
        lines += [f'- {alert["system"]}: {alert["text"]}' for alert in found["alerts"][:5]]
    else:
        overview = await get("/bgs")
        if "error" in overview:
            await interaction.response.send_message(overview["error"]["message"], ephemeral=True)
            return
        lines = [f'**BGS**, tick {overview["tick"]["current_label"]}']
        lines += [f'- **{row["name"]}**: controls {row["controlled"]} of {row["systems"]}, '
                  f'{row["danger"]} danger, {row["warn"]} warnings' for row in overview["tracked_factions"]]
        lines += [f'- {alert["system"]} / {alert["faction"]}: {alert["text"]}'
                  for alert in overview["alerts"] if alert["level"] == "danger"][:5]
    await interaction.response.send_message("\n".join(lines)[:1900])
```

What someone sees after typing `/bgs`:

```text
BGS, tick 16 Oct 09:00
- Jameson Holdings: controls 4 of 6, 1 danger, 2 warnings
- Hatchooe / Jameson Holdings: War pending
```

And after `/bgs faction: Jameson Holdings`:

```text
Jameson Holdings: controls 4 of 6 systems
- Shinrarta Dezhra: 42.3% (controls)
- Hatchooe: 38.0% (controls)
- Ross 128: 21.5%
- Hatchooe: War pending
```

**If something's not right**

- **No reports appear:** a report only comes when a tick ends with work in it. `http://127.0.0.1:7380/api/v1/bgs/activity` shows the ticks it knows about.
- **`/bgs` says the BGS record isn't open yet:** open the BGS page in Void Compass once.
- **`/bgs` lists nothing:** no factions are tracked yet. Press the star beside them on the BGS page.
- **`/bgs faction:` finds no faction by that name:** use the name exactly as the BGS page shows it; `/api/v1/bgs/factions?query=part` finds it.

<!-- group: Reference -->

## App and status

Is Void Compass running, which version, who's flying and whether the game is live.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1` | The API's name, version and every endpoint |
| GET | `/api/v1/ping` | Is Void Compass running? |
| GET | `/api/v1/docs` | This page |
| GET | `/api/v1/status` | The app: version, commander, journal, game, deck page, overlays hidden, voice |

```http
GET /api/v1/status
```

```json
{
  "version": "5.5.7",
  "commander": "Jameson",
  "profile": "jameson_f1234567",
  "journal": {"folder": "C:\\Users\\you\\Saved Games\\Frontier Developments\\Elite Dangerous",
              "last_event_seconds_ago": 4.2, "live": true},
  "game": {"version": "4.1.3.0", "build": "r310412/r0 ", "odyssey": true, "mode": "Solo"},
  "deck_page": "explore",
  "overlays_hidden": false,
  "voice": true
}
```

`journal.live` is true while the game is writing its journal (the Watcher's heartbeat), so it doubles as "is the game running?".

## Commander

Who you are, where you are, and the ship you're in, as the game last told Void Compass.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/commander` | Name, FID, credits, ranks, reputation, ship, home system and where you are |
| GET | `/api/v1/commander/location` | Where you are: system, body, station, docked or landed, on foot, surface position |
| GET | `/api/v1/commander/ship` | Your ship now: fuel, hull, cargo, frame shift drive, heat |
| GET | `/api/v1/commander/fleet` | Your stored ships, and the loadout of each ship you've flown |
| GET | `/api/v1/ships` | Ship Biographies: every ship you've owned (sold and lost ones too), each with its odometer, trip meters, time aboard, earnings, firsts, kills, scars, places and timeline |
| GET | `/api/v1/ships/{id}` | One ship's story (`id` from `/api/v1/ships`) |
| GET | `/api/v1/cards` | Discovery Cards: the binder, set by set (`stars`, `worlds`, `rings`, `life`, `phenomena`, `landmarks`, `ships`, `regions`), each set with its `lore`, how many of each rarity you have (`tiers`) and what its cards have `paid`, each card's number, name, rarity and how many copies you have, your totals (with what they've paid and your farthest find from Sol) and the newest finds |
| GET | `/api/v1/cards/{set}` | One set in full: each card's face line, codex entry, where to look and facts, its first, best and latest copies, what it has paid, its colours or kinds, and gifts from other commanders |
| GET | `/api/v1/year` | The Turn of the Year: the year in figures (this year in December, else the last one), what the crew said when they gathered for it, and their resolutions for the next one, each with how far it's got |
| GET | `/api/v1/commander/earnings` | What you've earned, by kind and month, where you sold most, the species that paid most and each ship's record (`period`: `all`, a year `2026` or a month `2026-11`). Mining counts only ore you mined |
| GET | `/api/v1/history` | History's books: a row per session, the summary rows, trips from sale to sale, your top 25 finds and records (`period`: `all` or a year) |
| GET | `/api/v1/statistics` | The game's own statistics for you (the Statistics journal event), and when they last came in |
| GET | `/api/v1/missions` | Your active missions |
| GET | `/api/v1/achievements` | Your Void Compass achievements: unlocked, in progress, and when |
| GET | `/api/v1/contacts` | Deep space contacts in this system: ships, carriers, signals, as the Contact Scope shows them |

```http
GET /api/v1/commander/location
```

```json
{
  "system": "Shinrarta Dezhra",
  "system_address": 3932277478106,
  "coordinates": [55.71875, 17.59375, 27.15625],
  "body": "Jameson Memorial",
  "station": {"name": "Jameson Memorial", "type": "Orbis", "market_id": 128666762,
              "faction": "Pilots' Federation Local Branch", "government": "Democracy",
              "economy": "High Tech", "allegiance": "PilotsFederation", "distance_ls": 346.0,
              "services": ["dock", "autodock", "commodities"]},
  "docked": true, "landed": false, "on_foot": false, "in_srv": false,
  "in_fighter": false, "in_taxi": false, "multicrew": false,
  "surface": {"latitude": null, "longitude": null, "altitude_m": null, "heading": null, "planet_radius_m": null},
  "destination": null,
  "flight_state": "DOCKED",
  "legal_state": "Clean"
}
```

`station` is `null` when you're not at one. Its `type` is the journal's StationType; where Elite only says `SurfaceStation` (a starport still being built, a Stronghold Carrier, a colonisation ship), it's the one its signal gives: `Dodec`, `MegaShip`, `ColonisationShip`. On a planet, `surface` carries your latitude, longitude, altitude and heading.

To put where you are on your stream, see [OBS Studio](#obs-studio).

### Ship Biographies

```http
GET /api/v1/ships/126
```

```json
{
  "id": "126", "ship": "explorer_nx", "type": "Caspian Explorer", "display": "the Wanderer",
  "names": ["Wanderer"], "ident": "WR-01", "now": true,
  "bought": {"at": 1779772800, "price": 102394100, "station": "Jameson Memorial", "system": "Shinrarta Dezhra"},
  "gone": null,
  "ly": 65210.4, "jumps": 912, "boosted": 140, "carried_ly": 0.0, "hours": 212.5,
  "furthest": {"ly": 65279.4, "system": "Beagle Point", "at": 1786000000},
  "trips": {"A": {"ly": 1204.2, "jumps": 22, "since": 1795000000}, "B": {"ly": 65210.4, "jumps": 912, "since": null}},
  "earned": {"exploration": 412000000, "exobiology": 1830000000, "trade": 0, "mining": 0, "bounties": 0, "bonds": 0, "missions": 0},
  "earned_total": 2242000000,
  "firsts": {"discovered": 3120, "mapped": 210, "footfalls": 14},
  "kills": {"bounties": 0, "bonds": 0, "commanders": 0}, "kills_total": 0,
  "rebuys": 1, "rebuy_cost": 4875368, "lowest_hull": {"value": 0.41, "at": 1790000000, "system": "Col 285 Sector AB-C d1"},
  "landmarks": {"Sagittarius A*": 1783000000, "Beagle Point": 1786000000},
  "timeline": [{"at": 1786000000, "kind": "landmark", "text": "Reached Beagle Point"}]
}
```

Times are seconds since 1970 (UTC). `gone` is `null` while the ship is yours, else when and how it left (`sold`, `lost`, or `unknown` when the journal never said). `trips` are the two trip meters you can reset in the Ship Builder; `since` is `null` until you first do. The game reuses a sold ship's ID for the next ship you buy, so an old ship's `id` can carry a suffix (`136-1794092920`). The timeline is newest first.

### Discovery Cards

```http
GET /api/v1/cards/worlds
```

```json
{
  "set": "worlds", "title": "Worlds",
  "cards": [
    {"card": {"id": "worlds:elw", "set": "worlds", "no": 1, "name": "Earth-like world", "tier": "legendary",
              "text": "Liquid water, breathable-looking air and green land: the jewel of any survey.",
              "lore": "Earth-like worlds have oceans of liquid water, a nitrogen and oxygen sky and ...",
              "hint": "Rare: they orbit at just the right distance from a steady star. ...",
              "facts": [["SCAN PAYS", "280,000 CR"], ["MAPPED", "1.5M CR"], ["LANDABLE", "Never"]],
              "set_title": "Worlds", "total": 22},
     "owned": true, "new": false, "n": 8,
     "first": {"at": 1770059642, "sys": "Example AB-C d1-23", "body": "Example AB-C d1-23 4", "v": 1524857, "m": 1,
               "ship": "Dawn Treader", "d": 1180.4},
     "best": {"at": 1783034768, "sys": "Example DE-F c4-5", "body": "Example DE-F c4-5 2", "v": 1418078, "h": 1, "m": 1,
              "ship": "Dawn Treader", "crew": "Aster", "d": 9302.7},
     "recent": [], "paid": 9832410, "holos": 3, "far": {"d": 22031.9, "sys": "Example GH-I e5-6"}, "gifts": []}
  ]
}
```

A card's `tier` is how rare it is in the galaxy: `common`, `uncommon`, `rare`, `epic` or `legendary` (life by what Vista Genomics pays; a ship's by the light years you've flown in that hull). A copy is one time you found it: `at` (seconds since 1970, UTC), the system (`sys`) and body, `v` what it pays, and its stamps: `h` holo (your own first discovery), `m` MAPPED (your own map), `w` FIRST FOOTFALL (yours). `x` is the colour or kind of a species or phenomenon, or `pristine` on a ring. `crew` is who was on watch, for finds made while Void Compass was running. `d` is how far from Sol it was, in light years, when the journal said where you were. A card you don't have yet has `"owned": false` and no copies.

`text` is the line on the card's face, `lore` its codex entry, `hint` where to look for one, and `facts` the figures on its back as label and value pairs. `paid` is what every copy has paid together, `holos` how many copies are holo, and `far` your farthest copy from Sol. The `regions` set is the galaxy's 42 regions: you collect one each time you cross into it, its rarity is how far its nearest edge is from Sol, and `"here": true` marks the one you're in now.

### The Turn of the Year

```http
GET /api/v1/year
```

```json
{
  "year": 3312, "next_year": 3313, "now_year": 3312, "turn_at": 1798761600, "enabled": true,
  "figures": [{"label": "JUMPS", "value": "7,615", "note": "1,159,231 light years"},
              {"label": "FIRST DISCOVERIES", "value": "14,515", "note": "376 first mapped"}],
  "told": {"at": 1798761120, "mode": "turn"},
  "scene": [{"speaker": "meridian", "name": "Meridian", "part": "look_back",
             "text": "7,615 jumps this year, Commander, and 1.2 million light years in the log. ..."}],
  "resolutions": [{"id": "meridian:regions", "speaker": "meridian", "name": "Meridian", "metric": "regions", "year": 3313,
                   "target": 36, "goal": "fly through 36 of the galaxy's regions", "state": "accepted",
                   "value": 4, "shown": "4", "percent": 11, "kept_at": null}],
  "gathering": false, "importing": {"running": false, "done": 641, "total": 641}
}
```

Game time is UTC, 1286 years on: 3313 begins at midnight UTC on 1 January 2027 (`turn_at`, seconds since 1970). A few
minutes before it the crew you've flown with gather; `told` says when and how (`turn`: at midnight, `missed`: the first
time you were aboard after it). `scene` is what was said, each line's `part` being `opening`, `look_back`, `toast`,
`not_yet`, `offer` or `closing`. A resolution's `state` is `offered`, `accepted` or `declined`; `value` is the new
year's figure so far, `percent` of its `target`, and `kept_at` when it was met.

## Journal

`GET /api/v1/journal/log` gives every journal event as one readable line, newest first (`q` to search, `days`, default 7): the ARCHIVE tab's Journal Log.

The game writes everything you do to its journal. Void Compass reads it as it's written, and the API passes it on: the same events, field for field, as the game wrote them. Frontier's journal manual lists every event.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/journal/events` | The newest live events since Void Compass started (up to 2000 kept) |
| GET | `/api/v1/journal/history` | Search the journal files on disk, newest first |
| GET | `/api/v1/journal/log` | Every journal event as one readable line, newest first (`q`, `days`): the ARCHIVE tab's Journal Log |
| GET | `/api/v1/journal/files` | The journal files, newest first: each one's `name`, `started` and `bytes`. `limit` (default 50, up to 1,000) and `offset` page through them all, and `total` says how many there are |
| GET | `/api/v1/journal/status` | `Status.json` now: flags, fuel, position, heading, legal state |
| GET | `/api/v1/journal/cargo` | `Cargo.json` now |
| GET | `/api/v1/journal/navroute` | `NavRoute.json`: the route you plotted |
| GET | `/api/v1/journal/market` | `Market.json`: the last market you opened |
| GET | `/api/v1/journal/shiplocker` | `ShipLocker.json`: your on-foot items, components and data |

### Live events

`GET /api/v1/journal/events`

| Parameter | Default | Meaning |
|---|---|---|
| `since` | `0` | Only events after this number (each answer gives the newest `seq`) |
| `event` | all | Only these events, comma separated: `FSDJump,Scan` |
| `limit` | `100` | At most this many (1 to 1000) |

```http
GET /api/v1/journal/events?event=FSDJump&limit=1
```

```json
{"seq": 812, "events": [
  {"seq": 811, "timestamp": "2026-10-16T19:02:11Z", "event": "FSDJump",
   "StarSystem": "Colonia", "SystemAddress": 3238296097059, "StarPos": [-9530.5, -910.28125, 19808.125],
   "JumpDist": 39.12, "FuelUsed": 3.71, "FuelLevel": 28.29}
]}
```

Ask again with `since=812` to get only what's new. For events the moment they happen, use the event stream below instead of asking over and over.

### History

`GET /api/v1/journal/history` reads the journal files on your disk, so it reaches back before Void Compass started: last night, last month, your first jump.

| Parameter | Default | Meaning |
|---|---|---|
| `event` | all | Only these events, comma separated |
| `limit` | `50` | At most this many (1 to 500) |
| `files` | `20` | Look in at most this many journal files, newest first (1 to 200) |
| `after` | | Only events after this time, for example `2026-10-01T00:00:00Z` |
| `before` | | Only events before this time |
| `file` | | Every event in this one journal file (a `name` from `/journal/files`), oldest first, up to 100,000. With it, `limit`, `files`, `after` and `before` don't apply, and the answer gives the file's `bytes` (5.8.7: read a year a file at a time, and only the files that grew since) |
| `fields` | all | With `file`: only these fields of each event (`timestamp` and `event` always come), comma separated |

```http
GET /api/v1/journal/history?event=Died&files=200&limit=10
```

```json
{"events": [{"timestamp": "2026-09-30T21:14:55Z", "event": "Died", "KillerName": "Thargoid"}],
 "files_scanned": 200}
```

Journal files are big, so give `event` whenever you can: it's much quicker.

**Example: your ten longest jumps this month** (Python)

```python
jumps = requests.get(f"{API}/journal/history", params={
    "event": "FSDJump", "after": "2026-10-01T00:00:00Z", "limit": 500, "files": 200}).json()["events"]
for jump in sorted(jumps, key=lambda j: j["JumpDist"], reverse=True)[:10]:
    print(f'{jump["JumpDist"]:6.2f} ly  {jump["StarSystem"]}')
```

### Companion files

`/journal/status`, `/journal/cargo`, `/journal/navroute`, `/journal/market` and `/journal/shiplocker` give the newest copy of each file exactly as the game wrote it. If the game hasn't written one yet, you get `404`.

## Exploration

Everything you've found, kept by Void Compass across every session: the value you're carrying, every body you've scanned, every system you've been to, the regions you've crossed, and your Codex.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/exploration` | Unsold data you're carrying (cartographic and organic, in credits), your last sales, your records, and organic sampling in progress |
| GET | `/api/v1/exploration/bodies` | Bodies you've scanned, newest first, filtered as you like (below) |
| GET | `/api/v1/exploration/survey` | The system you're in, body by body, in the order the Survey overlay and Explore have them: the best paid first, those over 100,000 ls out after the rest, then the ones with nothing left for you. `next` is the `body_id` to go to next. Each has `bio_signals`, `bio_done`, `geo_signals`, `mining_sites`, `sites` (what else a scan found there: `human`, `guardian`, `thargoid`, `other`, each a count, only the ones there are), the `rhino` ground hint, `distance_ls`, `first_footfall` (nobody has walked there yet, so its biology pays five times over; that's in the figures), `value_cr` (what its biology could pay, what you've finished included), `left_cr` and `least_cr` (the most and the least that what's left could pay), `needs_mapping` (you haven't mapped it), `worth_mapping` (and it pays to: a water world, a terraformable one, anything from 250,000 cr), `map_value_cr` (what it pays mapped) and `life` (below) |
| GET | `/api/v1/exploration/systems` | Systems you've been to, most recent first: visits, first and last arrival, position, star class, bodies found (`query`, `limit` up to 1000, `offset` for the next page; `total` says how many) |
| GET | `/api/v1/exploration/route` | Your arrivals, newest first: jumps, carrier jumps and logins (`limit`, default 100, up to 5000; `offset` for the next page; `total` says how many) |
| GET | `/api/v1/exploration/regions` | The galaxy's regions you've been to, with your first and last arrival in each |
| GET | `/api/v1/explore/nearby` | Explore & Survey's Nearby list: every known system round its centre, with status, main star, bodies, notable worlds and value (the first ask fetches it from Spansh: `status` says `working` until then) |
| GET | `/api/v1/explore/system` | One system's body table, yours laid over Spansh's (`name`; the system you're in without one): class, distance, gravity, biology and geology, rings, firsts, value now and max |
| GET | `/api/v1/explore/route` | The route the Route page follows: every stop, where you are on it, jumps and light years left, refuel stops, fuel warnings and the target check |
| GET | `/api/v1/explore/route/trades` | Trade along the way, as the Route page's FIND TRADES found it: what to buy where you are or at a stop ahead, where to sell it further on, the jumps between and the profit for your hold, still ahead of you (`stale` once the route has changed; finding them asks Spansh, so it's done on the deck) |
| GET | `/api/v1/codex` | Your Codex: each organic logged, how often, when, and in which regions (`region` to narrow) |

`/api/v1/exploration/bodies` takes:

| Parameter | Default | Meaning |
|---|---|---|
| `system` | all | Only this system |
| `first` | either | `true`: only first discoveries; `false`: only ones charted before you |
| `landable` | either | `true` or `false` |
| `bio` | either | `true`: only bodies with biological signals |
| `footfall` | either | `true`: only bodies nobody had set foot on when you scanned them |
| `min_value` | `0` | Only bodies worth at least this many credits (mapped value where there is one) |
| `limit` | `100` | At most this many (1 to 1000) |

Each body has `system`, `body`, `class`, `distance_ls`, `landable`, `terraformable`, `first_discovery`, `first_footfall`, `mapped`, `value`, `mapped_value`, `bio_signals`, `geo_signals`, `genera`, `gravity_g`, `temperature_k`, `atmosphere` and `scanned_at`. A search reads your most recent 25,000 bodies; `more` says whether there could be more to find.

```http
GET /api/v1/exploration/bodies?first=true&bio=true&limit=1
```

```json
{"bodies": [{"system": "Myliengai YG-Z b41-0", "body": "B 4", "class": "Icy body", "distance_ls": 457429.97,
             "landable": true, "first_discovery": true, "first_footfall": true, "mapped": true,
             "value": 1803, "mapped_value": 16952, "bio_signals": 2, "genera": ["Bacterium", "Fonticulua"]}],
 "searched": 61, "more": true}
```

For the moment something is found, listen for the `exploration` events in [Live events](#live-events): a first discovery with its value, an organic with its price, a first footfall.

In `/api/v1/exploration/survey`, a body's `life` is every kind of life on it, or that's likely to be, the dearest first and finished ones last. Each has `name` (a species, "Stratum Excutitus/Paleas" when it's one of two, or only its genus), `genus`, `colour` (empty until there's only one it can be), `certain` (your probes or your sampler found it; otherwise it's the app's guess from the scan), `samples` (0 to 3), `done`, `value_cr` (the most it could pay), `codex` (`new`: never in your Codex; `region`: not from this region; `logged`: you have it; empty: not known, or Codex flags are off in Overlay Studio) and `could_be`: every species it could be, with the same for each and for each of its `colours`.

```json
{"name": "Stratum Excutitus/Paleas", "genus": "Stratum", "colour": "Lime", "certain": false, "samples": 0, "done": false,
 "value_cr": 12244500, "codex": "new",
 "could_be": [{"species": "Excutitus", "value_cr": 12244500, "codex": "new", "colours": [{"colour": "Lime", "codex": "new"}]},
              {"species": "Paleas", "value_cr": 6810000, "codex": "logged", "colours": [{"colour": "Lime", "codex": "logged"}]}]}
```

**Example: where next?** (Python)

```python
survey = requests.get(f"{API}/exploration/survey").json()
body = next((row for row in survey["bodies"] if row["body_id"] == survey["next"]), None)
if body:
    print(f'{body["body"]}, {body["distance_ls"]:,} ls out: {", ".join(one["name"] for one in body["life"] if not one["done"]) or "worth mapping"}')
```

**Example: your best unsold finds** (Python, `pip install requests`)

```python
import requests

API = "http://127.0.0.1:7380/api/v1"

held = requests.get(f"{API}/exploration").json()["unsold"]
print(f'Carrying {held["cartographic_cr"]:,} cr of cartographic data and {held["bio_total_cr"]:,} cr of organics')

best = requests.get(f"{API}/exploration/bodies", params={"first": "true", "min_value": 500000, "limit": 10}).json()
for body in best["bodies"]:
    print(f'{body["mapped_value"] or body["value"]:>12,} cr  {body["system"]} {body["body"]}  {body["class"]}')
```

**Example: don't lose it: a warning before you take risks** (PowerShell)

```powershell
$held = (Invoke-RestMethod http://127.0.0.1:7380/api/v1/exploration).unsold
$total = $held.cartographic_cr + $held.bio_total_cr
if ($total -gt 50000000) {
  $value = "{0:N0}" -f $total
  $note = @{ title = "DATA AT RISK"; message = "$value cr unsold. Sell before you do anything brave."; severity = "warn" } | ConvertTo-Json
  Invoke-RestMethod -Method Post http://127.0.0.1:7380/api/v1/overlays/notify -ContentType "application/json" -Body $note
}
```

Run it from a Stream Deck key before a risky landing, or every half hour from Task Scheduler.

## Captain's log

The Captain's log keeps each session: where it started and ended, jumps and distance, discoveries, Codex entries, trade, sales, deaths, and the session's highlights.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/log` | Your sessions, newest first, each with its numbers and highlights (`limit`, default 20, up to 200; `offset` for the next page; `total` says how many) |
| POST | `/api/v1/log` | Add a note to this session's log: `{"title": "Found a crashed ship", "detail": "Under the ice"}` |

**Example: a log note from a Stream Deck key** (PowerShell)

```powershell
$note = @{ title = "Stream highlight"; detail = "Chat called this one" } | ConvertTo-Json
Invoke-RestMethod -Method Post http://127.0.0.1:7380/api/v1/log -ContentType "application/json" -Body $note
```

## Route and waypoints

Everything on Explore & Survey's ROUTE tab: your waypoints, the places worth coming back to, and a neutron route plotted there. Changes go through the tab's own buttons, so the deck and the HUD follow at once.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/route` | Your next destination, your waypoints (each with its `index`), and the expedition you're on |
| POST | `/api/v1/route/copy-next` | Copy the next system to the clipboard, ready to paste into the galaxy map |
| POST | `/api/v1/route/waypoints` | Add a waypoint at the end: `{"name": "Colonia", "note": "Jaques Station"}` |
| POST | `/api/v1/route/waypoints/{n}` | Change waypoint `n`: any of `{"visited": true, "name": "...", "note": "...", "move": "up"}` |
| POST | `/api/v1/route/waypoints/{n}/delete` | Remove waypoint `n` |
| POST | `/api/v1/route/waypoints/clear` | Remove every waypoint: `{"confirmed": true}` |
| GET | `/api/v1/route/return-later` | The places worth coming back to: unfinished organics, worlds to map, systems not fully scanned |
| POST | `/api/v1/route/return-later/waypoint` | Add one of them to your waypoints: `{"id": "..."}` |
| POST | `/api/v1/route/return-later/dismiss` | Put one aside for good: `{"id": "..."}` |
| GET | `/api/v1/route/neutron` | The route on the Route page (neutron, exact, road to riches and the rest), stop by stop; `followed` says it's your waypoint route |
| POST | `/api/v1/route/neutron/import` | Make that route your waypoint route (a plotted route already is, so this only matters for one plotted before 5.7.8) |

Waypoints count from `0`, in the order the ROUTE tab shows them; `index` in `/route` gives each one's number. Moving one changes the numbers, so read `/route` again before the next change. A waypoint added for the system you're in takes its position from the game. The plotted route itself, jump by jump, is `/api/v1/journal/navroute`; plotting a new neutron route asks Spansh, so it's done on the deck.

```http
POST /api/v1/route/waypoints/2
{"visited": true}
```

```json
{"waypoints": [{"index": 0, "name": "Sol", "note": "", "visited": true, "coords": [0, 0, 0]},
               {"index": 1, "name": "Colonia", "note": "Jaques Station", "visited": false, "coords": [-9530.5, -910.28, 19808.13]},
               {"index": 2, "name": "Sagittarius A*", "note": "", "visited": true, "coords": [25.22, -20.91, 25899.97]}]}
```

### Reading your route

`GET /api/v1/route` gives your saved waypoints and the next system in one call. To look at it, open `http://127.0.0.1:7380/api/v1/route` in a browser, or press **TRY** on it above.

```json
{
  "next": "Colonia",
  "waypoints": [
    {"index": 0, "name": "Sol", "note": "home", "visited": true, "coords": [0, 0, 0]},
    {"index": 1, "name": "Colonia", "note": "Jaques Station", "visited": false, "coords": [-9530.5, -910.28, 19808.13]}
  ],
  "expedition": null
}
```

`next` is worked out like the deck's COPY NEXT button, from the first of these there is:

1. A route plotted in the game's galaxy map: its next jump.
2. Your waypoints: the one after the system you're in, or else the first not yet visited.
3. The destination you've set in the game.

So with a route plotted in the galaxy map, `next` is your next jump rather than your next waypoint. For the next waypoint whatever's plotted, take the first one not yet visited, as below.

**Example: your waypoints at a glance** (PowerShell)

```powershell
$route = Invoke-RestMethod http://127.0.0.1:7380/api/v1/route
"Next: $($route.next)"
$route.waypoints | Format-Table index, name, visited, note
```

**Example: the next waypoint, whatever's plotted** (PowerShell)

```powershell
$next = (Invoke-RestMethod http://127.0.0.1:7380/api/v1/route).waypoints |
  Where-Object { -not $_.visited } | Select-Object -First 1
"Next waypoint: $($next.name)"
```

### Keys and scripts

**Example: "next system" on a Stream Deck key** (PowerShell)

```powershell
(Invoke-RestMethod -Method Post http://127.0.0.1:7380/api/v1/route/copy-next).system
```

Press it, open the galaxy map, paste. It answers `409` when there's nothing plotted.

**Example: "remember this place" on a Stream Deck key** (PowerShell)

```powershell
$api = "http://127.0.0.1:7380/api/v1"
$here = (Invoke-RestMethod "$api/commander/location").system
$body = @{ name = $here; note = "Come back here" } | ConvertTo-Json
Invoke-RestMethod -Method Post "$api/route/waypoints" -ContentType "application/json" -Body $body | Out-Null
"Added $here"
```

**Example: tick off the next waypoint** (PowerShell)

```powershell
$api = "http://127.0.0.1:7380/api/v1"
$next = (Invoke-RestMethod "$api/route").waypoints | Where-Object { -not $_.visited } | Select-Object -First 1
if ($next) {
  $body = @{ visited = $true } | ConvertTo-Json
  Invoke-RestMethod -Method Post "$api/route/waypoints/$($next.index)" -ContentType "application/json" -Body $body | Out-Null
  "Visited: $($next.name)"
}
```

**Example: every place worth coming back to, as waypoints** (Python, `pip install requests`)

```python
import requests

API = "http://127.0.0.1:7380/api/v1"

for place in requests.get(f"{API}/route/return-later").json()["places"]:
    reasons = "; ".join(place.get("reasons") or [])
    requests.post(f"{API}/route/return-later/waypoint", json={"id": place["id"]})
    print(f'{place["system"]} {place.get("body") or ""}: {reasons}')
```

## Time capsules

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/capsules` | Your time capsules, newest first: where, when, and whether they've opened |
| POST | `/api/v1/capsules` | Leave one: `{"note": "Remember the view from here", "system": "Colonia", "wait": "year"}` |

A sealed capsule's note stays sealed: `/capsules` shows its note only once it has opened. `system` is where it waits (here, if you leave it out). `wait` is how long before it can open: `none`, `week`, `month`, `six_months`, `year` or `two_years`. A note is up to 280 characters.

**Example: a capsule from your stream chat** (PowerShell)

```powershell
$capsule = @{ note = "Chat says hi from a year ago"; wait = "year" } | ConvertTo-Json
Invoke-RestMethod -Method Post http://127.0.0.1:7380/api/v1/capsules -ContentType "application/json" -Body $capsule
```

## Your journey

The Flight Recorder, and everything a year is made of, a page at a time. (Void Wrapped, an example plugin since 5.8.7, tells a year from these.)

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/recorder` | The sessions the Flight Recorder can play, newest first |
| GET | `/api/v1/recorder/tape` | One session's tape (`session` = its `id` from `/recorder`): every arrival, every moment and every track, in seconds from its start |
| GET | `/api/v1/exploration/scans` | Every body you scanned from `since` to `until`, as the scan record keeps it: `system`, `name`, `full_name`, `class`, `planet_class`, `star_type`, `is_star`, `was_discovered`, `dss_complete`, `first_footfall`, `terraformable`, `green_giant`, `reward`, `dss_reward` and `when`. Up to `limit` (5000) a page: give the answer's `next` as `after` for the next, until `done` |
| GET | `/api/v1/music/diary` | Every track started from `since` to `until`: `[time, track id, title, artist, album]` |
| GET | `/api/v1/trading/trades` | Every trade from `since` to `until`, bought and sold: `kind`, `commodity`, `count`, `price`, `total`, `avg_paid`, `profit`, `system`, `station`, `from_system`, `ts` and the rest. `offset` for the next page, `done` at the end |
| GET | `/api/v1/bgs/work` | Everything you did for a faction from `since` to `until`: `ts`, `kind`, `faction`, `system`, `amount`, `count`. Pages as trades do |
| GET | `/api/v1/codex/log` | Every Codex entry logged from `since` to `until`: `timestamp`, `entry`, `name`, `region` |
| GET | `/api/v1/crew/diary` | Each of the crew, in their order, with their `name` and what they kept from `since` to `until`: the passages of their story told (`lore`, `crew_lore`: `[id, time]`), what they said (`log`: `[time, topic, words]`) and their scenes of the crew's own story (`crew_story`: `[scene, time]`) |
| GET | `/api/v1/orders/history` | The crew's orders closed from `since` to `until` (done, declined, abandoned), and every ribbon earned, in the order earned (`id`, `name`, `at`) |

`since` and `until` are Unix seconds; leave either out for "from the start" or "to now". The journals themselves, a file at a time, are `/api/v1/journal/history?file=` (below).

The tape's `moments` have a `kind`: `first`, `footfall`, `rare`, `valuable`, `codex`, `bio`, `survey`, `sale`, `loss`, `photo`, `postcard`, `material`, `data`, `note` or `debrief`. Its `music` comes from the music diary, which began in 5.5.10.

## Expeditions

The Expeditions page's trips: the one you're on, followed live, and every one you've kept.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/expedition` | The active expedition: its `legs` (each `system`, `kind` stop, destination, home or carrier, `coords`, `reached`, its Spansh `plot`, `fuel_runs` with no star to scoop, and for a stop on a planet its `body` and `lat`/`lon`), `places` (each `kind` planet, surface, poi, station, system or note, `title`, `system`, `body`, `lat`/`lon`, `notes`, `visited`, `on_route`, `pictures`), the trip's unkept `finds`, `objectives` with `progress`, `stats`, the `streak` since the last death or hull scare, `days` (a line a day, with your notes), recent `events`, and `live`: `progress` (`share`, `done_ly`, `to_go_ly`, `next`), `pace` and `eta`, `risk` (unsold data `value`, `hull`, distance home) `supplies` (`rows`, and the ones running `low`) and `surface` (when the next stop is on a planet: its `body`, and on it a `target` with `distance_m`, `bearing` and `turn`). 404 when none is active |
| GET | `/api/v1/expeditions` | Every expedition: `id`, `name`, `status` (active, paused, completed or failed), `started`, `ended`, `destination`, `ironman` and its `stats`, and the `active_id` |
| GET | `/api/v1/expeditions/{id}` | One expedition, active or not, as `/expedition` gives the active one (`id` from `/expeditions`) |

## Crew Orders

The officers' orders (5.7.7): the ones waiting for your answer, the ones you're on, the campaign under way, and each officer's record with you. The journal finishes every order; these only read them, ask for one, and answer.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/orders` | `offered` and `active` orders, each with its `id`, `kind`, `size` (field, campaign or long), `officer`, `title`, `brief`, `why` (each fact with its `source` and when it was true), `objectives` (`text`, `done`, `fraction`), `progress`, `target` (`system`, `body`, `station`, `distance`), a campaign's `stages`, and the officer's `last_line`; `history`; `record` (per officer: `done`, `campaigns`, `declined`, `standing`, its Order Files); `ribbons`; `why` there's no offer right now; `on_watch` |
| POST | `/api/v1/orders/ask` | Ask the crew for an order now (pacing aside). 409 when nobody has one |
| POST | `/api/v1/orders/accept` | Accept the order waiting for your answer, or the one named: `{"id": "o-..."}` |
| POST | `/api/v1/orders/decline` | Decline it. Two refusals of the same kind within a month and that officer stops offering it |
| POST | `/api/v1/orders/later` | Keep it on the board for a day |
| POST | `/api/v1/orders/abandon` | Cancel an active order: `{"id": "o-..."}` |

Answering needs an order waiting (409 otherwise). With thoughts or voice off, the order is still in the companion page's ORDERS tab and on its overlay.

**Example: accept and decline on two Stream Deck keys** (PowerShell)

```powershell
Invoke-RestMethod -Method Post "http://127.0.0.1:7380/api/v1/orders/accept" | Select-Object -ExpandProperty message
```

## Rig Tracker

The mining rigs you've set down for Rhino mining, as the Rig Tracker overlay shows them. The game writes nothing when a rig goes down, so these do what the rig keys (Ctrl+Alt+1 to 6) do: handy on a Stream Deck.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/rigs` | The rigs on the planet you're on (`slot`, `distance_m`, `bearing`, `relative` to where you face, `here`, `at`, `commodity` it's working, `tonnes` refined from it, `fill_from` the placement time or the journal time of the last tonne collected at the rig, `fill_s` seconds filling from that point, `collecting` while you're still collecting from it, `haul` the tonnes of this collection (or the last one), `ready_s` the estimated time learnt from collection intervals (the game does not report when a rig becomes full), and `ready`), `collect_order`: their numbers in the order they'll be ready, with one you're collecting from last (6.0.1), any rigs left on other planets, and `holds`: how full the Rhino's hold and the ship's are (`used`, `capacity`, `free`), and `aboard`: back in the ship after a Rhino run, its summary (`minutes`, `refined_t`, `taken` by commodity, `lost`: the rigs still out when you went aboard, which Elite takes (`slot`, `commodity`, `distance_m`; `out` before 6.0.1), the `site`, what's `next`), else null |
| GET | `/api/v1/pads` | Landing pads learnt at surface stations (planetary ports, surface outposts, settlements), as Settings › EXPORT PAD LAYOUTS writes them: `stations` (by `market_id`, each pad landed on with `lat`, `lon` and the `heading` a ship faces on it, and the `planet_radius_m`) and `designs` (each station design's pads in metres, `x_m` east and `y_m` north, with their `heading`, how many stations of it you've seen and whether it's `trusted`). `format` is `voidcompass-surface-pads`, `version` 1 |
| POST | `/api/v1/rigs/{n}` | Rig `n` (1 to 6) where you stand: deployed, or collected if it was already down (`"done": "placed"` or `"collected"`) |
| POST | `/api/v1/rigs/clear` | Forget the rigs on this planet: `{"confirmed": true}` |

Marking a rig needs you on a planet's surface; anywhere else it answers 409. A rig is marked where it lands, a few metres behind the Rhino's cockpit (Overlay Studio › Rig Tracker sets how far), and a refined tonne counts for the nearest rig within 250 m.

### Rhino mining

The rest of the Rhino tools, the same as their keys and the Rhino page's buttons.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/rhino` | Where you are with it: `facts` (the survey's `percent` swept and next stop, the rig `plan` with its next pin, the best `patch`, your marked `deposits` and the next to drive to, the planning `circle`'s room left, the `signal` number), `rig_spot` (RIG OK HERE, or where the next rig can go) `deposits` at the mining location you're at (within 8 km of you, anywhere inside the survey you're working, or saved with the site you're at: `commodity`, `rigs`, `amount`, `density`, `depleted`, with `regrowth` (where a worked-out one is: worked out N days ago, recheck due, mark off in N days) and `due` when it's worth a look, `distance`, `bearing`, `n` in driving order, `value` in credits), the best `patches` (five rigs' worth or more together: `rigs`, `credits`, `cr_per_h`) and the `value` of the lot (`credits`, `unpriced`, `route_m`, `per_rig`: what your collected rigs gave). Values need a few of your rigs worked first; until then they're null. `site` is the saved mining location you're at (`id`, `name`, `signal`, `deposits`, `tonnes` your rigs took by commodity, `updated`), or null |
| GET | `/api/v1/rhino/sites/{id}/report` | A saved site written up, as the Rhino page's REPORT gives it: `text` (where it is, its deposits, its runs with tonnes an hour, and what each commodity took and is worth at your sale price, else the usual one; plain text with **bold** headings that fits one Discord message), with its `id`, `name`, `system` and `body`. The `id` is `site.id` from GET /api/v1/rhino; `404` for one that isn't saved |
| GET | `/api/v1/stream` | Stream chat (Settings › Integrations): `status` of the chat connection (`off`, `connecting`, `connected`, `reconnecting`, `error`), `on_air` (whether the stream is live: `true`, `false`, or `null` until Twitch has said; asked once a minute) and `on_air_s` (seconds on air), `channel`, `muted`, the naming vote running as `game` (`kind` `name`, its `stage` `suggest` or `vote`, `title`, `prompt`, `open`, `closes_in` seconds, the `choices` with their votes, and the winning name as `answer` once settled), the crew's `top` ten by points (`name`, `points`, `rank`) and `tonight`'s, the last `worlds` chat named (`system`, `body`, `name`, `by`) and tonight's `session` figures (`jumps`, `ly`, `scans`, `firsts`, `mapped`, `bio`, `tonnes`, `earned`) |
| POST | `/api/v1/stream/credits` | Roll the end credits on the Stream Chat overlay: tonight's crew, the top crew, raids, supporters, worlds named and the flight's figures, then your companion signs off. Gives the credits as rolled |
| POST | `/api/v1/stream/mute` | Mute your companion's spoken replies to chat, or bring them back: `muted` |
| POST | `/api/v1/rhino/deposit` | Mark a deposit where you stand; its commodity comes from what's refined round it |
| POST | `/api/v1/rhino/mined-out` | The marked deposit you're on (within 100 m) is worked out |
| POST | `/api/v1/rhino/trace` | Start tracing a deposit's edge, or close the trace where you are: up to six rig pins are worked out inside it |
| POST | `/api/v1/rhino/circle` | The 4.5 km planning circle round where you stand, or clear it when you're by its centre |
| POST | `/api/v1/rhino/save` | Save the mining location you're at (its signal, centre, survey, the deposits inside it, rig plans and tonnes taken), or bring the saved one up to date. Leaving a planet with a survey or marked deposits saves it too |

**Example: rig keys on a Stream Deck** (PowerShell, one per key)

```powershell
$rig = 1   # this key's rig
$answer = Invoke-RestMethod -Method Post "http://127.0.0.1:7380/api/v1/rigs/$rig"
"Rig $rig $($answer.done); $(@($answer.rigs).Count) out"
```

## Live events

Two ways to hear things the moment they happen: ask and wait (simple, works everywhere), or open a stream (instant, best for web pages and OBS).

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/events` | Everything since a number you give, waiting a while if there's nothing yet |
| GET | `/api/v1/events/stream` | An open stream that sends each event as it happens |

Every event looks like this:

```json
{"seq": 1044, "type": "journal", "at": 1760641331.42, "data": { "...the event...": true }}
```

| `type` | `data` is |
|---|---|
| `journal` | A journal event, as the game wrote it |
| `status` | `Status.json`, each time it changes |
| `cargo`, `navroute`, `market`, `shiplocker` | That file, each time the game rewrites it |
| `feed` | A line on the command deck's event feed: `at`, `tag`, `severity`, `message` |
| `thought` | The Watcher thought something: `id`, `text`, `heading`, `mood`, `kind` |
| `overlay` | An overlay was switched, moved or faded, or all were hidden or shown |
| `voice` | The voice started or stopped: `state` (`started` with its `text`, then `finished`, `stopped` or `hushed`), and `from` (`watcher` or `api`) |
| `music` | The music started, stopped or changed track: `playing`, `track_id`, `title`, `artist` |
| `stream` | Your companion answered stream chat: `kind` (`answer`), `who` (the viewer), `asked` (the command) and `text` (the answer) |
| `cards` | Discovery Cards: `news`, a list of what just happened, each with `kind` (`card_new` a card you didn't have, `card_rare` another legendary one, `card_set` a set completed), `id`, `card` (its name), `tier`, `set`, `where`, `owned` and `total` (cards of that set) and `copies` |
| `exploration` | Worked out by Void Compass from the journal, with `commander` and `system`. `kind` is `first_discovery` (`body`, `class`, `value` in credits, `mapped_value` once mapped, `first_footfall_available`), `bio_analysed` (`species`, `genus`, `variant`, `body`, `value`, `estimated_value` that Vista Genomics pays, `first_logged_bonus`) or `first_footfall` (`body`) |

### Ask and wait

`GET /api/v1/events`

| Parameter | Default | Meaning |
|---|---|---|
| `since` | `0` | Only events after this number |
| `types` | all | Only these types, comma separated: `journal,thought` |
| `event` | all | Only these journal events: `FSDJump,Docked` |
| `wait` | `0` | If nothing new, wait up to this many seconds (0 to 30) for something |
| `limit` | `200` | At most this many |

```http
GET /api/v1/events?types=journal,thought&wait=10
```

Keep asking with `since` set to the `seq` from the last answer and `wait=25`: you'll hear each event within moments, with almost no traffic in between.

**Example: tell Discord about every jump** (Python; a fuller feed and a bot are in [Discord](#discord))

```python
import requests

API = "http://127.0.0.1:7380/api/v1"
WEBHOOK = "https://discord.com/api/webhooks/..."

seq = requests.get(f"{API}/events", params={"limit": 1}).json()["seq"]
while True:
    answer = requests.get(f"{API}/events", timeout=40,
                          params={"since": seq, "types": "journal", "event": "FSDJump", "wait": 25}).json()
    seq = answer["seq"]
    for item in answer["events"]:
        jump = item["data"]
        requests.post(WEBHOOK, json={"content": f'Jumped {jump["JumpDist"]:.1f} ly to {jump["StarSystem"]}'})
```

### Stream

`GET /api/v1/events/stream` keeps the connection open and sends each event as it happens, as [Server-Sent Events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events). It takes `types`, `event` and `since` like `/events` (without `since` it starts from now). Each message's event name is the `type`, and a comment line keeps the connection awake every 15 seconds.

```http
GET /api/v1/events/stream?types=journal,thought,music
```

**Example: listen in a web page** (JavaScript)

```javascript
const stream = new EventSource("http://127.0.0.1:7380/api/v1/events/stream?types=journal,thought");
stream.addEventListener("journal", (message) => console.log("journal", JSON.parse(message.data).data.event));
stream.addEventListener("thought", (message) => console.log("thought", JSON.parse(message.data).data.text));
```

The browser reconnects by itself if Void Compass restarts. Ready-made stream widgets are in [OBS Studio](#obs-studio).

## Command deck

Everything the command deck shows is yours to read: one page at a time, or the whole deck at once.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/dashboard` | The whole deck's state, exactly as the deck draws it (large) |
| GET | `/api/v1/plugins` | The plugins installed: each one's `id`, `name`, `version`, `author`, `description`, `homepage`, whether it's `on`, its `state` (`running`, `starting`, `stuck` or `off`), its `pages`, `overlays`, `companion` and `permissions`; and the `folder` they're in. Never a plugin's settings or secrets |
| GET | `/api/v1/plugins/places` | What plugins noted about systems and bodies (`system` for one system and its bodies): `system`, `body`, `text`, `label`, `by` (the plugin's name) |
| GET | `/api/v1/dashboard/pages` | The pages: `data` (readable with the call below) and `open` (any page you can open) |
| GET | `/api/v1/dashboard/pages/{page}` | One page's data, for example `explore`, `trading`, `bgs`, `powerplay` |
| POST | `/api/v1/dashboard/page` | Open a page on the deck: `{"page": "explore"}` |
| GET | `/api/v1/dashboard/feed` | The deck's event feed, newest first (`limit`, default 50) |
| POST | `/api/v1/dashboard/feed` | Add a line to the feed: `{"message": "Hello from the API", "tag": "BOT", "severity": "info"}` |
| GET | `/api/v1/themes` | The active theme, its colours, its `skin` (the fonts and shapes it wears, or empty), and every theme you can use |
| POST | `/api/v1/dashboard/theme` | Switch theme: `{"name": "Void Cyan"}` |

The pages you can read are: `achievements`, `bgs`, `capsules`, `carrier`, `chronicle`, `colonisation`, `explore`, `ground`, `ledger`, `mining`, `mission`, `planet-materials`, `postcards`, `powerplay`, `profile`, `recon`, `screenshots`, `trading` and `watcher`. Their data has the same shape the deck uses, so the easiest way to find a value is to look at the page first: press **TRY** on `/api/v1/dashboard/pages/{page}` above, or open `http://127.0.0.1:7380/api/v1/dashboard/pages/explore` in your browser.

**Example: a feed line and a page switch from a script** (curl, Windows Command Prompt)

```bat
curl -X POST -H "Content-Type: application/json" ^
     -d "{\"message\": \"Carrier jump in 15 minutes\", \"tag\": \"FLEET\", \"severity\": \"warn\"}" ^
     http://127.0.0.1:7380/api/v1/dashboard/feed

curl -X POST -H "Content-Type: application/json" ^
     -d "{\"page\": \"carrier\"}" http://127.0.0.1:7380/api/v1/dashboard/page
```

`severity` is `info`, `warn`, `fail` or `success`. (The `^` carries a command on to the next line in Command Prompt; in PowerShell use a backtick.)

## Trading and colonisation

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/trading` | Your trading: profit totals (the range, today, all time), per day, by commodity, best routes and stations, sessions, profit per hour, your best trade, recent trades (`days`: 1, 7, 30, 90, 365 or 3650) |
| GET | `/api/v1/colonisation` | Your construction projects: progress, what's still needed, trips left, and what your carriers hold for them |

`/trading` also carries `route`: the next step of the trade route you're following, if any.

**Example: today's trading profit** (PowerShell)

```powershell
$trading = Invoke-RestMethod "http://127.0.0.1:7380/api/v1/trading?days=1"
"Today: {0:N0} cr trading profit, {1:N0} t traded" -f $trading.summary.totals.today.trade_profit, $trading.summary.totals.today.traded_t
```

## Carrier

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/carrier` | Every carrier you run (fleet and squadron): where it is, its status, fuel, jump plans, departure time and services |

**Example: carrier status for your squadron** (Python, `pip install requests`)

```python
import requests

for carrier in requests.get("http://127.0.0.1:7380/api/v1/carrier").json()["carriers"]:
    where = carrier["system"] or "somewhere"
    going = f', jumping to {carrier["jump_destination"]}' if carrier.get("jump_destination") else ""
    print(f'{carrier["name"] or carrier["callsign"]}: {where}, tritium {carrier["fuel_level"]}t{going}')
```

## Mining, combat and engineering

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/mining` | The mining run in progress (or none), your plan, the hopper, ring and surface scans, and past runs |
| POST | `/api/v1/mining/run` | Start or end a mining run: `{"action": "start"}` or `{"action": "end"}` |
| GET | `/api/v1/mining/record` | All your mining from the journals: tonnes refined in the ship and hauled in the Rhino (what your hold took; Elite writes more `MiningRefined` events than that), by material, month and place; rocks prospected, your best of each, motherlodes, limpets; and what your mined cargo has sold for. `status` is `reading` the first time, while the journals are read |
| GET | `/api/v1/combat` | The combat session in progress, its target, and past sessions |
| GET | `/api/v1/engineering` | Your materials (raw, manufactured, encoded), engineers, pinned blueprints, on-foot goals and ship locker |
| GET | `/api/v1/materials` | The Materials page: what you hold on foot (`odyssey.have`, by symbol) and for ships (`horizons.have`), engineer progress, and each game's selected wishlist worked out (items with `ready`, materials with `need`/`have`/`missing`, credits, `progress` %, material trader swaps for ships) with the engineers to visit nearest first (`route`), and the high grade emissions you have worked (`horizons.high_grade_emissions`: by system, by faction state, and what the ship wishlist still wants from them). Also the raw material sites commanders have reported, nearest first (`horizons.raw_sites`: `system`, `body`, `kind`, `materials`, `how`, `points` as `[lat, lon]`, `ly` from you), and which faction states and allegiances give each High Grade Emission material (`horizons.hge_guide`: `name`, `grade`, `states`, `allegiances`) |

**Example: one key to start and end a mining run** (PowerShell)

```powershell
$api = "http://127.0.0.1:7380/api/v1"
$action = if ((Invoke-RestMethod "$api/mining").active) { "end" } else { "start" }
$body = @{ action = $action } | ConvertTo-Json
Invoke-RestMethod -Method Post "$api/mining/run" -ContentType "application/json" -Body $body
```

**Example: what's in the rock you just prospected** (PowerShell, for a Stream Deck key or a voice macro)

The verdict is the Mining page's: `MINE`, `OPTIONAL`, `SKIP` or `CORE` (a motherlode), against the target and minimum in your plan.

```powershell
$api = "http://127.0.0.1:7380/api/v1"
$rock = (Invoke-RestMethod "$api/mining").session.current_prospect
if ($rock) { "$($rock.decision): $($rock.target) $([math]::Round($rock.target_pct, 1))%" } else { "No rock prospected yet" }
```

**Example: the run so far, on stream** (PowerShell; point an OBS Text source at the file, with "Read from file")

```powershell
$api = "http://127.0.0.1:7380/api/v1"
$file = "$env:USERPROFILE\Documents\mining.txt"
while ($true) {
    $run = (Invoke-RestMethod "$api/mining").session
    $text = if ($run -and $run.active) { "$($run.refined_t) t mined · $([math]::Round($run.tons_per_hour, 1)) t an hour" } else { "Not mining" }
    Set-Content $file $text
    Start-Sleep -Seconds 5
}
```

**Example: your mining record** (PowerShell)

The first call after Void Compass starts reads every journal, so it may answer `"status": "reading"` for a few seconds; ask again.

```powershell
$api = "http://127.0.0.1:7380/api/v1"
$mined = Invoke-RestMethod "$api/mining/record"
if ($mined.status -eq "reading") { "Still reading your journals; try again in a moment" }
else {
    "Ship: $($mined.record.ship_t) t · Rhino: $($mined.record.rhino_t) t · Sold for $([math]::Round($mined.income.total / 1e6)) M CR"
    $mined.record.materials | Select-Object -First 5 name, ship, rhino | Format-Table
}
```

**Example: post this month's mining to Discord** (PowerShell; put your own webhook in)

```powershell
$api = "http://127.0.0.1:7380/api/v1"
$webhook = "https://discord.com/api/webhooks/..."
$mined = Invoke-RestMethod "$api/mining/record"
$month = (Get-Date).ToUniversalTime().ToString("yyyy-MM")
$tonnes = $mined.record.months | Where-Object month -eq $month
$sold = $mined.income.months | Where-Object month -eq $month
$text = "This month: $([int]$tonnes.ship) t from asteroids, $([int]$tonnes.rhino) t in the Rhino, $([math]::Round([double]$sold.credits / 1e6)) M CR sold."
Invoke-RestMethod -Method Post $webhook -ContentType "application/json" -Body (@{ content = $text } | ConvertTo-Json)
```

Your rigs on the planet you're on, and keys to mark them, are under [Rig Tracker](#rig-tracker).

## Powerplay

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/powerplay` | Your power, rank, merits, salary, cycles, objectives, cargo and merit history, and the system intel you've gathered |

## BGS

The background simulation as Void Compass has recorded it: every faction and system you've seen, your tracked factions and their alerts, conflicts, and the work you've done each tick. It reads the same record as the BGS page, whatever tab the deck has open, and only reads (all but tracking a faction), so it works with Allow control off.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/bgs` | The overview: the tick, your tracked factions, their alerts, the system you're in, and this tick's work |
| GET | `/api/v1/bgs/factions` | Every faction you've seen, tracked ones first (`query` to search by name) |
| GET | `/api/v1/bgs/factions/{name}` | One faction: each system it's in, its influence, states and conflicts, your work for it, its alerts |
| GET | `/api/v1/bgs/systems` | Every system you've recorded (`query` to search, `only=tracked` or `only=conflicts`) |
| GET | `/api/v1/bgs/systems/{address}` | One system by its SystemAddress: its factions, influence history (`days`, default 90) and your work there |
| GET | `/api/v1/bgs/conflicts` | Wars, civil wars and elections in progress or pending, tracked factions first |
| GET | `/api/v1/bgs/activity` | Your work per tick: the ticks with work, and one tick's detail (`tick`, default the newest) |
| POST | `/api/v1/bgs/track` | Track a faction, or stop: `{"faction": "Jameson Holdings", "tracked": true}` |

Influence is a fraction: `0.423` is 42.3%. Times (`ts`, a tick's `start`) are Unix seconds. An alert's `level` is `danger`, `warn`, `good` or `info`, worst first, with its words in `text`.

```http
GET /api/v1/bgs
```

```json
{
  "tick": {"last": 1760605200, "last_label": "16 Oct 09:00", "current": 1760605200, "current_label": "16 Oct 09:00", "estimated": false},
  "tracked_factions": [{"name": "Jameson Holdings", "systems": 6, "controlled": 4, "average": 0.38, "danger": 1, "warn": 2}],
  "alerts": [{"system": "Shinrarta Dezhra", "system_address": 3932277478106, "faction": "Jameson Holdings",
              "level": "danger", "text": "War pending", "ts": 1760610000}],
  "current_system": {"system": "Shinrarta Dezhra", "controlling": "Jameson Holdings", "factions": ["..."]},
  "this_tick": {"label": "16 Oct 09:00", "systems": ["..."], "report": "**BGS Report - Tick: 16 Oct 09:00** ..."}
}
```

`this_tick.report` (and `detail.report` from `/bgs/activity`) is the same Discord-ready report as the BGS page's copy button.

A faction's name goes in the address as it is, with spaces and all encoded: `/api/v1/bgs/factions/Jameson%20Holdings` (PowerShell, Python and JavaScript do this for you, as below). If the BGS record isn't open yet, every call answers `409`.

**Example: your tracked factions at a glance** (PowerShell)

```powershell
$bgs = Invoke-RestMethod http://127.0.0.1:7380/api/v1/bgs
"Tick: $($bgs.tick.current_label)"
foreach ($faction in $bgs.tracked_factions) {
  "{0}: {1} systems, controls {2}, {3} danger, {4} warnings" -f $faction.name, $faction.systems, $faction.controlled, $faction.danger, $faction.warn
}
$bgs.alerts | Where-Object level -eq "danger" | ForEach-Object { "!! $($_.system): $($_.faction), $($_.text)" }
```

**Example: copy this tick's report, ready to paste anywhere** (PowerShell)

```powershell
(Invoke-RestMethod http://127.0.0.1:7380/api/v1/bgs).this_tick.report | Set-Clipboard
```

Paste it into a squadron forum, Inara, a spreadsheet or a message. On a Stream Deck key: **System › Open** with `powershell -WindowStyle Hidden -Command "(Invoke-RestMethod http://127.0.0.1:7380/api/v1/bgs).this_tick.report | Set-Clipboard"`. Nothing is copied if you've done no BGS work this tick yet.

**Example: where to help today** (Python, `pip install requests`)

```python
from urllib.parse import quote

import requests

API = "http://127.0.0.1:7380/api/v1"

overview = requests.get(f"{API}/bgs").json()
for brief in overview["tracked_factions"]:
    faction = requests.get(f"{API}/bgs/factions/{quote(brief['name'], safe='')}").json()
    print(f'\n{faction["name"]}: controls {faction["controlled"]} of {len(faction["systems"])}')
    # Falling influence first, then the weakest: where your work counts most.
    for system in sorted(faction["systems"], key=lambda row: (row["delta"] or 0, row["influence"])):
        change = f'{system["delta"] * 100:+.1f}' if system["delta"] is not None else "new"
        states = ", ".join(state["label"] for state in system["pending"] + system["active"])
        mark = "*" if system["controlling"] else " "
        print(f'  {mark} {system["system"]:<26} {system["influence"] * 100:5.1f}%  {change:>6}  {states}')
```

```text
Jameson Holdings: controls 4 of 6
  * Hatchooe                    38.0%    -2.1  War
    Ross 128                    21.5%    -0.8
  * Shinrarta Dezhra            42.3%    +1.4  Boom
```

`*` marks the systems the faction controls; the change is in points since the update before.

**Example: BGS danger in your cockpit** (Python, `pip install requests`)

```python
import time

import requests

API = "http://127.0.0.1:7380/api/v1"
seen = set()
while True:
    try:
        alerts = requests.get(f"{API}/bgs", timeout=20).json().get("alerts", [])
    except requests.RequestException:
        alerts = []
    for alert in alerts:
        key = (alert["system"], alert["faction"], alert["text"])
        if alert["level"] == "danger" and key not in seen:
            seen.add(key)
            requests.post(f"{API}/overlays/notify", timeout=10, json={
                "title": "BGS", "severity": "warn", "seconds": 12,
                "message": f'{alert["faction"]} in {alert["system"]}: {alert["text"]}'})
            time.sleep(13)  # one at a time
    time.sleep(300)
```

A war or retreat coming for one of your factions pops up in the cockpit, over the game. It needs **Allow control** and the Cockpit Notifications overlay on.

**Example: a system's influence history, into a spreadsheet** (Python, `pip install requests`)

```python
import csv
from datetime import datetime, timezone

import requests

API = "http://127.0.0.1:7380/api/v1"
SYSTEM = "Shinrarta Dezhra"

found = requests.get(f"{API}/bgs/systems", params={"query": SYSTEM}).json()["systems"]
address = next((row["system_address"] for row in found if row["system"].casefold() == SYSTEM.casefold()), None)
if address is None:
    raise SystemExit(f"{SYSTEM} isn't in your BGS record yet")
system = requests.get(f"{API}/bgs/systems/{address}", params={"days": 365}).json()
with open(f"{SYSTEM} influence.csv", "w", newline="", encoding="utf-8") as out:
    sheet = csv.writer(out)
    sheet.writerow(["date", "faction", "influence %", "state", "source"])
    for series in system["history"]:
        for point in series["points"]:
            if point["influence"] is None:
                continue  # the faction wasn't in the system that day
            when = datetime.fromtimestamp(point["ts"], timezone.utc).strftime("%Y-%m-%d %H:%M")
            sheet.writerow([when, series["faction"], round(point["influence"] * 100, 2), point["state"], point["source"]])
print(f"Saved {out.name}")
```

Open the file in Excel or Google Sheets and insert a line chart: each faction's influence over the year, from your own visits and EDSM's history.

**Example: your factions on stream** (an OBS browser source)

```html
<!doctype html>
<meta charset="utf-8">
<style>
  body { margin: 0; font: 600 20px "Segoe UI", sans-serif; color: #fff; text-shadow: 0 0 4px #000; }
  .row { display: flex; gap: 12px; align-items: baseline; }
  .row b { color: #00d1ff; }
  .danger { color: #ff6b70; }
  small { color: #91a8b7; font-size: 14px; }
</style>
<div id="list"></div>
<script>
  const API = "http://127.0.0.1:7380/api/v1";
  const esc = (text) => String(text).replace(/[&<>]/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;"})[c]);
  async function draw() {
    try {
      const bgs = await (await fetch(`${API}/bgs`)).json();
      document.getElementById("list").innerHTML = (bgs.tracked_factions || []).map((f) =>
        `<div class="row"><b>${esc(f.name)}</b><span>controls ${f.controlled} of ${f.systems}</span>` +
        (f.danger ? `<span class="danger">${f.danger} in danger</span>` : "") + `</div>`).join("") +
        `<small>Tick ${esc(bgs.tick?.current_label || "")}</small>`;
    } catch {
      // Void Compass is closed: the next try puts it back.
    }
  }
  draw();
  setInterval(draw, 5 * 60 * 1000);
</script>
```

Save it as `bgs.html` and add it to OBS like the widgets in [OBS Studio](#obs-studio).

To use the BGS in Discord (a report every tick, danger alerts, and a `/bgs` command), follow [BGS for your squadron](#bgs-for-your-squadron).

## Overlays

Every cockpit overlay can be listed, read, switched on or off, moved and faded, and all of them can be hidden at once, like the hide-all hotkey.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/overlays` | Every overlay: on or off, `shown` (on the screen now), `hidden` (on, but hidden for now by its own shortcut), position, size, opacity, and `on_hud`: whether the Navigation HUD is showing it instead |
| GET | `/api/v1/overlays/{id}` | One overlay, with `data`: exactly what its window is showing right now |
| POST | `/api/v1/overlays/{id}` | Change it: `{"enabled": true, "x": 40, "y": 600, "opacity": 80}` (any of them). `"enabled": true` also brings back one its shortcut has hidden |
| POST | `/api/v1/overlays/{id}/toggle` | Switch it on if it's off, off if it's on |
| POST | `/api/v1/overlays/hide-all` | Hide every overlay (each keeps its own on/off setting) |
| POST | `/api/v1/overlays/show-all` | Bring them back |
| POST | `/api/v1/overlays/notify` | Pop up a cockpit notification: `{"title": "CARRIER", "message": "Jump in 15 minutes", "severity": "warn", "seconds": 10}` |
| GET | `/api/v1/overlays/groups` | Your overlay groups (made in Overlay Studio): each one's `id`, `name`, `mode` (`only` or `add`), `activity`, `members`, whether it's `on` and whether the activity switched it on (`auto`), and what you're doing now (`activity`) |
| POST | `/api/v1/overlays/groups/{group}/toggle` | Switch a group: `{"on": true}` or `{"on": false}`, or send nothing to flip it. An "only" group hides every other overlay while it's on |

Overlay Studio's map, menu and game-closed settings still apply when an overlay is enabled or restored through the API. With Hide with the game closed on, every overlay is hidden while Elite is absent; gameplay overlays return on LoadGame, while the music player can stay at the main menu. The existing Elite process check runs every two seconds to notice exits and relaunches. Layout mode explicitly shows overlays for placement. Hiding on the maps and in the menus is each overlay's own choice (its `hide_on_maps` and `hide_in_menus`); there is no switch for all of them, though Overlay Studio can set every overlay at once. Hide in menus uses the ship panels, station services and journal-reported menus; Elite does not report opening the pause/Esc menu.

The overlay ids are:

| id | Overlay |
|---|---|
| `navigation` | Navigation HUD |
| `survey` | Survey |
| `heartbeat` | Journal Heartbeat (the Watcher) |
| `toast` | Cockpit Notifications |
| `achievements` | Achievements |
| `cargo` | Cargo Manifest |
| `carrier` | Fleet / Squadron Carrier |
| `prospector` | Prospector Analysis |
| `planet-materials` | Planet Materials |
| `powerplay` | Powerplay Operations |
| `gravity` | Gravity Warning |
| `station` | Station Information |
| `galnet-ticker` | Galnet Ticker: GalNet's latest dispatches |
| `music-player` | Music Player |
| `contact-scope` | Deep Space Contact Scope |
| `jump-info` | Jump Info |
| `colony-needs` | Construction Needs |
| `trade-route` | Trade Route |
| `crew-orders` | Crew Orders |
| `stream-chat` | Stream Chat |
| `expedition` | Expedition |
| `galaxy-minimap` | Galaxy Minimap |
| `rhino-map` | Rhino Map |
| `rig-tracker` | Rig Tracker |
| `postcards` | Postcards |
| `plugin-1` | Plugin overlay 1: a plugin's overlay, while one is in this slot (Settings › Plugins) |
| `plugin-2` | Plugin overlay 2: a plugin's overlay, while one is in this slot (Settings › Plugins) |
| `plugin-3` | Plugin overlay 3: a plugin's overlay, while one is in this slot (Settings › Plugins) |
| `plugin-4` | Plugin overlay 4: a plugin's overlay, while one is in this slot (Settings › Plugins) |
| `ground-target` | Planet Waypoint Navigation |

`GET /api/v1/overlays` has the full list for your version, including any overlays added later. Studio's own ids (`station_info_hud` and so on) work too.

**The survey.** The Survey overlay was made new in 6.0.1, so its `data` isn't what it was in 5.9.1. For the survey itself read `/api/v1/exploration/survey`: the same facts in a form that stays put, whether the overlay is on or not. While the overlay is on, the Navigation HUD leaves surveys to it.

**The overlays drawn as the Navigation HUD is (6.0.1).** `expedition`, `trade-route`, `colony-needs`, `carrier`, `powerplay`, `prospector`, `station`, `jump-info`, `planet-materials`, `ground-target`, `rig-tracker`, `contact-scope`, `gravity`, `cargo` and, since 6.0.3, `crew-orders`, `galnet-ticker`, `galaxy-minimap`, `stream-chat` and `postcards` look different, but what your script reads is where it was: each one's `data` still has its model under the same name (`expedition`, `route`, `needs`, `carrier`, `powerplay`, `prospector`, `station`, `jump`, `planet_materials`, `navigation`, `rigs`, `contacts`, `gravity`, `cargo`, `orders`, `ticker`, `minimap`, `stream`, `postcards`). What's new in there is `moment`: the facts the new window is drawn from, which can change with any version. `size` is the size you chose for it: `slim`, `compact`, `standard` or `tall` (GalNet has no `slim`, and since 6.0.4 it has `ticker`: one bar with its stories going by; Stream Chat, a chat box, is only `slim` or `compact`). Crew Orders' items have gained `objectives` (every step, done or not), `size`, `system`, `body`, `ly` (how far its target is, a number) and `at` (where it is). GalNet shows one story at a time (6.0.3), or all of them going by at its `ticker` size (6.0.4). Its `ticker` `options` have lost `px_per_second` and the CRT and glitch settings; `width`, gone in 6.0.3, is back as the Ticker's length; `speed` is how long each story stays up, or how fast the Ticker goes by; and each story has gained `published`. The minimap's `options` have lost `size` (the old map's pixels) and `region_text`; its size is `size` like the rest. Stream Chat's `look` is now only `show_chat`: its Neon chat box, card styles, accent and box height went. Postcards' `options` have lost `size` (the old card's width); its `style`, `theme` and text `sizes` stay, as they're what the postcards you save are drawn in.

`on_hud` is `true` while the Navigation HUD shows that overlay's part for you: it's off and the HUD has a page for it, or a Tall HUD is standing in for it.

`x` and `y` are screen pixels from the top-left of your main display (other displays can be negative). `opacity` is 40 to 100, or 0 to follow the opacity set for all overlays.

**Example: Stream Deck "hide everything for a screenshot"**

Save this as `hide-overlays.ps1`, then give a Stream Deck key a **System › Open** action that runs `powershell -WindowStyle Hidden -File C:\Scripts\hide-overlays.ps1` (use wherever you saved it). Each press hides every overlay, or brings them back:

```powershell
$state = Invoke-RestMethod http://127.0.0.1:7380/api/v1/overlays
$action = if ($state.hidden) { "show-all" } else { "hide-all" }
Invoke-RestMethod -Method Post http://127.0.0.1:7380/api/v1/overlays/$action
```

**Example: a cockpit notification**

```http
POST /api/v1/overlays/notify
{"title": "CARRIER", "message": "Jump in 15 minutes", "severity": "warn", "seconds": 10}
```

`severity` is `info`, `warn`, `fail` or `success`; `seconds` is 2 to 60. The Cockpit Notifications overlay must be on (otherwise `409`).

**Example: read what an overlay shows** (Python)

```python
jump = requests.get(f"{API}/overlays/jump-info").json()
print(jump["enabled"], jump["data"])
```

`data` is the overlay's own model, the same JSON its window draws from: handy for building your own overlay or stream widget from Void Compass's numbers.

## Companions

Void Compass has six companions: **The Watcher**, **Aster**, **Axiom**, **Meridian**, **Lyra** and **Nova**. One is active at a time for each commander. These routes work the same for all six (5.7.4; Lyra since 5.7.6, Nova since 5.8.6). Every answer names the companion that gave it, so a script never mistakes one for another.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/companion` | The active companion: `identity`, `name`, `role`, `description`, `generation`, `capabilities`, `hours`, `sessions`, `story` (`title`, `told`, `total`, `complete`), `voice` (`model`, `installed`) and `current` (the thought on screen) |
| GET | `/api/v1/companions` | Every companion, each with `active`, `aboard` (6.0.4; `false` for Nova until she has joined you) and `capabilities`; plus `active` (its id) and `generation` |
| GET | `/api/v1/companions/{id}` | One companion's record for this commander, active or not: the same fields as `/companion` without `current`. An inactive companion is read from its own memory; it isn't woken, switched or voiced. `404` for an unknown id |
| POST | `/api/v1/companion/select` | Switch the active companion: `{"identity": "meridian"}`. Its own voice, display, story and memory take over. `404` for an unknown id; `409` while a voice download is running, or for one who isn't aboard yet |
| POST | `/api/v1/companion/thought` | Give the active companion a thought (as `/watcher/thought` below) |
| POST | `/api/v1/companion/poke` | Call it, like the hotkey |
| POST | `/api/v1/companion/answer` | Answer the question it's asking (as `/watcher/answer`) |
| POST | `/api/v1/companion/book` | Save its book (heard story and memories) in the Wrapped folder |

**Make sure it reaches the right companion.** Any of the `POST /companion/...` routes takes an optional `"identity"`. When it names a companion that isn't active (say the commander switched while your request was on its way), the request is refused with `409` rather than reaching the other one. An unknown identity gets a `404`. Nothing ever falls back to the Watcher silently.

**Capabilities.** The Watcher, Aster, Axiom, Meridian, Lyra and Nova have `thought`, `poke`, `answer`, `book`, `story`, `name`, `voice`, `share_code` and `meet` (friend codes work between them). Aster, Axiom, Meridian, Lyra and Nova also write `postcards` notes in their own hand. Asking a companion for something it doesn't do answers `409` and says so; a companion never answers with another's fiction.

**Which one spoke.** `thought` events on the event stream carry `"companion": {"identity": "axiom", "name": "Axiom", "generation": 3}`, and `voice` events carry `"companion": "axiom"`. `generation` goes up at each switch, so a client can drop anything from before the latest switch.

```http
POST /api/v1/companion/thought
{"identity": "aster", "text": "Carrier departs in five minutes.", "heading": "From chat"}
```

```json
{"id": 88, "text": "Carrier departs in five minutes.", "heading": "FROM CHAT", "spoken": true,
 "companion": {"identity": "aster", "name": "Aster", "generation": 2}}
```

If Meridian is active instead:

```json
{"error": "Aster isn't the active companion (Meridian is). POST /companion/select to switch first"}
```

```powershell
# Which companion is on watch, and how far its story has gone
$c = Invoke-RestMethod http://127.0.0.1:7380/api/v1/companion
"$($c.name): $($c.story.title), $($c.story.told) of $($c.story.total) told"
# Switch to Axiom
Invoke-RestMethod -Method Post http://127.0.0.1:7380/api/v1/companion/select -ContentType "application/json" -Body '{"identity": "axiom"}'
```

## The Watcher

The `/watcher` routes predate the other companions. They still work, and they act on **whichever companion is active**, so older scripts keep working with Aster, Axiom or Meridian. Their answers now include `companion` and `capabilities` too. `/watcher/code` and `/watcher/meet` work for every companion; a code names its companion, so a Watcher can meet an Axiom. New scripts can use the `/companion` routes above.

Read the Watcher's thoughts and story, give it a thought of your own, poke it, answer its questions, and meet other commanders' Watchers.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/watcher` | Everything on its page (below): the thought on screen, its last 50 thoughts, its question, how it feels about you, its story, what it remembers of you |
| POST | `/api/v1/watcher/thought` | Put a thought beside the orb: `{"text": "Hello from the API.", "heading": "From chat"}` |
| POST | `/api/v1/watcher/poke` | Poke it, like the hotkey: it looks up and answers |
| POST | `/api/v1/watcher/answer` | Answer the question it's asking: `{"answer": 1}` (1 to 3, as the answer hotkeys) or by its key, `{"answer": "less"}`. `409` when it isn't asking anything |
| GET | `/api/v1/watcher/code` | Your Watcher's share code (`VCWATCH1…`), to paste for a friend |
| POST | `/api/v1/watcher/meet` | Meet a friend's Watcher: `{"code": "VCWATCH1…"}`. `400` if it isn't a Watcher's code |
| POST | `/api/v1/watcher/book` | Save the whole relationship as a book (an HTML page) in the Wrapped folder; answers `{"saved": true, "folder": "…"}` |

**What `GET /api/v1/watcher` holds** (5.6.1)

- `current` (the thought on screen: `text`, `heading`, `mood`, `kind`) and `log` (its last 50 thoughts, newest first)
- `nature`, `frequency` (how often it talks), `enabled`, `eye`, `hotkey` (the poke key)
- `bond` (`name`, `level`, `progress` toward the `next`), `sessions`, `hours`, `thoughts`, `deaths`, `postcards`, `records`, `favourites` (what it talks about most)
- `deeper`:
  - `question`: what it's asking right now, or `null`: `id`, `text` and `answers` (each `key` and `label`, in hotkey order); `hotkeys` are the answer keys bound
  - `feeling`: `trust` and `mood` in words, with `trust_value` (0 to 100) and `mood_value` (-1 to 1)
  - `road`: Book Four's road, `"shut"`, `"open"` or `null` before you've chosen
  - `pilgrimage`: a place it has asked you to take it (`kind`, `words`, `how`, `accepted`, `reached`), or `null`
  - `memories` (what it keeps of you, `faded` where the shutter took them), `answers` (what you told it), `dreams`, `met` (other Watchers), `marks` (what its story did to the eye)
- `lore`: its long story: `chapters` (each `numeral`, `title`, `book`, `begun`, `complete` and the passages `told` so far), `told` of `total`, `next` (what the next passage waits for), `echoes` found, and `books` finished
- `identity`, `companion_name`, `companion` and `capabilities`: which companion this is (5.7.4). For Aster, Axiom and Meridian, `lore` is that companion's own story: unopened chapters carry `unlock` (how they open) and `waits_for`; `next` adds `how`, `grace` (hours until it opens anyway) and `days`; `echo_labels` and `echo_how` list what stirs its echoes

**Example: answer from a Stream Deck** (three buttons, one per answer)

```http
POST /api/v1/watcher/answer
{"answer": 2}
```

```json
{"answered": true, "question": "talk_less"}
```

```http
POST /api/v1/watcher/thought
{"text": "Follower count holding steady. Unlike the hull.", "heading": "From chat"}
```

```json
{"id": 412, "text": "Follower count holding steady. Unlike the hull.", "heading": "FROM CHAT", "spoken": true}
```

`text` is up to 400 characters. `heading` is the small line above it (it reads `RELAYED` if you leave it out). When the voice is on it's said aloud too, whatever the voice's level is set to; send `"speak": false` to keep it silent. The thought shows on the orb, joins the Watcher page's log, and goes out on the event stream like any other. The Watcher must be on (Journal Heartbeat in Overlay Studio), otherwise `409`.

## Voice

The active companion's voice can say anything you give it. Each companion has its own voice; `GET /voice` names it in `companion` and `model`.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/voice` | `enabled` (switched on), `installed` (downloaded), `ready` (both), `speaking`, `hushed`, and `hushed_for` (seconds left; `null` until lifted) |
| POST | `/api/v1/voice/say` | Say this: `{"text": "Commander, your carrier departs in five minutes."}` |
| POST | `/api/v1/voice/stop` | Stop talking at once (the next thought may still be said) |
| POST | `/api/v1/voice/hush` | Stop at once and **stay quiet**: `{"seconds": 30}` for a while, `{}` until lifted, `{"seconds": 0}` to lift it |

The voice must be switched on and downloaded in the companion page’s **SETUP** first, otherwise `409`. New lines wait in order for the current line to finish, with a 0.6-second pause between lines. Hush clears waiting lines and stops playback. Up to 400 characters at a time; the orb's pupil moves with the words.

**Sharing the air with your own voice** (5.6.1)

If you have a voice of your own (an assistant, a TTS bot, a co-pilot app), it can take turns with the Watcher:

- **Hush it while you talk.** `POST /voice/hush` with `{"seconds": 30}` (or `{}`) before your voice speaks, and `{"seconds": 0}` after. While hushed, its thoughts still show beside the orb; they just aren't said, and `/voice/say` answers `409`. A hush is forgotten when Void Compass restarts.
- **Wait for it to finish.** The event stream's `voice` events say when it starts and stops: `{"state": "started", "text": "…", "from": "watcher"}`, then `{"state": "finished"}` when the line ends, `"stopped"` when `/voice/stop` cut it off, or `"hushed"` when a hush did. `from` is `watcher` for its own thoughts, `api` for `/voice/say`; `companion` names whose voice it was (5.7.4).

```powershell
# Before your own voice speaks: the Watcher stops and keeps quiet.
Invoke-RestMethod -Method Post http://127.0.0.1:7380/api/v1/voice/hush -ContentType "application/json" -Body '{"seconds": 60}'
# ... your voice speaks ...
Invoke-RestMethod -Method Post http://127.0.0.1:7380/api/v1/voice/hush -ContentType "application/json" -Body '{"seconds": 0}'
```

**Example: talking reminders** (PowerShell)

```powershell
$say = @{ text = "Time to stretch, Commander. The galaxy will wait." } | ConvertTo-Json
Invoke-RestMethod -Method Post http://127.0.0.1:7380/api/v1/voice/say -ContentType "application/json" -Body $say
```

Run it from Windows Task Scheduler every hour.

## Music

The command deck's music player: what's playing, your library, and the transport buttons.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/music` | Playing or not, the track (title, artist, album), position, volume, shuffle, repeat |
| GET | `/api/v1/music/library` | Every track and playlist in your music library |
| POST | `/api/v1/music/play-pause` | Play or pause |
| POST | `/api/v1/music/next` | Next track |
| POST | `/api/v1/music/previous` | Previous track |

The music plays inside the command deck, so the controls work while the deck is open (`deck_open` in `/music` says whether it is). A "now playing" widget for your stream is in [OBS Studio](#obs-studio).

**Example: now playing** (Python)

```python
music = requests.get(f"{API}/music").json()
if music["playing"] and music["track"]:
    print(f'{music["track"]["title"]} by {music["track"]["artist"]}')
```

## Galnet

The news from the galaxy, as the Galnet ticker shows it.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/galnet` | The latest Galnet dispatches Void Compass has fetched |

<!-- group: Help -->

## Debugging

What's going on inside Void Compass, live, for your own tools. These answer this PC only, even with other devices allowed, and never show a setting's value: keys, tokens and webhooks in the log read `<hidden>`.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/v1/debug` | The process (memory as Task Manager counts it, its working set and commit, CPU time, handles), every thread and what it's doing, how long since the UI thread last beat, and the app's own view: the deck, the game, the overlays, the Watcher's written thoughts and pending uplink, the voice and the music |
| GET | `/api/v1/debug/log` | Void Compass's recent log lines (the last 4,000, kept in memory only) |
| POST | `/api/v1/debug/verbose` | Note debug-level lines too, for up to 15 minutes: `{"on": true, "seconds": 600}`, or `{"on": false}` (needs **Allow control**) |

`/debug` takes `stacks=1` for each thread's whole stack, not just where it is now. Its process, threads and heartbeat are read straight away even when the app's own thread is stuck; `main_thread` then says `busy` and `app` is left out, which is usually the clue.

`/debug/log` takes `since` (only lines after this number; each answer gives the newest `seq`), `level` (`DEBUG`, `INFO`, `WARNING` or `ERROR`, and above), `text` (only lines containing it) and `limit` (default 500).

```json
{"seq": 5120, "verbose_s": 0, "records": [
  {"seq": 5120, "at": 1761903331.42, "level": "INFO", "name": "root", "thread": "MainThread",
   "text": "Postcard saved: C:\\Void Compass\\postcards\\Colonia.png"}
]}
```

## Troubleshooting

The usual suspects, and what to do about each.

**Nothing answers.** Is the Local API switched on, and does Settings say **LISTENING**? Is the port the one in your address? Try `http://127.0.0.1:7380/api/v1/ping` in a browser.

**Settings says the port is in use.** Another program has it. Choose another port (for example 7381) and use it in your addresses.

**403 "Web pages may only call the API from this PC".** The page is on a website. Save it as a file on this PC (in OBS, tick **Local file**), or serve it from `localhost`.

**403 "Call the API by address".** Use `127.0.0.1` (or `localhost`, or with other devices allowed your PC's address) rather than a web address that points at your PC.

**403 from another device.** Switch on **Allow other devices**, and let Void Compass through the Windows firewall.

**403 on a POST.** **Allow control** is off.

**409.** The feature you asked for is switched off; the message says where to switch it on.

**The browser source shows nothing.** Open its file in a normal browser and press F12: the console shows what went wrong. Most often the API is off, or the source isn't a local file.

**504.** Void Compass was busy (rebuilding its cache, or loading a long journal). Try again in a moment.

## For developers

How the API works underneath, for anyone building something bigger.

- The API runs inside Void Compass; it starts and stops with it.
- Calls are answered on the app's own thread, one at a time, alongside the command deck, so a call never sees half-changed data. Keep frequent polling to a few times a second at most, or use the event stream.
- Journal events are passed on exactly as written. Their meaning is in Frontier's Player Journal manual.
- `GET /api/v1` lists every endpoint with whether it changes things (`control`): handy for checking what a version supports.
- Browsers: answers carry CORS headers for local pages only (`null` and `file://` origins, OBS's `http://absolute`, and `localhost` or loopback addresses; private network addresses too with other devices allowed). Calls by any other name in `Host` are refused, which stops DNS rebinding.
- Every answer is plain JSON (UTF-8). Times from the game are ISO 8601 UTC; times from Void Compass (`at`) are Unix seconds.
