"""Renderer-neutral transient cockpit notification queue.

Not exploration-specific: any part of the app can call push(title, message,
severity, icon) to show a short-lived popup. The dedicated HTML renderer gives
ordinary alerts and commander achievements distinct visual treatments while
this class retains the hidden native state proxy and authoritative expiry queue.

Each card shows a small hologram of the thing itself (5.9.2): ``subject_of``,
the deck's, says what a notice is about (toast_subjects.py).
"""
from voidcompass.core.application_runtime import OverlayWindowState
import logging
import time
from voidcompass.core.config import save_config
from voidcompass.overlays import overlay_chrome
from voidcompass.core.overlay_registry import overlay_text_scale
from voidcompass.core import themes
_CHROMA = '#ff00ff'
_SEVERITIES = frozenset(('info', 'warn', 'fail', 'success'))
WIDTH = 400
_NOTICE_BASE_H = 40
_ACHIEVEMENT_BASE_H = 56
_GAP = 8
_MAX_STACK = 4
_TEXT_X = 17
_ICON_X = WIDTH - 31
_TITLE_CHARS = 43
_MESSAGE_CHARS = 50

class ToastHUD:
    STUDIO_ID = "toast_hud"
    WIDTH = WIDTH
    GAP = _GAP
    X_KEY, Y_KEY = 'toast_hud_x', 'toast_hud_y'
    DEFAULT_Y = 60
    # (the notice, what its sender knew) -> what it's about, or None for a card with a symbol
    subject_of = None

    def __init__(self, root, config):
        self.root = root
        self.config = config
        self._toasts = []
        self._next_id = 1
        self._tick_job = None
        self._html_revision = 0
        self._startup_pending_visible = False
        self._visible = False
        self._palette = themes.normalize_theme(themes.ACTIVE_PALETTE)
        self.win = OverlayWindowState(root)
        x = self._safe_int(config.get(self.X_KEY), None)
        y = self._safe_int(config.get(self.Y_KEY), None)
        if x is None or y is None:
            screen_w = root.winfo_screenwidth()
            x = screen_w - self.WIDTH - 40
            y = self.DEFAULT_Y
        self.win.geometry(overlay_chrome.position_geometry(x, y))
        self.win.withdraw()

    @staticmethod
    def _safe_int(value, default):
        try:
            return int(float(value))
        except Exception:
            return default

    def toast_height(self, toast):
        """Keep the native host height aligned with scaled HTML toast rows."""
        scale = overlay_text_scale(self.config, self.STUDIO_ID)
        base = (_ACHIEVEMENT_BASE_H if str((toast or {}).get('kind')) == 'achievement'
                else _NOTICE_BASE_H)
        return round(base * (1 + scale))

    def _show(self):
        if not self._toasts:
            return self.hide()
        if bool(getattr(self.root, '_voidcompass_startup_presentation_held', False)):
            self._startup_pending_visible = True
            try:
                self.win.withdraw()
            except Exception:
                pass
            return False
        try:
            x = self._safe_int(self.config.get(self.X_KEY), self.win.winfo_x())
            y = self._safe_int(self.config.get(self.Y_KEY), self.win.winfo_y())
            self.win.geometry(overlay_chrome.position_geometry(x, y))
            self.win.deiconify()
            self._startup_pending_visible = False
            self._visible = True
            return True
        except Exception:
            return False

    def hide(self):
        pending = self._startup_pending_visible
        self._startup_pending_visible = False
        try:
            self.win.withdraw()
        except Exception:
            return False
        changed = self._visible or pending
        self._visible = False
        return bool(changed)

    def release_startup_visibility(self):
        if not self._startup_pending_visible or not self._toasts:
            self._startup_pending_visible = False
            return False
        return self._show()

    def _subject(self, toast, about):
        if not callable(self.subject_of):
            return None
        try:
            return self.subject_of(toast, about)
        except Exception:
            logging.debug("Notification: what it's about wasn't worked out", exc_info=True)
            return None

    def push(self, title, message='', severity='info', duration_s=6.0, icon=None, kind='notice', meta=None, about=None):
        """Queue a new toast. Oldest is dropped if the stack is already full. The same notice again while it's still
        up (the game repeats some: UnderAttack on every hit) keeps that one up and counts it, rather than stacking
        another copy. ``about`` is what its sender knows of the thing it's about (toast_subjects.of_notice)."""
        now = time.time()
        title, message = str(title or ''), str(message or '')
        severity = severity if severity in _SEVERITIES else 'info'
        kind = 'achievement' if str(kind) == 'achievement' else 'notice'
        life = max(2.0, float(duration_s or 6.0))
        if kind == 'notice':
            same = next((toast for toast in self._toasts if toast['kind'] == 'notice' and toast['expire_at'] > now
                         and (toast['title'], toast['message'], toast['severity']) == (title, message, severity)), None)
            if same is not None:
                same['repeat'] = int(same.get('repeat') or 1) + 1
                same['about'] = self._subject(same, about)
                same['expire_at'] = max(same['expire_at'], now + life)
                self._html_revision += 1
                self._ensure_tick()
                self._show()
                return same
        toast = {'id': self._next_id, 'title': title, 'message': message, 'icon': str(icon or ''), 'severity': severity, 'kind': kind, 'meta': dict(meta or {}), 'created_at': now, 'expire_at': now + life, 'repeat': 1}
        toast['about'] = self._subject(toast, about)
        if (toast['about'] or {}).get('waiting'):
            toast['asks'] = about          # a world whose scan hasn't come in yet: asked again till it has
        self._next_id += 1
        self._toasts.append(toast)
        if len(self._toasts) > _MAX_STACK:
            self._toasts = self._toasts[-_MAX_STACK:]
        self._html_revision += 1
        self._redraw()
        self._ensure_tick()
        self._show()
        return toast

    def dismiss(self, title=None, title_prefix=None):
        """Dismiss matching stale notifications without clearing the stack."""
        exact = str(title or '').casefold()
        prefix = str(title_prefix or '').casefold()
        if not exact and (not prefix):
            return 0
        before = len(self._toasts)
        self._toasts = [toast for toast in self._toasts if not (exact and str(toast.get('title') or '').casefold() == exact or (prefix and str(toast.get('title') or '').casefold().startswith(prefix)))]
        removed = before - len(self._toasts)
        if not removed:
            return 0
        self._html_revision += 1
        self._redraw()
        if not self._toasts:
            if self._tick_job is not None:
                try:
                    self.win.cancel(self._tick_job)
                except Exception:
                    pass
                self._tick_job = None
            try:
                self.hide()
            except Exception:
                pass
        return removed

    def _ensure_tick(self):
        if self._tick_job is not None:
            return
        self._tick()

    def _tick(self):
        self._tick_job = None
        now = time.time()
        before = len(self._toasts)
        self._toasts = [t for t in self._toasts if t['expire_at'] > now]
        if len(self._toasts) != before:
            self._html_revision += 1
            self._redraw()
        for toast in self._toasts:
            known = self._subject(toast, toast['asks']) if 'asks' in toast else None
            if known and not known.get('waiting'):
                toast['about'] = known
                del toast['asks']
                self._html_revision += 1
        if self._toasts:
            self._tick_job = self.win.call_later(300, self._tick)
        else:
            try:
                self.hide()
            except Exception:
                pass

    @staticmethod
    def _truncate(text, max_chars):
        text = str(text or '')
        return text if len(text) <= max_chars else text[:max_chars - 1] + '…'

    def _redraw(self):
        self.win.height = max(1, sum((self.toast_height(t) for t in self._toasts)) + max(0, len(self._toasts) - 1) * _GAP)

    def apply_theme(self, palette=None):
        self._palette = themes.normalize_theme(palette or themes.ACTIVE_PALETTE)
        self._html_revision += 1
        if self._toasts:
            self._redraw()


class AchievementHUD(ToastHUD):
    """Achievements in their own window (5.5.4): the same queue, its own place
    on screen, on or off apart from the cockpit notifications."""
    STUDIO_ID = "achievement_hud"
    WIDTH = 420
    X_KEY, Y_KEY = 'achievement_hud_x', 'achievement_hud_y'
    DEFAULT_Y = 404          # under as many notifications as there can be
