"""Installing a plugin from a zip (5.8.7), and updating one: into the plugins folder, never anywhere else.

A zip holds one plugin: its plugin.json at the top, or in one folder at the top. Nothing in it may point outside
(absolute paths, .., drive letters, links), and it unpacks to a scratch folder first. Replacing a plugin keeps
the version it replaces in plugins/.previous/ (one each), so an update can be put back by hand; what it saved for
you (its saved/ folder) moves into the new version.
"""
from __future__ import annotations

import io
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import stat
import zipfile

from voidcompass.plugins import manifest as manifests

MAX_ZIP = 64 * 1024 * 1024
MAX_FILES = 2000
MAX_UNPACKED = 256 * 1024 * 1024
IGNORED = ("__MACOSX/", ".DS_Store", "Thumbs.db")


class InstallError(Exception):
    def __init__(self, message, plugin_id=""):
        super().__init__(message)
        self.message, self.plugin_id = message, plugin_id


def _members(bundle):
    rows = []
    for info in bundle.infolist():
        name = info.filename.replace("\\", "/")
        if info.is_dir() or any(part in name for part in IGNORED):
            continue
        if stat.S_ISLNK(info.external_attr >> 16):
            raise InstallError(f"{name} is a link: a plugin's zip holds plain files")
        path = PurePosixPath(name)
        if path.is_absolute() or ".." in path.parts or ":" in name or name.startswith("/"):
            raise InstallError(f"{name} points outside the plugin")
        rows.append((info, path))
    if len(rows) > MAX_FILES:
        raise InstallError(f"A plugin holds at most {MAX_FILES} files")
    if sum(info.file_size for info, _path in rows) > MAX_UNPACKED:
        raise InstallError(f"A plugin unpacks to at most {MAX_UNPACKED // 1048576} MB")
    return rows


def peek(data):
    """(plugin id, version, name) of the plugin in a zip, or raises InstallError."""
    _bundle, rows, prefix, info = _open(data)
    return info["id"], info["version"], info["name"]


def _open(data):
    if len(data) > MAX_ZIP:
        raise InstallError(f"A plugin's zip is at most {MAX_ZIP // 1048576} MB")
    try:
        bundle = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        raise InstallError("That isn't a zip")
    rows = _members(bundle)
    tops = sorted((path for _info, path in rows if path.name == manifests.MANIFEST and len(path.parts) <= 2),
                  key=lambda path: len(path.parts))
    if not tops:
        raise InstallError("There's no plugin.json in it (at the top, or in one folder at the top)")
    prefix = tops[0].parent.parts
    if any(path.parts[:len(prefix)] != prefix for _info, path in rows):
        raise InstallError("It holds more than one plugin's folder")
    try:
        raw = json.loads(bundle.read(next(info for info, path in rows if path == tops[0])).decode("utf-8-sig"))
    except (UnicodeDecodeError, ValueError):
        raise InstallError("Its plugin.json can't be read")
    plugin_id = str((raw or {}).get("id") or "")
    if not manifests.ID_PATTERN.match(plugin_id):
        raise InstallError("Its plugin.json has no id Void Compass can use")
    return bundle, rows, prefix, {"id": plugin_id, "version": str(raw.get("version") or ""), "name": str(raw.get("name") or plugin_id)}


def install(data, plugins_root, replace=False):
    """Unpacks a plugin's zip into plugins_root/<id>. {"id", "version", "replaced"}; raises InstallError."""
    bundle, rows, prefix, info = _open(data)
    root = Path(plugins_root)
    root.mkdir(parents=True, exist_ok=True)
    target = root / info["id"]
    if target.exists() and not replace:
        raise InstallError(f"{info['name']} is installed already", info["id"])
    scratch = root / f".installing-{info['id']}"
    shutil.rmtree(scratch, ignore_errors=True)
    carried = False
    try:
        for member, path in rows:
            relative = PurePosixPath(*path.parts[len(prefix):])
            out = scratch.joinpath(*relative.parts)
            out.resolve().relative_to(scratch.resolve())
            out.parent.mkdir(parents=True, exist_ok=True)
            with bundle.open(member) as source, open(out, "wb") as sink:
                shutil.copyfileobj(source, sink)
        replaced = target.exists()
        if replaced and (target / "saved").is_dir():
            # 5.8.7: your cards, pictures and videos stay with the plugin, whatever version it is.
            shutil.rmtree(scratch / "saved", ignore_errors=True)
            os.replace(target / "saved", scratch / "saved")
            carried = True
        if replaced:
            previous = root / ".previous" / info["id"]
            shutil.rmtree(previous, ignore_errors=True)
            previous.parent.mkdir(parents=True, exist_ok=True)
            os.replace(target, previous)
        os.replace(scratch, target)
    except (OSError, ValueError) as exc:
        if carried and (scratch / "saved").is_dir():
            # What it saved goes back where it was before the scratch folder goes.
            home = target if target.is_dir() else root / ".previous" / info["id"]
            if home.is_dir() and not (home / "saved").exists():
                os.replace(scratch / "saved", home / "saved")
        shutil.rmtree(scratch, ignore_errors=True)
        raise InstallError(f"It couldn't be unpacked: {exc}", info["id"])
    return {"id": info["id"], "version": info["version"], "replaced": replaced}


def newer(version, than):
    """Whether ``version`` is newer than ``than`` (dotted numbers; anything else compares as text)."""
    def parts(value):
        out = []
        for part in str(value or "").split("."):
            out.append((0, int(part), "") if part.isdigit() else (1, 0, part))
        return out
    return parts(version) > parts(than)
