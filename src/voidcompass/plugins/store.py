"""Each plugin's own data and settings, per commander (5.8.7).

One JSON file per plugin in the commander's profile (plugins/<id>.json):
{"settings": {...}, "data": {key: value}}. Kept small (a plugin is not a
database), written whole and atomically, read once.
"""
from __future__ import annotations

import json
import logging
import os
import threading

MAX_BYTES = 1024 * 1024
MAX_KEY = 80


class StoreFull(ValueError):
    pass


class PluginStore:
    def __init__(self, path):
        self.path = str(path)
        self.lock = threading.RLock()
        self.state = {"settings": {}, "data": {}}
        try:
            with open(self.path, encoding="utf-8") as handle:
                loaded = json.load(handle)
            if isinstance(loaded, dict):
                self.state["settings"] = dict(loaded.get("settings") or {})
                self.state["data"] = dict(loaded.get("data") or {})
        except (OSError, ValueError):
            pass

    def _save(self):
        text = json.dumps(self.state, ensure_ascii=False, separators=(",", ":"))
        if len(text.encode("utf-8")) > MAX_BYTES:
            raise StoreFull(f"A plugin keeps at most {MAX_BYTES // 1024} KB")
        folder = os.path.dirname(self.path)
        try:
            if folder:
                os.makedirs(folder, exist_ok=True)
            with open(self.path + ".part", "w", encoding="utf-8") as handle:
                handle.write(text)
            os.replace(self.path + ".part", self.path)
        except OSError as exc:
            logging.warning("Plugin data not saved (%s): %s", os.path.basename(self.path), exc)

    def get(self, key=None):
        with self.lock:
            data = self.state["data"]
            return json.loads(json.dumps(data if key is None else data.get(str(key))))

    def set(self, key, value):
        key = str(key)[:MAX_KEY]
        with self.lock:
            before = self.state["data"].get(key, None)
            had = key in self.state["data"]
            if value is None:
                self.state["data"].pop(key, None)
            else:
                self.state["data"][key] = json.loads(json.dumps(value))
            try:
                self._save()
            except StoreFull:
                if had:
                    self.state["data"][key] = before
                else:
                    self.state["data"].pop(key, None)
                raise
        return True

    def settings(self, manifest):
        """Its settings: what you chose, else the manifest's defaults, each as its type."""
        from voidcompass.plugins.manifest import coerce_setting
        with self.lock:
            chosen = dict(self.state["settings"])
        return {spec["key"]: coerce_setting(spec, chosen[spec["key"]]) if spec["key"] in chosen else spec["default"]
                for spec in manifest.settings}

    def set_setting(self, manifest, key, value):
        from voidcompass.plugins.manifest import coerce_setting
        spec = next((row for row in manifest.settings if row["key"] == key), None)
        if spec is None:
            return None
        with self.lock:
            self.state["settings"][key] = coerce_setting(spec, value)
            self._save()
            return self.state["settings"][key]
