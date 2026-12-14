"""The plugins already there on a first run (5.8.7).

Void Wrapped, Your Constellation, Real Sky, Music of the Spheres and the Flight Notebook were Void Compass's own (or
grew from it) before 5.8.7 made them plugins; so nobody loses them, they're there from the start, and so is the Pilot's
Handbook. The first run (when the welcome setup finishes, never later) copies them from plugin_examples (beside the
exe in a release; in the source tree when run from source) into the plugins folder, switched off: Settings › Plugins
turns each on. A plugin already there is left as it is.

5.9.1: Settings › Plugins lists every example there and installs the one you pick, through the zip installer, so it's
checked like any plugin and an update keeps what the plugin saved for you.
"""
from __future__ import annotations

import fnmatch
import io
import logging
from pathlib import Path
import shutil
import zipfile

STARTERS = ("void-wrapped", "your-constellation", "real-sky", "music-of-the-spheres", "flight-notebook", "pilots-handbook")
# Never copied: dot files, Python's leftovers, what a plugin saved, half-downloaded files.
SKIPPED = (".*", "__*", "saved", "*.part")


def examples_dir() -> Path:
    """plugin_examples, beside the exe (or the working folder, run from source)."""
    from voidcompass.core.platform_support import application_dir
    return application_dir() / "plugin_examples"


def install_starters(plugins=None, examples=None) -> list:
    """Copies each starter that isn't in the plugins folder yet (off: nothing is turned on). Its ids, as copied."""
    from voidcompass.features.plugins.feature import plugins_dir
    from voidcompass.plugins import manifest as manifests
    target = Path(plugins or plugins_dir())
    source = Path(examples or examples_dir())
    copied = []
    for plugin_id in STARTERS:
        origin = source / plugin_id
        place = target / plugin_id
        if not (origin / manifests.MANIFEST).is_file() or place.exists():
            continue
        found = manifests.read(origin)
        if not found.ok:
            logging.warning("Plugins: %s isn't copied in (%s)", plugin_id, "; ".join(found.problems))
            continue
        # Copied beside it first (a dot folder, which isn't a plugin), then named: never half a plugin.
        staging = target / f".{plugin_id}.copying"
        try:
            target.mkdir(parents=True, exist_ok=True)
            shutil.rmtree(staging, ignore_errors=True)
            shutil.copytree(origin, staging, ignore=shutil.ignore_patterns(*SKIPPED))
            staging.rename(place)
            copied.append(plugin_id)
        except OSError as exc:
            logging.warning("Plugins: %s couldn't be copied in: %s", plugin_id, exc)
            shutil.rmtree(staging, ignore_errors=True)
    if copied:
        logging.info("Plugins: %s copied in, off until you turn them on", ", ".join(copied))
    return copied


def examples(source=None) -> list:
    """Every example beside Void Compass whose plugin.json reads (not the SDK kit): their manifests, by folder name."""
    from voidcompass.plugins import manifest as manifests
    root = Path(source or examples_dir())
    if not root.is_dir():
        return []
    found = []
    for folder in sorted(root.iterdir(), key=lambda path: path.name.casefold()):
        if not folder.is_dir() or not (folder / manifests.MANIFEST).is_file():
            continue
        manifest = manifests.read(folder)
        if manifest.ok and manifest.id == folder.name:
            found.append(manifest)
    return found


def example_zip(plugin_id, source=None):
    """One example as a plugin's zip (its folder at the top), for the installer; None when there's no such example."""
    if not plugin_id or plugin_id not in {manifest.id for manifest in examples(source)}:
        return None
    origin = Path(source or examples_dir()) / plugin_id
    skipped = lambda name: any(fnmatch.fnmatch(name, pattern) for pattern in SKIPPED)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as bundle:
        for path in sorted(origin.rglob("*")):
            relative = path.relative_to(origin)
            if path.is_file() and not path.is_symlink() and not any(skipped(part) for part in relative.parts):
                bundle.write(path, f"{plugin_id}/{relative.as_posix()}")
    return buffer.getvalue()
