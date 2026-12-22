"""Windows display scaling, the same in every Void Compass process.

Overlay positions are stored in screen pixels and the overlay host places its
windows in screen pixels. Every process therefore runs per-monitor DPI aware:
otherwise a process Windows treats as unaware sees a shrunken desktop on a
display scaled above 100% (a 4K screen at 150% reads as 2560 x 1440), and
Overlay Studio stopped overlays well short of the right and bottom edges.
Overlay sizes are design sizes (CSS pixels at 100%); a window is made
``size x scale`` real pixels on its monitor so WebView2, which draws at that
monitor's scale, shows all of its content.
"""

from __future__ import annotations

import ctypes
import os

from voidcompass.core.kept import Kept

# DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2
_PER_MONITOR_V2 = -4
_MONITOR_DEFAULTTONEAREST = 2
_MDT_EFFECTIVE_DPI = 0
# Every overlay asks which screen it's on each time it's drawn. A screen that changes is noticed within two seconds.
_MONITORS, _SCALES, _POINT_SCALES = Kept(2.0), Kept(2.0), Kept(2.0)


def _library(name):
    """A private handle on a Windows DLL. Argument types set on the shared
    ctypes.windll objects apply to every caller in the process: setting them
    here once broke Overlay Studio's own GetMonitorInfoW, which then could not
    list the displays and showed the whole desktop as one."""
    cache = _library.__dict__.setdefault("cache", {})
    if name not in cache:
        cache[name] = ctypes.WinDLL(name, use_last_error=True)
    return cache[name]


def enable_per_monitor_dpi() -> bool:
    """Make this process per-monitor DPI aware. Call before any window or
    screen metric. Later calls (pywebview's SetProcessDPIAware) then fail
    harmlessly, because awareness can only be set once."""
    if os.name != "nt":
        return False
    try:
        user32 = _library("user32")
        setter = getattr(user32, "SetProcessDpiAwarenessContext", None)
        if setter is not None:
            setter.argtypes = (ctypes.c_void_p,)
            setter.restype = ctypes.c_bool
            if setter(ctypes.c_void_p(_PER_MONITOR_V2)):
                return True
        # Windows 8.1: PROCESS_PER_MONITOR_DPI_AWARE.
        return _library("shcore").SetProcessDpiAwareness(2) == 0
    except (AttributeError, OSError):
        return False


class _Point(ctypes.Structure):
    _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]


def monitor_scale(x, y) -> float:
    """The scale of the monitor nearest to screen point (x, y): 1.0 at 100%."""
    return _POINT_SCALES.get((int(x), int(y)), lambda: monitor_scale_now(x, y))


def monitor_scale_now(x, y) -> float:
    """monitor_scale, asked of Windows this moment: what puts a window somewhere sizes it by this."""
    if os.name != "nt":
        return 1.0
    try:
        user32 = _library("user32")
        user32.MonitorFromPoint.argtypes = (_Point, ctypes.c_uint32)
        user32.MonitorFromPoint.restype = ctypes.c_void_p
        monitor = user32.MonitorFromPoint(_Point(int(x), int(y)), _MONITOR_DEFAULTTONEAREST)
        dpi_x, dpi_y = ctypes.c_uint(), ctypes.c_uint()
        shcore = _library("shcore")
        shcore.GetDpiForMonitor.argtypes = (ctypes.c_void_p, ctypes.c_int, ctypes.POINTER(ctypes.c_uint), ctypes.POINTER(ctypes.c_uint))
        if shcore.GetDpiForMonitor(monitor, _MDT_EFFECTIVE_DPI, ctypes.byref(dpi_x), ctypes.byref(dpi_y)) != 0:
            return 1.0
        return max(1.0, min(4.0, dpi_x.value / 96.0))
    except (AttributeError, OSError):
        return 1.0


def monitor_handle_scale(handle) -> float:
    """The scale of an HMONITOR, as monitor_scale."""
    if os.name != "nt" or not handle:
        return 1.0
    return _SCALES.get(handle, lambda: _handle_scale(handle))


def _handle_scale(handle):
    try:
        dpi_x, dpi_y = ctypes.c_uint(), ctypes.c_uint()
        shcore = _library("shcore")
        shcore.GetDpiForMonitor.argtypes = (ctypes.c_void_p, ctypes.c_int, ctypes.POINTER(ctypes.c_uint), ctypes.POINTER(ctypes.c_uint))
        if shcore.GetDpiForMonitor(ctypes.c_void_p(handle), _MDT_EFFECTIVE_DPI, ctypes.byref(dpi_x), ctypes.byref(dpi_y)) != 0:
            return 1.0
        return max(1.0, min(4.0, dpi_x.value / 96.0))
    except (AttributeError, OSError):
        return 1.0


class _Rect(ctypes.Structure):
    _fields_ = [("left", ctypes.c_long), ("top", ctypes.c_long), ("right", ctypes.c_long), ("bottom", ctypes.c_long)]


class _MonitorInfo(ctypes.Structure):
    _fields_ = [("cbSize", ctypes.c_uint32), ("rcMonitor", _Rect), ("rcWork", _Rect), ("dwFlags", ctypes.c_uint32)]


def _monitor_at(x, y):
    """(handle, _MonitorInfo) of the monitor nearest to screen point (x, y), or None when unknown."""
    if os.name != "nt":
        return None
    return _MONITORS.get((int(x), int(y)), lambda: _look_at(x, y))


def _look_at(x, y):
    try:
        user32 = _library("user32")
        user32.MonitorFromPoint.argtypes = (_Point, ctypes.c_uint32)
        user32.MonitorFromPoint.restype = ctypes.c_void_p
        monitor = user32.MonitorFromPoint(_Point(int(x), int(y)), _MONITOR_DEFAULTTONEAREST)
        info = _MonitorInfo()
        info.cbSize = ctypes.sizeof(_MonitorInfo)
        user32.GetMonitorInfoW.argtypes = (ctypes.c_void_p, ctypes.POINTER(_MonitorInfo))
        return (monitor, info) if user32.GetMonitorInfoW(monitor, ctypes.byref(info)) else None
    except (AttributeError, OSError):
        return None


def room_below(x, y) -> int | None:
    """Design pixels from screen point (x, y) down to the bottom of its
    monitor's work area (above the taskbar), or None when unknown. An overlay
    that grows with its content keeps within this rather than running off
    the bottom of a smaller or scaled display."""
    found = _monitor_at(x, y)
    return None if found is None else max(0, int((found[1].rcWork.bottom - int(y)) / monitor_handle_scale(found[0])))


def screen_height(x, y) -> int | None:
    """How tall the monitor nearest to screen point (x, y) is, in design
    pixels, or None when unknown."""
    found = _monitor_at(x, y)
    return None if found is None else int((found[1].rcMonitor.bottom - found[1].rcMonitor.top) / monitor_handle_scale(found[0]))


def keep_on_screen(x, y, width, height):
    """Where a window of ``width`` by ``height`` design pixels, put at screen
    point (x, y), belongs: there, or as far left and up of it as it takes not
    to run off its monitor (the one its top left is on, since one that has
    grown still goes where it was put; all of it, since a game covers the
    taskbar). One put off every screen stays where it is."""
    middle, below = x + min(width, 240) // 2, y + min(height, 100) // 2
    found = _monitor_at(middle, below)
    if found is None:
        return x, y
    screen, scale = found[1].rcMonitor, monitor_handle_scale(found[0])
    if not (screen.left <= middle < screen.right and screen.top <= below < screen.bottom):
        return x, y
    wide, tall = round(width * scale), round(height * scale)
    return (x if x + wide <= screen.right else max(screen.left, screen.right - wide),
            y if y + tall <= screen.bottom else max(screen.top, screen.bottom - tall))


def screen_at(x, y):
    """((left, top, right, bottom), scale) of the monitor nearest to screen point (x, y), all of it and not only its work
    area, or None when unknown."""
    found = _monitor_at(x, y)
    if found is None:
        return None
    screen = found[1].rcMonitor
    return (int(screen.left), int(screen.top), int(screen.right), int(screen.bottom)), monitor_handle_scale(found[0])


def monitor_bounds(x, y):
    """(left, top, right, bottom) in screen pixels of the work area of the
    monitor nearest to screen point (x, y), or None when unknown. With two
    or more displays the primary screen's width says nothing about where an
    overlay on another monitor sits within its own screen."""
    found = _monitor_at(x, y)
    if found is None:
        return None
    work = found[1].rcWork
    return int(work.left), int(work.top), int(work.right), int(work.bottom)
