"""Everything Void Compass keeps for you, backed up as it closes (5.9.1).

It all lives beside VoidCompass.exe: config.json, each commander's profile (their history, settings and crew: every
companion's memory, story and the counts it keeps), plugins and their settings, Helm's bindings and the rest. As the
app closes, whatever of it isn't part of the release is zipped into backups/VoidCompass-<when>.zip. Ten are kept: the
five newest, and before those the last of each earlier day, so a day of restarts can't push out last week's.

Left out: what can be fetched or made again (logs, caches, WebView2's own folder, downloaded voices and speech models,
an update being installed, the backups themselves) and the pictures you've saved (postcards, Void Wrapped, album art).

RESTORE (Settings › Diagnostics) puts one back at the next start, before anything is opened: what's there then is
backed up first, then each top-level item the backup holds (config.json, profiles, plugins...) replaces the one in
the folder. Anything the backup doesn't hold is left alone."""

from __future__ import annotations

from datetime import datetime
import json
import logging
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import sqlite3
import sys
import tempfile
import time
import zipfile

from voidcompass.core.platform_support import application_dir
from voidcompass.core.version import APP_VERSION

KEEP = 10
KEEP_NEWEST = 5
FOLDER = "backups"
INFO_NAME = "backup.json"
RESULT_NAME = "last_backup.json"
RESTORE_MARKER = ".app_restore.json"
RESTORE_RESULT = "last_restore.json"
NAME = re.compile(r"^VoidCompass-(\d{8}-\d{6})(?:-\d+)?\.zip$")
# Beside the exe but not backed up: made or fetched again, or too big to keep ten of.
# _internal is the app itself (6.0.1, the folder build): Python and its files, never yours.
SKIP_TOP = frozenset({"backups", "updates", "logs", "cache", "webview", "models", "voice", "postcards", "wrapped",
                      "__pycache__", "_internal"})
SKIP_PATHS = frozenset({"music/art"})
SKIP_SUFFIXES = (".tmp", ".partial", "-wal", "-shm", "-journal")
SKIP_NAMES = frozenset({"session.active", RESTORE_MARKER, ".profile_restore.json"})
# What a release ships, for an install without its RELEASE_MANIFEST.json.
SHIPPED_NAMES = frozenset({"VoidCompass.exe", "RELEASE_MANIFEST.json", "README.md", "API.md", "PLUGINS.md", "LICENSE",
                           "START_HERE.txt", "THIRD_PARTY_NOTICES.md", "UPDATE_LOG.md"})
SHIPPED_DIRS = frozenset({"assets", "docs", "plugin_examples"})
SQLITE_SUFFIXES = frozenset({".db", ".sqlite", ".sqlite3"})
MAX_FILE_BYTES = 1 << 30


def supported() -> bool:
    """Only the packaged app keeps its data beside itself; a source checkout is the whole project."""
    return bool(getattr(sys, "frozen", False))


def _root(base=None) -> Path:
    return Path(base or application_dir())


def shipped_files(root) -> set:
    """The release's own files in this folder (its manifest), as relative paths."""
    names = set(SHIPPED_NAMES)
    try:
        manifest = json.loads((Path(root) / "RELEASE_MANIFEST.json").read_text(encoding="utf-8"))
        names.update(str(name).replace("\\", "/") for name in (manifest.get("files") or {}))
    except (OSError, ValueError, AttributeError):
        pass
    return names


def _shipped_dirs(root):
    # With a manifest, the shipped folders' files are listed one by one (and anything else in them is yours).
    return frozenset() if (Path(root) / "RELEASE_MANIFEST.json").is_file() else SHIPPED_DIRS


def _skip_dir(relative, shipped_dirs):
    top = relative.split("/", 1)[0]
    return top in SKIP_TOP or top in shipped_dirs or relative in SKIP_PATHS or relative.startswith(".restore-old")


def _skip_file(relative, shipped):
    name = relative.rsplit("/", 1)[-1]
    return relative in shipped or name in SKIP_NAMES or name.endswith(SKIP_SUFFIXES)


def included_files(base=None):
    """[(path, relative)] for every file beside the exe that is yours, in a stable order."""
    root = _root(base)
    shipped, shipped_dirs = shipped_files(root), _shipped_dirs(root)
    found = []
    for folder, dirs, files in os.walk(root):
        here = Path(folder)
        prefix = "" if here == root else here.relative_to(root).as_posix() + "/"
        dirs[:] = sorted(name for name in dirs if not _skip_dir(prefix + name, shipped_dirs)
                         and not (here / name).is_symlink())
        for name in sorted(files):
            relative = prefix + name
            path = here / name
            if _skip_file(relative, shipped) or path.is_symlink():
                continue
            try:
                if path.stat().st_size > MAX_FILE_BYTES:
                    logging.info("Backups leave out %s: over 1 GB", relative)
                    continue
            except OSError:
                continue
            found.append((path, relative))
    return found


def _commanders(root):
    """The commanders in a folder's config.json, by name."""
    try:
        config = json.loads((Path(root) / "config.json").read_text(encoding="utf-8"))
        profiles = config.get("commander_profiles") or {}
    except (OSError, ValueError, AttributeError):
        return []
    names = [str((profile or {}).get("commander_name") or "") for profile in profiles.values() if isinstance(profile, dict)]
    return sorted({name for name in names if name and name.casefold() != "unknown commander"}, key=str.casefold)


def _copy_database(path, copy):
    """A consistent copy of a SQLite file (its write-ahead log included) at ``copy``, or None when it isn't one."""
    try:
        # mode=rw: never create an empty database where one has just gone.
        source = sqlite3.connect(f"{path.resolve().as_uri()}?mode=rw", uri=True, timeout=10.0)
        try:
            target = sqlite3.connect(str(copy))
            try:
                source.backup(target)
            finally:
                target.close()
        finally:
            source.close()
        return copy
    except sqlite3.Error:
        copy.unlink(missing_ok=True)
        return None


def backups(base=None):
    """[(when, path)] of the backups made, newest first."""
    folder = _root(base) / FOLDER
    rows = []
    try:
        entries = list(folder.iterdir())
    except OSError:
        return rows
    for path in entries:
        match = NAME.match(path.name)
        if match and path.is_file():
            try:
                rows.append((datetime.strptime(match.group(1), "%Y%m%d-%H%M%S"), path))
            except ValueError:
                continue
    rows.sort(key=lambda row: (row[0], row[1].name), reverse=True)
    return rows


def prune(base=None, keep=KEEP, newest=KEEP_NEWEST, protect=()):
    """Keep the ``newest`` backups, then the last of each earlier day, up to ``keep`` in all."""
    protect = {Path(path).resolve() for path in protect}
    kept, days = [], set()
    rows = backups(base)
    for index, (when, path) in enumerate(rows):
        if len(kept) < keep and (index < newest or when.date() not in days):
            kept.append(path)
            days.add(when.date())
    for _when, path in rows:
        if path not in kept and path.resolve() not in protect:
            try:
                path.unlink()
            except OSError:
                logging.warning("Could not remove the old backup %s", path.name)
    # Leftovers of a backup cut short. (A .restore-old- folder is never cleared here: one that outlives its restore
    # holds what couldn't be put back.)
    folder = _root(base) / FOLDER
    for leftover in list(folder.glob("*.partial")) + list(folder.glob("scratch-*")):
        try:
            if time.time() - leftover.stat().st_mtime > 3600:
                shutil.rmtree(leftover) if leftover.is_dir() else leftover.unlink()
        except OSError:
            pass
    return kept


def make_backup(base=None, reason="close", keep=KEEP, now=None, protect=()):
    """Zip everything that's yours into backups/, then keep the ones worth keeping. Returns the backup's path."""
    root = _root(base)
    folder = root / FOLDER
    folder.mkdir(parents=True, exist_ok=True)
    now = time.time() if now is None else now
    stamp = time.strftime("%Y%m%d-%H%M%S", time.localtime(now))
    target, number = folder / f"VoidCompass-{stamp}.zip", 1
    while target.exists():
        number += 1
        target = folder / f"VoidCompass-{stamp}-{number}.zip"
    partial = target.with_name(target.name + ".partial")
    files = included_files(root)
    skipped = []
    started = time.monotonic()
    scratch = Path(tempfile.mkdtemp(prefix="scratch-", dir=folder))
    try:
        with zipfile.ZipFile(partial, "w", zipfile.ZIP_DEFLATED, compresslevel=6, strict_timestamps=False) as bundle:
            for index, (path, relative) in enumerate(files):
                try:
                    copy = (_copy_database(path, scratch / f"{index}-{path.name}")
                            if path.suffix.casefold() in SQLITE_SUFFIXES else None)
                    bundle.write(copy or path, relative)
                    if copy:
                        copy.unlink(missing_ok=True)
                except OSError as exc:
                    # Gone since the list was made, or held open by something else: the rest still count.
                    skipped.append(relative)
                    logging.warning("Backup left out %s: %s", relative, exc)
            info = {"schema": 1, "app": "Void Compass", "version": APP_VERSION, "created": now, "reason": str(reason),
                    "commanders": _commanders(root), "files": len(files) - len(skipped), "skipped": skipped[:50]}
            bundle.writestr(INFO_NAME, json.dumps(info, indent=2))
        os.replace(partial, target)
    except BaseException:
        partial.unlink(missing_ok=True)
        raise
    finally:
        shutil.rmtree(scratch, ignore_errors=True)
    prune(root, keep=keep, protect=protect)
    logging.info("Backed up to %s in %.1f s", target.name, time.monotonic() - started)
    return target


def label(name, capital=False):
    """A backup's name as people say it: "the backup from 13 Dec 2026, 10:32"."""
    match = NAME.match(str(name or ""))
    try:
        when = datetime.strptime(match.group(1), "%Y%m%d-%H%M%S") if match else None
    except ValueError:
        when = None
    text = f"the backup from {when.day} {when:%b %Y, %H:%M}" if when else (str(name or "") or "the backup")
    return text[:1].upper() + text[1:] if capital else text


def _write_json(path, payload):
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_name(path.name + ".tmp")
        temporary.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        os.replace(temporary, path)
    except OSError:
        pass


def _read_json(path):
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except (OSError, ValueError):
        return None


def backup_on_close(config, base=None):
    """The backup as the app closes, when it's switched on (Settings › Diagnostics). Never raises."""
    if not (base is not None or supported()) or not bool((config or {}).get("app_backups_on_close", True)):
        return None
    root = _root(base)
    result = {"ok": False, "at": time.time(), "name": "", "error": ""}
    try:
        result.update(ok=True, name=make_backup(root, reason="close").name)
    except Exception as exc:
        logging.exception("The backup on close failed")
        result["error"] = str(exc)[:300] or type(exc).__name__
    _write_json(root / FOLDER / RESULT_NAME, result)
    return result


def _info(path):
    try:
        with zipfile.ZipFile(path) as bundle:
            data = json.loads(bundle.read(INFO_NAME).decode("utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, KeyError, ValueError, zipfile.BadZipFile):
        return {}


def list_backups(base=None):
    """The backups for Settings, newest first: name, when, version, size, why, commanders."""
    rows = []
    for when, path in backups(base):
        info = _info(path)
        try:
            size = path.stat().st_size
        except OSError:
            continue
        rows.append({"name": path.name, "created": float(info.get("created") or when.timestamp()),
                     "version": str(info.get("version") or ""), "reason": str(info.get("reason") or ""),
                     "size": size, "commanders": [str(name) for name in info.get("commanders") or []][:6],
                     "ok": bool(info)})
    return rows


def last_result(base=None):
    """How the last backup on close went ({"ok", "at", "name", "error"}), or None."""
    return _read_json(_root(base) / FOLDER / RESULT_NAME)


def newest_copy(path, base=None):
    """The newest backup's copy of a file in the app's folder, as bytes, or None (for a file that can't be read)."""
    root = _root(base).resolve()
    try:
        relative = Path(path).resolve().relative_to(root).as_posix()
    except (OSError, ValueError):
        return None
    for _when, backup in backups(root):
        try:
            with zipfile.ZipFile(backup) as bundle:
                return bundle.read(relative)
        except KeyError:
            continue
        except (OSError, zipfile.BadZipFile):
            continue
    return None


# -- putting one back ----------------------------------------------------------
def schedule_restore(name, base=None):
    """Put the backup ``name`` back at the next start. Raises ValueError for one that isn't there or isn't ours."""
    root = _root(base)
    path = root / FOLDER / str(name or "")
    if not NAME.match(str(name or "")) or not path.is_file():
        raise ValueError("That backup isn't in the backups folder.")
    if not _info(path):
        raise ValueError("That file isn't a Void Compass backup.")
    _write_json(root / RESTORE_MARKER, {"name": path.name, "requested_at": time.time()})
    return path


def pending_restore(base=None):
    """The backup set to be put back at the next start, or ""."""
    return str((_read_json(_root(base) / RESTORE_MARKER) or {}).get("name") or "")


def cancel_restore(base=None):
    try:
        (_root(base) / RESTORE_MARKER).unlink()
        return True
    except OSError:
        return False


def _members(bundle, root):
    """The backup's entries to put back: relative paths only, and never the release's own files or what backups
    leave out (an older backup holding something a newer version skips keeps the rest)."""
    shipped, shipped_dirs = shipped_files(root), _shipped_dirs(root)
    members = []
    for info in bundle.infolist():
        if info.filename == INFO_NAME or info.is_dir():
            continue
        relative = PurePosixPath(info.filename.replace("\\", "/"))
        if relative.is_absolute() or ".." in relative.parts or not relative.parts or ":" in relative.parts[0]:
            raise ValueError(f"The backup holds an unsafe path: {info.filename}")
        if _skip_file(relative.as_posix(), shipped) or any(
                _skip_dir("/".join(relative.parts[:depth]), shipped_dirs) for depth in range(1, len(relative.parts))):
            continue
        members.append((info, relative))
    return members


def _remove(path):
    if path.is_dir() and not path.is_symlink():
        shutil.rmtree(path, ignore_errors=True)
    else:
        try:
            path.unlink()
        except FileNotFoundError:
            pass


def apply_pending_restore(base=None):
    """Put back the backup RESTORE asked for, before anything is opened. None when none was asked for; otherwise the
    outcome, also kept in backups/last_restore.json for the deck to report."""
    root = _root(base)
    marker = root / RESTORE_MARKER
    if not marker.exists():
        return None
    name = str((_read_json(marker) or {}).get("name") or "")
    result = {"ok": False, "name": name, "at": time.time(), "before": "", "error": ""}
    source = root / FOLDER / name
    aside = root / FOLDER / f".restore-old-{time.strftime('%Y%m%d-%H%M%S')}"
    try:
        if not NAME.match(name) or not source.is_file():
            raise ValueError("That backup is no longer in the backups folder.")
        with zipfile.ZipFile(source) as bundle:
            members = _members(bundle, root)
            if not members:
                raise ValueError("That backup is empty.")
            # What's here now goes first, so this can be undone the same way.
            result["before"] = make_backup(root, reason="before restore", protect=[source]).name
            tops = sorted({relative.parts[0] for _info, relative in members})
            existed = {top for top in tops if (root / top).exists()}
            moved = []
            try:
                aside.mkdir(parents=True)
                for top in tops:
                    if top in existed:
                        os.replace(root / top, aside / top)
                        moved.append(top)
                for info, relative in members:
                    target = root.joinpath(*relative.parts)
                    target.parent.mkdir(parents=True, exist_ok=True)
                    with bundle.open(info) as reader, open(target, "wb") as writer:
                        shutil.copyfileobj(reader, writer, 1 << 20)
            except BaseException:
                # Undo: what was put back goes, and what was moved aside returns (one never moved is still in place).
                for top in tops:
                    if top in moved or top not in existed:
                        _remove(root / top)
                for top in moved:
                    try:
                        os.replace(aside / top, root / top)
                    except OSError:
                        logging.exception("Could not put %s back after a failed restore; it is in %s", top, aside)
                try:
                    aside.rmdir()  # only when everything went back
                except OSError:
                    pass
                raise
        shutil.rmtree(aside, ignore_errors=True)
        result["ok"] = True
        logging.info("Restored %s (what was there is in %s)", name, result["before"])
    except Exception as exc:
        logging.exception("Restoring %s failed", name)
        result["error"] = str(exc)[:300] or type(exc).__name__
    finally:
        try:
            marker.unlink()
        except OSError:
            pass
    _write_json(root / FOLDER / RESTORE_RESULT, result)
    return result


def take_restore_result(base=None):
    """The last restore's outcome, once (the file goes as it's read)."""
    path = _root(base) / FOLDER / RESTORE_RESULT
    result = _read_json(path)
    try:
        path.unlink()
    except OSError:
        pass
    return result
