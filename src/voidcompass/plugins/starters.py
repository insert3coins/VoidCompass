"""The plugins already there on a first run (5.8.7).

Void Wrapped, Your Constellation, Real Sky, Music of the Spheres and the Flight Notebook were Void Compass's own (or
grew from it) before 5.8.7 made them plugins; so nobody loses them, they're there from the start, and so is the Pilot's
Handbook. The first run (when the welcome setup finishes, never later) copies them from plugin_examples (beside the
exe in a release; in the source tree when run from source) into the plugins folder, switched off: Settings › Plugins
turns each on. A plugin already there is left as it is.
"""
from __future__ import annotations

import logging
from pathlib import Path
import shutil

STARTERS = ("void-wrapped", "your-constellation", "real-sky", "music-of-the-spheres", "flight-notebook", "pilots-handbook")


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
            shutil.copytree(origin, staging, ignore=shutil.ignore_patterns(".*", "__*", "saved", "*.part"))
            staging.rename(place)
            copied.append(plugin_id)
        except OSError as exc:
            logging.warning("Plugins: %s couldn't be copied in: %s", plugin_id, exc)
            shutil.rmtree(staging, ignore_errors=True)
    if copied:
        logging.info("Plugins: %s copied in, off until you turn them on", ", ".join(copied))
    return copied
