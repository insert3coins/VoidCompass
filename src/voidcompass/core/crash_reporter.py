import datetime
import faulthandler
import logging
import os
import platform
import sys
import threading
import time
import traceback

from voidcompass.core.diagnostic_logs import LOG_ARCHIVE_LIMIT, application_base_dir, prepare_log, resolve_log_path


_CRASH_FILE = None
_CRASH_PATH = None
_HEARTBEAT_TS = time.monotonic()
_WATCHDOG_STARTED = False
_WATCHDOG_STOP = threading.Event()
_WATCHDOG_LAST_DUMP = 0.0
_LOG_HANDLER = None
_LOG_REPEATS_SHOWN = 3
_LOG_REPEAT_WINDOW_S = 60.0
_LOG_SESSION_LIMIT = 200


class _LoggedErrors(logging.Handler):
    """Copy errors logged anywhere in the app into the crash report.

    The packaged app has no console, so the root logger's stderr handler
    writes nowhere: a callback failure caught and logged with
    logging.exception left only a failure count in the runtime trace. Repeats
    of one message are capped (three, then one a minute with a tally) so a
    persistent fault cannot flood the report.
    """

    def __init__(self):
        super().__init__(level=logging.ERROR)
        self.setFormatter(logging.Formatter("%(message)s"))
        self._repeats = {}
        self._written = 0

    def emit(self, record):
        if _CRASH_FILE is None or self._written >= _LOG_SESSION_LIMIT:
            return
        try:
            now = time.monotonic()
            state = self._repeats.setdefault((record.name, str(record.msg)), [0, 0, 0.0])
            shown, hidden, last = state
            if shown >= _LOG_REPEATS_SHOWN and now - last < _LOG_REPEAT_WINDOW_S:
                state[1] += 1
                return
            note = f" ({hidden} repeats not shown)" if hidden else ""
            _CRASH_FILE.write("\n" + "-" * 80 + "\n")
            _CRASH_FILE.write(f"{datetime.datetime.now().isoformat()} [logged {record.levelname.lower()}]{note}\n")
            _CRASH_FILE.write(self.format(record) + "\n")
            _CRASH_FILE.flush()
            state[:] = [shown + 1, 0, now]
            self._written += 1
        except Exception:
            pass


def crash_log_path():
    return resolve_log_path("crash_report.log")


def _write_header(fh):
    fh.write("\n" + "=" * 80 + "\n")
    fh.write(f"Void Compass crash reporter started: {datetime.datetime.now().isoformat()}\n")
    fh.write(f"Executable: {sys.executable}\n")
    fh.write(f"CWD: {os.getcwd()}\n")
    fh.write(f"Frozen: {bool(getattr(sys, 'frozen', False))}\n")
    fh.write(f"Python: {sys.version.replace(os.linesep, ' ')}\n")
    fh.write(f"Platform: {platform.platform()}\n")
    fh.write("=" * 80 + "\n")
    fh.flush()


def log_exception(exc_type, exc_value, exc_tb, source="uncaught"):
    global _CRASH_FILE
    try:
        fh = _CRASH_FILE or open(crash_log_path(), "a", encoding="utf-8")
        fh.write("\n" + "-" * 80 + "\n")
        fh.write(f"{datetime.datetime.now().isoformat()} [{source}]\n")
        traceback.print_exception(exc_type, exc_value, exc_tb, file=fh)
        fh.flush()
    except Exception:
        pass


def log_message(message):
    global _CRASH_FILE
    try:
        fh = _CRASH_FILE or open(crash_log_path(), "a", encoding="utf-8")
        fh.write("\n" + "-" * 80 + "\n")
        fh.write(f"{datetime.datetime.now().isoformat()} [diagnostic]\n")
        fh.write(str(message) + "\n")
        fh.flush()
    except Exception:
        pass


def dump_stacks(reason="manual dump"):
    try:
        fh = _CRASH_FILE or open(crash_log_path(), "a", encoding="utf-8")
        fh.write("\n" + "-" * 80 + "\n")
        fh.write(f"{datetime.datetime.now().isoformat()} [stack dump] {reason}\n")
        fh.flush()
        faulthandler.dump_traceback(file=fh, all_threads=True)
        fh.flush()
    except Exception:
        pass


def heartbeat():
    global _HEARTBEAT_TS
    _HEARTBEAT_TS = time.monotonic()


def heartbeat_age():
    """Seconds since the UI thread last beat (the debugger shows it live)."""
    return round(time.monotonic() - _HEARTBEAT_TS, 3)


def install_ui_freeze_watchdog(root, interval_ms=500, timeout_s=5.0, dump_cooldown_s=15.0):
    global _WATCHDOG_STARTED
    heartbeat()

    def _tick():
        heartbeat()
        try:
            root.call_later(interval_ms, _tick)
        except Exception:
            pass

    try:
        root.call_later(interval_ms, _tick)
    except Exception:
        pass

    if _WATCHDOG_STARTED:
        return
    _WATCHDOG_STARTED = True

    def _watch():
        global _WATCHDOG_LAST_DUMP
        while not _WATCHDOG_STOP.wait(1.0):
            idle_s = time.monotonic() - _HEARTBEAT_TS
            now = time.monotonic()
            if idle_s >= timeout_s and (now - _WATCHDOG_LAST_DUMP) >= dump_cooldown_s:
                _WATCHDOG_LAST_DUMP = now
                dump_stacks(f"UI heartbeat stalled for {idle_s:.1f}s")

    t = threading.Thread(target=_watch, name="crash-ui-freeze-watchdog", daemon=True)
    t.start()


def install(root=None):
    global _CRASH_FILE, _CRASH_PATH, _LOG_HANDLER
    if _CRASH_FILE is not None:
        if root is not None:
            install_runtime(root)
        return _CRASH_PATH

    _CRASH_PATH = crash_log_path()
    try:
        legacy_path = application_base_dir() / "crash_report.log"
        _CRASH_PATH = prepare_log(
            _CRASH_PATH,
            legacy_paths=(legacy_path,),
            keep=LOG_ARCHIVE_LIMIT,
        )
        # Each launch starts a fresh current log; the previous run has already
        # been timestamped in logs/ and the archive set is bounded.
        _CRASH_FILE = open(_CRASH_PATH, "w", encoding="utf-8")
        _write_header(_CRASH_FILE)
        faulthandler.enable(file=_CRASH_FILE, all_threads=True)
    except Exception:
        _CRASH_FILE = None

    if _LOG_HANDLER is None:
        _LOG_HANDLER = _LoggedErrors()
        logging.getLogger().addHandler(_LOG_HANDLER)

    def _sys_hook(exc_type, exc_value, exc_tb):
        log_exception(exc_type, exc_value, exc_tb, "sys.excepthook")
        try:
            sys.__excepthook__(exc_type, exc_value, exc_tb)
        except Exception:
            pass

    sys.excepthook = _sys_hook

    if hasattr(threading, "excepthook"):
        def _thread_hook(args):
            log_exception(args.exc_type, args.exc_value, args.exc_traceback, f"thread:{getattr(args.thread, 'name', '?')}")
            try:
                threading.__excepthook__(args)
            except Exception:
                pass
        threading.excepthook = _thread_hook

    if root is not None:
        install_runtime(root)
    return _CRASH_PATH


def install_runtime(root):
    def _runtime_exception(exc_type, exc_value, exc_tb):
        log_exception(exc_type, exc_value, exc_tb, "application callback")
    try:
        root.report_callback_exception = _runtime_exception
    except Exception:
        pass
    install_ui_freeze_watchdog(root)


def stop_watching():
    """The UI thread has finished. What's left of closing isn't a freeze: the backup can take longer than one is given (6.0.1)."""
    _WATCHDOG_STOP.set()


def close():
    global _CRASH_FILE
    try:
        _WATCHDOG_STOP.set()
    except Exception:
        pass
    try:
        faulthandler.disable()
    except Exception:
        pass
    try:
        if _CRASH_FILE:
            _CRASH_FILE.flush()
            _CRASH_FILE.close()
    except Exception:
        pass
    _CRASH_FILE = None
