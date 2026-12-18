"""A new version unzipped into a new folder, and the folder you used before (5.9.1).

Void Compass keeps everything beside VoidCompass.exe, so a release unzipped somewhere new starts with nothing: no
commanders, no crew, no history. The in-app update, and a zip unpacked over the old folder, keep it all. In a new
folder, first-time setup offers to bring it all over from the one you used before. That folder is found among the
ones this PC has run Void Compass from (each start notes its folder in %LOCALAPPDATA%\\VoidCompass\\installs.json),
or among Void Compass folders beside this one, for one from before that note was kept."""

from __future__ import annotations

import json
import logging
import os
from pathlib import Path
import re
import shutil
import time

from voidcompass.core import app_backups

REGISTRY_NAME = "installs.json"
MAX_RECORDS = 20
# Not brought over: made again, half an update, or the old folder's own backups (they stay where they are).
SKIP_TOP = frozenset({"backups", "updates", "logs", "cache", "webview", "__pycache__", "_internal"})
SKIP_PATHS = frozenset({"models/llm"})
EXE_NAME = "VoidCompass.exe"


def registry_path():
    base = os.environ.get("LOCALAPPDATA")
    return Path(base) / "VoidCompass" / REGISTRY_NAME if base else None


def _same(a, b):
    try:
        return os.path.normcase(str(Path(a).resolve())) == os.path.normcase(str(Path(b).resolve()))
    except OSError:
        return False


def _records(registry):
    try:
        data = json.loads(Path(registry).read_text(encoding="utf-8"))
        rows = data.get("installs") if isinstance(data, dict) else None
        return [row for row in rows or () if isinstance(row, dict) and row.get("path")]
    except (OSError, ValueError, TypeError):
        return []


def record(base, version, registry=None, now=None):
    """Note ``base`` as a folder Void Compass runs from (packaged runs; the caller checks)."""
    registry = Path(registry) if registry else registry_path()
    if registry is None:
        return False
    rows = [row for row in _records(registry) if not _same(row["path"], base)][:MAX_RECORDS - 1]
    rows.insert(0, {"path": str(Path(base).resolve()), "version": str(version or ""),
                    "seen": time.time() if now is None else now})
    try:
        registry.parent.mkdir(parents=True, exist_ok=True)
        temporary = registry.with_name(registry.name + ".tmp")
        temporary.write_text(json.dumps({"installs": rows}, indent=2), encoding="utf-8")
        os.replace(temporary, registry)
        return True
    except OSError:
        return False


def has_data(folder):
    """A Void Compass folder with someone's data in it: the app, its config and a commander's profile."""
    folder = Path(folder)
    try:
        if not (folder / EXE_NAME).is_file() or not (folder / "config.json").is_file():
            return False
        return any(profile.is_dir() and any(profile.iterdir()) for profile in (folder / "profiles").iterdir())
    except OSError:
        return False


def fresh(base):
    """A folder that hasn't been set up: no config.json yet."""
    return not (Path(base) / "config.json").exists()


def _ours(name):
    return "voidcompass" in re.sub(r"[^a-z]", "", name.casefold())


def _children(folder, limit):
    try:
        with os.scandir(folder) as entries:
            found = []
            for entry in entries:
                if len(found) >= limit:
                    break
                if entry.is_dir(follow_symlinks=False) and _ours(entry.name):
                    found.append(Path(entry.path))
            return found
    except OSError:
        return []


def _beside(base):
    """Void Compass folders next to this one, and one level inside them (Windows' Extract All makes
    VoidCompass-v5.8.9-Windows-x64\\VoidCompass-v5.8.9-Windows-x64)."""
    base = Path(base).resolve()
    seen = []
    for parent in (base.parent, base.parent.parent):
        if parent == base or parent in seen:
            continue
        seen.append(parent)
        for child in _children(parent, 200):
            yield child
            yield from _children(child, 20)


def describe(folder, version=""):
    """What the setup screen says about an earlier folder: the version that last ran with its data, then the one
    noted, then the one its manifest says is installed."""
    folder = Path(folder)
    try:
        version = str(json.loads((folder / "config.json").read_text(encoding="utf-8")).get("last_app_version") or "") or version
    except (OSError, ValueError, AttributeError):
        pass
    if not version:
        try:
            version = str(json.loads((folder / "RELEASE_MANIFEST.json").read_text(encoding="utf-8")).get("version") or "")
        except (OSError, ValueError, AttributeError):
            pass
    try:
        used = (folder / "config.json").stat().st_mtime
    except OSError:
        used = 0.0
    return {"path": str(folder), "version": version, "commanders": app_backups._commanders(folder)[:6], "used": used}


def candidates(base, registry=None):
    """Earlier folders with data in them, most recently used first."""
    registry = Path(registry) if registry else registry_path()
    found, versions = [], {}
    for row in _records(registry) if registry else ():
        found.append(Path(row["path"]))
        versions[os.path.normcase(str(Path(row["path"])))] = str(row.get("version") or "")
    found.extend(_beside(base))
    out, seen = [], set()
    for folder in found:
        key = os.path.normcase(str(folder))
        if key in seen or _same(folder, base):
            continue
        seen.add(key)
        if has_data(folder):
            out.append(describe(folder, versions.get(key, "")))
    out.sort(key=lambda row: row["used"], reverse=True)
    return out


def offer(base, registry=None):
    """The earlier folder setup offers to bring over, or None (not a new folder, or none found)."""
    try:
        if not fresh(base):
            return None
        found = candidates(base, registry)
        return found[0] if found else None
    except Exception:
        logging.exception("Looking for an earlier Void Compass folder failed")
        return None


def user_items(source):
    """[(path, relative, size)]: everything in the old folder that's yours. Not its release's own files, nor what's
    made again; config.json comes last, so a copy cut short leaves the new folder still new."""
    source = Path(source)
    shipped = app_backups.shipped_files(source)
    shipped_dirs = frozenset() if (source / "RELEASE_MANIFEST.json").is_file() else app_backups.SHIPPED_DIRS
    items, last = [], []
    for folder, dirs, files in os.walk(source):
        here = Path(folder)
        prefix = "" if here == source else here.relative_to(source).as_posix() + "/"
        dirs[:] = sorted(name for name in dirs if (prefix + name).split("/", 1)[0] not in SKIP_TOP | shipped_dirs
                         and prefix + name not in SKIP_PATHS and not (here / name).is_symlink())
        for name in sorted(files):
            relative = prefix + name
            path = here / name
            if relative in shipped or name in app_backups.SKIP_NAMES or name.endswith((".tmp", ".partial")) \
                    or path.is_symlink():
                continue
            try:
                size = path.stat().st_size
            except OSError:
                continue
            (last if relative == "config.json" else items).append((path, relative, size))
    return items + last


def bring_over(source, target, progress=None):
    """Copy everything that's yours from ``source`` into ``target``. ``progress(done_bytes, total_bytes)`` is called
    as it goes. Returns {"files", "bytes"}; raises OSError when a copy fails."""
    if not has_data(source):
        raise ValueError("That folder has no Void Compass data in it.")
    if _same(source, target):
        raise ValueError("That's this folder.")
    items = user_items(source)
    total = sum(size for _path, _relative, size in items)
    done = 0
    target = Path(target)
    for path, relative, size in items:
        destination = target.joinpath(*relative.split("/"))
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, destination)
        done += size
        if progress:
            progress(done, total)
    logging.info("Brought %d files (%.0f MB) over from %s", len(items), total / 1e6, source)
    return {"files": len(items), "bytes": total}
