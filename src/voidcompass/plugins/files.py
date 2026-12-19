"""A plugin's own files (5.8.7), kept for each commander in their profile folder:
profiles/<commander>/plugin-files/<plugin id>/. Nowhere else on the PC: a name is a
file inside that folder (up to four folders deep), never a path out of it.

For what vc.storage (one JSON value per key, 1 MB in all) can't hold: config files,
exports, caches, pictures.
"""
from __future__ import annotations

import os
from pathlib import Path
import re
import threading
import time

MAX_FILE = 8 * 1024 * 1024
MAX_TOTAL = 64 * 1024 * 1024
PART = r"[A-Za-z0-9][A-Za-z0-9 _.\-]{0,99}"
NAME = re.compile(rf"^{PART}(/{PART}){{0,4}}$")
RESERVED = re.compile(r"^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$", re.I)


class FilesError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status, self.message = status, message


def _put(part, path):
    """``part`` in the place of ``path``. Windows refuses while anything has that open: a virus check, or a backup, lets go in a moment."""
    for wait in (.05, .1, .2, .4):
        try:
            return os.replace(part, path)
        except PermissionError:
            time.sleep(wait)
    os.replace(part, path)


class PluginFiles:
    # Reading and writing take turns, for every plugin: each call makes one of these, and a plugin's page and its overlay can both be
    # at the same file (6.0.1).
    lock = threading.Lock()

    def __init__(self, folder):
        self.folder = Path(folder)

    def path(self, name):
        name = str(name or "").replace("\\", "/").strip()
        parts = name.split("/")
        if (not NAME.match(name) or any(part.endswith((".", " ")) or RESERVED.match(part) for part in parts)):
            raise FilesError(400, f"{name!r} isn't a file name (letters, numbers, spaces, _ . -, and / for its folders)")
        path = self.folder.joinpath(*parts)
        try:
            path.resolve().relative_to(self.folder.resolve())
        except ValueError:
            raise FilesError(400, "A plugin's files stay in its own folder")
        return path

    def _total(self):
        return sum(item.stat().st_size for item in self.folder.rglob("*") if item.is_file()) if self.folder.is_dir() else 0

    def write(self, name, data):
        path = self.path(name)
        if len(data) > MAX_FILE:
            raise FilesError(413, f"A file is at most {MAX_FILE // 1048576} MB")
        with self.lock:
            existing = path.stat().st_size if path.is_file() else 0
            if self._total() - existing + len(data) > MAX_TOTAL:
                raise FilesError(413, f"A plugin keeps at most {MAX_TOTAL // 1048576} MB of files for each commander")
            path.parent.mkdir(parents=True, exist_ok=True)
            part = path.with_name(path.name + ".part")
            part.write_bytes(data)
            _put(part, path)
        return {"name": self._name(path), "bytes": len(data)}

    def read(self, name):
        path = self.path(name)
        with self.lock:
            if not path.is_file():
                raise FilesError(404, f"No file {name!r}")
            return path.read_bytes()

    def remove(self, name):
        path = self.path(name)
        with self.lock:
            if not path.is_file():
                return False
            path.unlink()
            for parent in path.parents:
                if parent == self.folder or not parent.is_dir() or any(parent.iterdir()):
                    break
                parent.rmdir()
        return True

    def _name(self, path):
        return path.relative_to(self.folder).as_posix()

    def list(self):
        if not self.folder.is_dir():
            return []
        rows = []
        for item in sorted(self.folder.rglob("*")):
            if item.is_file() and not item.name.endswith(".part"):
                stat = item.stat()
                rows.append({"name": self._name(item), "bytes": stat.st_size,
                             "modified": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(stat.st_mtime))})
        return rows

    def usage(self):
        return {"bytes": self._total(), "max": MAX_TOTAL}
