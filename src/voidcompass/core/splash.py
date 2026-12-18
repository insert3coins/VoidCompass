"""The picture a double-click puts up at once (6.0.1), until the deck's boot screen has drawn.

PyInstaller's bootloader shows it before Python has started (tools/build.py hands it assets/icons/splash.png); this
takes it down. Only the app's own first process shows one: the deck's and the overlays' processes, which are more
copies of the same exe, are started with it turned off. A source run has none, and everything here does nothing.
"""

from __future__ import annotations

import os

SUPPRESS = "PYINSTALLER_SUPPRESS_SPLASH_SCREEN"


def close():
    """Take the splash down if this process has one up. Safe to call any number of times, from anywhere."""
    try:
        import pyi_splash  # the packaged app's, when it was built with a splash
    except Exception:
        return False
    try:
        if pyi_splash.is_alive():
            pyi_splash.close()
            return True
    except Exception:
        pass
    return False


def quiet_children():
    """The processes this one starts don't put a splash up of their own."""
    os.environ[SUPPRESS] = "1"


def shown_by(env):
    """``env`` for an exe that is the app starting again (after an update): it puts its splash up."""
    env = dict(env)
    env.pop(SUPPRESS, None)
    return env
