"""Time capsules and On this day (5.5.3.7; part of the Keepsakes feature
since 5.8.7).

Leave a note for a system on the deck's Time Capsules page; it is handed
back when you next jump in there (by the Watcher, or as a notice), or told
"not yet" when you sealed it for later. On this day: where you were on this
date in years gone by, with the postcards you took that day. The page
keeps its own settings (per commander). Your constellation, once here, is
the Your Constellation example plugin since 5.8.7.
"""
from __future__ import annotations

from datetime import datetime
import logging
import math
import re
import time

from voidcompass.core.platform_support import application_dir, open_path
from voidcompass.exploration.time_capsules import (
    KINDS, WAITS, CapsuleStore, decode, encode, export_file, on_this_day, span_text, years_text,
)

# Arrivals by travel: a capsule waits for you to come back. Logging in where
# it was left opens it only with "Open when I log in there" on.
CAPSULE_ARRIVALS = ("FSDJump", "CarrierJump")

# The page's settings: key -> (kind, choices or (low, high), default).
CAPSULE_SETTINGS = {
    "capsule_delivery": ("choice", ("both", "notice", "watcher"), "both"),
    "capsule_open_on_login": ("bool", None, False),
    "capsule_notice_s": ("choice", (10, 25, 45, 60), 25),
    "capsule_blur_sealed": ("bool", None, True),
    # Sharing (5.5.4): sign what you share; keep what others send unread.
    "capsule_sign_shares": ("bool", None, True),
    "capsule_hide_received": ("bool", None, True),
    "on_this_day_watcher": ("bool", None, True),
}


def setting_value(config, key, spec):
    """A page setting from the config, kept to its choices."""
    kind, choices, default = spec
    value = (config or {}).get(key, default)
    if kind == "bool":
        return value is True or str(value).casefold() in {"1", "true", "on"}
    if kind == "range":
        try:
            return max(choices[0], min(choices[1], int(float(value))))
        except (TypeError, ValueError):
            return default
    if isinstance(default, int):
        try:
            value = int(float(value))
        except (TypeError, ValueError):
            return default
    else:
        value = str(value or "").casefold()
    return value if value in choices else default


def wait_text(seconds):
    """How long until a capsule opens, always with a number ("1 day",
    "3 weeks"): the Watcher may start a sentence with it."""
    days = max(0.0, float(seconds)) / 86400
    if days < 1:
        hours = max(1, math.ceil(days * 24))
        return f"{hours} hour{'' if hours == 1 else 's'}"
    if days < 14:
        whole = math.ceil(days)
        return f"{whole} day{'' if whole == 1 else 's'}"
    if days < 60:
        return f"{math.ceil(days / 7)} weeks"
    if days < 365:
        return f"{math.ceil(days / 30.44)} months"
    years = round(days / 365.25, 1)
    return "1 year" if years <= 1.05 else f"{years:g} years"


def _date_stamp(value):
    """A page's "YYYY-MM-DD" as a unix time at the start of that local day, or None."""
    try:
        return datetime.strptime(str(value or "")[:10], "%Y-%m-%d").timestamp()
    except ValueError:
        return None


class CapsulesPart:
    def _profile_dir(self):
        """The commander's profile folder (the capsules live there)."""
        import os as _os
        return _os.path.dirname(self.core.profile_file("capsules.json"))

    def capsule_store(self):
        store = getattr(self, "_capsule_store", None)
        if store is None:
            store = CapsuleStore(self._profile_dir)
            self._capsule_store = store
        return store

    def _keepsake_setting(self, key):
        return setting_value(self.core.config, key, CAPSULE_SETTINGS[key])

    def _set_keepsake_setting(self, settings, key, value):
        """One setting from the Time Capsules page, kept to its choices and
        saved."""
        spec = settings.get(str(key or ""))
        if spec is None:
            return False
        kind, choices, default = spec
        if kind == "bool":
            checked = value is True or str(value).casefold() in {"1", "true", "on"}
        else:
            try:
                checked = int(float(value)) if isinstance(default, int) else str(value or "").casefold()
            except (TypeError, ValueError):
                return False
            if kind == "range" and not choices[0] <= checked <= choices[1]:
                return False
            if kind == "choice" and checked not in choices:
                return False
        self.core.config[key] = checked
        self.core.save()
        return True

    # -- Arriving ---------------------------------------------------------------
    def _capsule_arrival(self, event, raw, startup_replay=False):
        """A live arrival: open the capsules left for this system, or say
        "not yet" for the ones sealed for later."""
        arrivals = CAPSULE_ARRIVALS + (("Location",) if self._keepsake_setting("capsule_open_on_login") else ())
        if startup_replay or not isinstance(raw, dict):
            return []
        # 5.5.4: a capsule for a station or a body opens when you dock or land there.
        place = None
        if event == "Docked":
            place = str(raw.get("StationName") or "")
        elif event in ("Touchdown", "ApproachBody") and raw.get("Body"):
            place = str(raw.get("Body") or "")
        elif event not in arrivals:
            return []
        system = str(raw.get("StarSystem") or self.core.here()["system"])
        if place is not None:
            return self._capsule_at_place(system, place, raw)
        try:
            arrived = datetime.fromisoformat(str(raw.get("timestamp")).replace("Z", "+00:00")).timestamp()
        except (TypeError, ValueError):
            arrived = time.time()
        store = self.capsule_store()
        try:
            position = raw.get("StarPos")
            if isinstance(position, (list, tuple)) and len(position) >= 3:
                store.set_coords(system, position)  # for the minimap's marks
            opened = store.deliver(system, arrived)
            early = store.early(system, arrived) if not opened else []
            waiting = store.waiting_here(system)
        except Exception as exc:
            logging.debug("Time capsules skipped: %s", exc)
            return []
        for index, capsule in enumerate(opened):
            self._hand_back_capsule(capsule, watcher=index == 0)
        if early:
            soonest = min(float(capsule["not_before"]) for capsule in early)
            self._capsule_not_yet(system, soonest - arrived)
        if waiting and not opened:
            places = sorted({capsule["target"] for capsule in waiting})
            self._notice(f"TIME CAPSULE · {system.upper()}",
                         f"One waits for you at {', '.join(places[:3])}: dock or land there to open it.")
        if opened:
            self.core.publish()
            self.core.redraw_overlay("galaxy_minimap_hud")
        return opened

    def _capsule_at_place(self, system, place, raw):
        """Docked or landed: open any capsule waiting for this place."""
        try:
            arrived = datetime.fromisoformat(str(raw.get("timestamp")).replace("Z", "+00:00")).timestamp()
        except (TypeError, ValueError):
            arrived = time.time()
        try:
            opened = self.capsule_store().deliver(system, arrived, place=place)
        except Exception as exc:
            logging.debug("Time capsules at %s skipped: %s", place, exc)
            return []
        for index, capsule in enumerate(opened):
            self._hand_back_capsule(capsule, watcher=index == 0)
        if opened:
            self.core.publish()
        return opened

    def _watcher_says(self, kind, fields):
        return self.core.say(kind, fields)

    def _notice(self, title, message):
        return self.core.toast(title, message, severity="info", duration=float(self._keepsake_setting("capsule_notice_s")), about={"form": "glass"})

    def _hand_back_capsule(self, capsule, watcher=True):
        """As "Hand capsules back" says: by the Watcher (with a notice when it
        stays quiet), by a notice only, or by the Watcher only. Always in the
        event feed."""
        span = span_text(time.time() - float(capsule.get("left_at") or 0))
        fields = {"note": capsule["note"], "span": span, "system": capsule["system"]}
        # Shared by another commander (5.5.4): said as theirs.
        shared = bool(capsule.get("share_id") and capsule.get("received_at"))
        sender = capsule.get("sender") or "another commander"
        if shared:
            fields["sender"] = sender if not capsule.get("sender") or sender.upper().startswith("CMDR") else f"CMDR {sender}"
        delivery = self._keepsake_setting("capsule_delivery")
        said = self._watcher_says("capsule_shared" if shared else "capsule", fields)             if watcher and delivery != "notice" else None
        if not said and delivery != "watcher":
            title = f"TIME CAPSULE · FROM {fields['sender'].upper()}" if shared else f"TIME CAPSULE · {capsule['system'].upper()}"
            self._notice(title, f"Left {span} ago: {capsule['note']}")
        who = f" by {fields['sender']}" if shared else ""
        self.core.feed("CAPSULE", f"{capsule['system']}, left {span} ago{who}: {capsule['note']}", severity="INFO")

    def _capsule_not_yet(self, system, seconds):
        """Back before a capsule's "Not before…": it's there, not yet."""
        wait = wait_text(seconds)
        delivery = self._keepsake_setting("capsule_delivery")
        said = self._watcher_says("capsule_early", {"system": system, "wait": wait}) if delivery != "notice" else None
        if not said and delivery != "watcher":
            self._notice(f"TIME CAPSULE · {system.upper()}", f"Sealed for later: it opens in {wait}.")

    # -- On this day --------------------------------------------------------------
    def _on_this_day(self):
        """This date in years gone by, worked out once a day."""
        today = datetime.now().astimezone()
        key = (today.strftime("%Y-%m-%d"), self.core.profile())
        cached = getattr(self, "_on_this_day_cache", None)
        if cached and cached[0] == key:
            return cached[1]
        days = on_this_day(self._history_rows(), today)
        self._on_this_day_cache = (key, days)
        return days

    def _history_rows(self):
        history = self.core.travel_history()
        if history is None:
            return []
        with history.lock:
            return list(history.rows)

    def _on_this_day_watcher(self, startup_replay=False):
        """The first live jump of the day: the Watcher may look back."""
        if startup_replay or not self._keepsake_setting("on_this_day_watcher"):
            return None
        try:
            days = self._on_this_day()
        except Exception as exc:
            logging.debug("On this day skipped: %s", exc)
            return None
        if not days:
            return None
        return self._watcher_says("on_this_day", {"ago": years_text(days[0]["years"]).capitalize(), "system": days[0]["first"]})

    # -- The Galaxy Minimap's marks ---------------------------------------------
    def _capsule_marks(self):
        """Where the sealed capsules are, as [x, z], for the minimap: their
        own coordinates, or the travel history's last visit there."""
        try:
            sealed = [row for row in self.capsule_store().rows() if not row.get("opened_at")]
        except Exception:
            return []
        if not sealed:
            return []
        wanted = {str(row["system"]).casefold() for row in sealed if not row.get("coords")}
        found = {}
        if wanted:
            for row in reversed(self._history_rows()):
                key = str(row[1]).casefold()
                if key in wanted and key not in found:
                    found[key] = [row[2], row[3], row[4]]
                    if len(found) == len(wanted):
                        break
        marks = []
        for row in sealed:
            coords = row.get("coords") or found.get(str(row["system"]).casefold())
            if coords:
                marks.append([round(float(coords[0]), 1), round(float(coords[2]), 1)])
        return marks

    # -- The deck's Time Capsules page ----------------------------------------
    def _html_capsules_workspace(self):
        now = time.time()
        rows = self.capsule_store().rows()
        sealed, opened, received = [], [], []
        hide_received = self._keepsake_setting("capsule_hide_received")
        for row in rows:
            entry = {"id": row["id"], "system": row["system"], "note": row["note"], "left_from": row.get("left_from") or "",
                     "left_at": row.get("left_at"), "left_ago": span_text(now - float(row.get("left_at") or now)),
                     # 5.5.4: its kind, the station or body it waits for, and who shared it.
                     "kind": row.get("kind") or "note", "target": row.get("target") or "",
                     "sender": row.get("sender") or "", "shared": bool(row.get("received_at"))}
            if row.get("opened_at"):
                entry.update(opened_at=row["opened_at"], waited=span_text(float(row["opened_at"]) - float(row.get("left_at") or 0)))
                opened.append(entry)
                continue
            if row.get("not_before") and float(row["not_before"]) > now:
                entry["opens_in"] = wait_text(float(row["not_before"]) - now)
                entry["opens_on"] = datetime.fromtimestamp(float(row["not_before"])).strftime("%d %b %Y").lstrip("0")
            if entry["shared"]:
                if hide_received:
                    entry["note"], entry["hidden"] = "", True  # unread until you get there
                received.append(entry)
            else:
                sealed.append(entry)
        oldest = min((float(row.get("left_at") or now) for row in sealed + received), default=None)
        days = [dict(day, ago=years_text(day["years"])) for day in self._on_this_day()]
        # The postcards you took on this date, by year.
        cards = {}
        album = self.postcard_album
        if callable(album) and days:
            today = datetime.now()
            years = {day["date"][:4] for day in days}
            try:
                for card in album().rows():
                    taken = datetime.fromtimestamp(float(card["at"]))
                    if (taken.month, taken.day) == (today.month, today.day) and str(taken.year) in years:
                        cards.setdefault(str(taken.year), []).append({"id": card["id"], "title": card["title"]})
            except Exception as exc:
                logging.debug("On this day postcards skipped: %s", exc)
        for day in days:
            day["postcards"] = cards.get(day["date"][:4], [])[:6]
        return {
            "here": self.core.here()["system"],
            "sealed": sealed,
            "opened": opened,
            "received": received,
            "on_this_day": days,
            "today": datetime.now().strftime("%d %B").lstrip("0"),
            "waits": list(WAITS),
            "kinds": list(KINDS),
            "settings": {key: self._keepsake_setting(key) for key in CAPSULE_SETTINGS},
            "minimap": bool(setting_value(self.core.config, "galaxy_minimap_capsules", ("bool", None, True))),
            # The vault (5.5.4): its figures, and sharing in progress.
            "vault": {"sealed": len(sealed), "received": len(received), "opened": len(opened),
                      "oldest": span_text(now - oldest) if oldest else "",
                      "longest_wait": max((row["waited"] for row in opened), key=len, default="")},
            "share": dict(getattr(self, "_capsule_shared_out", None) or {}),
            "preview": dict(getattr(self, "_capsule_preview", None) or {}),
            "sender": self._capsule_sender(),
        }

    def _capsule_sender(self):
        """Who signs the capsules you share: your name, unless you'd rather not."""
        if not self._keepsake_setting("capsule_sign_shares"):
            return ""
        return str(self.core.commander()["name"] or self.core.config.get("active_commander_name") or "")[:60]

    @staticmethod
    def capsule_folder():
        return application_dir() / "capsules"

    def _capsule_share(self, ids, as_file=False):
        """A code (copied for you) or a .vccapsule file for these capsules."""
        rows = [row for row in self.capsule_store().find(ids) if not row.get("received_at")]
        if not rows:
            self._capsule_shared_out = {"error": "Choose capsules of your own to share."}
            return False
        sender = self._capsule_sender()
        systems = sorted({row["system"] for row in rows})
        if as_file:
            folder = self.capsule_folder()
            stamp = datetime.now().strftime("%Y-%m-%d")
            name = re.sub(r"[^A-Za-z0-9 _-]", "", systems[0] if len(systems) == 1 else "capsule pack").strip() or "capsule"
            path = folder / f"{name} {stamp}.vccapsule"
            try:
                folder.mkdir(parents=True, exist_ok=True)
                path.write_text(export_file(rows, sender), encoding="utf-8")
            except OSError as exc:
                self._capsule_shared_out = {"error": f"The file couldn't be saved: {exc}"}
                return False
            self._capsule_shared_out = {"file": str(path), "name": path.name, "count": len(rows)}
            return True
        code = encode(rows, sender)
        where = systems[0] if len(systems) == 1 else f"{len(systems)} systems"
        who = f" from CMDR {sender}" if sender else ""
        message = (f"📦 {'A time capsule' if len(rows) == 1 else f'{len(rows)} time capsules'} for {where}{who}. "
                   f"Paste this into Void Compass › Time Capsules › RECEIVE, then go and find it: {code}")
        copied = self.core.copy(message)
        self._capsule_shared_out = {"code": code, "message": message, "count": len(rows), "copied": copied}
        return True

    def _handle_capsules_command(self, operation, payload):
        payload = payload or {}
        store = self.capsule_store()
        if operation == "leave":
            here = self.core.here()["system"]
            system = str(payload.get("system") or "").strip() or here
            coords = self.core.here()["coords"] if system.casefold() == here.casefold() else None
            wait = str(payload.get("wait") or "none")
            capsule = store.leave(system, payload.get("note"), here=here, wait=wait if wait in WAITS else "none",
                                  coords=coords, kind=str(payload.get("kind") or "note"),
                                  target=str(payload.get("target") or ""), opens_on=_date_stamp(payload.get("opens_on")))
            if capsule:
                self.core.feed("CAPSULE", f"Time capsule sealed for {capsule['system']}", severity="INFO")
                self.core.redraw_overlay("galaxy_minimap_hud")
            return bool(capsule)
        if operation == "remove":
            done = store.remove(str(payload.get("id") or ""))
            if done:
                self.core.redraw_overlay("galaxy_minimap_hud")
            return done
        if operation == "set":
            return self._set_keepsake_setting(CAPSULE_SETTINGS, payload.get("key"), payload.get("value"))
        # 5.5.4: open again later, share, export, receive.
        if operation == "reseal":
            wait = str(payload.get("wait") or "month")
            return bool(store.reseal(str(payload.get("id") or ""), wait=wait if wait in WAITS else "month",
                                     opens_on=_date_stamp(payload.get("opens_on"))))
        ids = [str(value) for value in (payload.get("ids") or [payload.get("id")]) if value][:50]
        if operation == "share":
            return self._capsule_share(ids)
        if operation == "export":
            return self._capsule_share(ids, as_file=True)
        if operation == "open_folder":
            folder = self.capsule_folder()
            folder.mkdir(parents=True, exist_ok=True)
            return open_path(folder)
        if operation == "copy_share":
            message = (getattr(self, "_capsule_shared_out", None) or {}).get("message")
            return bool(message and self.core.copy(message))
        if operation == "clear_share":
            self._capsule_shared_out = None
            return True
        if operation in ("preview", "receive"):
            capsules, problem = decode(str(payload.get("text") or "")[:200_000])
            if operation == "preview" or problem:
                self._capsule_preview = {
                    "problem": problem, "count": len(capsules),
                    "senders": sorted({capsule["sender"] for capsule in capsules if capsule["sender"]}),
                    "systems": sorted({capsule["system"] for capsule in capsules})[:12],
                    "targets": sum(1 for capsule in capsules if capsule["target"]),
                    "waiting": sum(1 for capsule in capsules if capsule["not_before"] and capsule["not_before"] > time.time()),
                }
                return not problem
            added = store.receive(capsules)
            self._capsule_preview = {"received": added, "skipped": len(capsules) - added}
            if added:
                self.core.feed("CAPSULE", f"Received {added} time capsule{'' if added == 1 else 's'} from another commander",
                     severity="INFO")
            if added:
                self.core.redraw_overlay("galaxy_minimap_hud")
            return added > 0
        if operation == "clear_preview":
            self._capsule_preview = None
            return True
        return False
