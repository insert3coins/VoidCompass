"""GalNet's latest dispatches in the cockpit: the newest few, one at a time, each up for as long as it takes to read, or all of
them going by on one bar (the Ticker, 6.0.4).

Drawn as the Navigation HUD is since 6.0.3 (the deck's _own_facts_news and web/navigation_hud/own-says.js; ticker.js has the bar).
The articles come from the GalNet relay (features/galnet); this keeps which stories, how much of each, which came in while you
were flying, and the options chosen in Overlay Studio.
"""
from datetime import datetime, timezone
import re
import time

from voidcompass.core.application_runtime import OverlayWindowState
from voidcompass.core.overlay_registry import overlay_text_scale, text_size_choice
from voidcompass.core import themes
from voidcompass.overlays import overlay_chrome

# How long each story stays, against the time it takes to read.
TICKER_SPEEDS = {"slow": 1.5, "standard": 1.0, "fast": 0.65}
# The Ticker: how fast it goes by, in pixels a second at 100% text, and how long the bar can be on the screen.
TICKER_RUNS = {"slow": 45, "standard": 75, "fast": 115}
TICKER_WIDTHS, TICKER_WIDTH = (360, 2560), 860
TICKER_CONTENT = ("headlines", "summary", "full")
TICKER_STORIES = (3, 5, 8, 16)
SUMMARY_CHARS = 280
FULL_CHARS = 1600
WORDS_PER_S = 3.5
STAY_S = (10.0, 120.0)
NEW_S = 1800                    # a dispatch that comes in while you fly is new for half an hour
GAME_YEARS = 1286               # GalNet dates its stories in the game's years: 2026 is 3312


def _integer(value, default):
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return int(default)


def ticker_options(config):
    """Its Overlay Studio options, each within its allowed values."""
    config = config or {}
    speed = str(config.get("galnet_ticker_speed") or "standard").casefold()
    content = str(config.get("galnet_ticker_content") or "summary").casefold()
    stories = _integer(config.get("galnet_ticker_stories"), 5)
    return {
        "width": max(TICKER_WIDTHS[0], min(TICKER_WIDTHS[1], _integer(config.get("galnet_ticker_width"), TICKER_WIDTH))),
        "speed": speed if speed in TICKER_SPEEDS else "standard",
        "content": content if content in TICKER_CONTENT else "summary",
        "stories": stories if stories in TICKER_STORIES else 5,
        "show_date": bool(config.get("galnet_ticker_show_date", True)),
        # Its own text size; 0 follows the size set for all overlays.
        "text_scale_percent": text_size_choice(_integer(config.get("galnet_ticker_text_scale_percent"), 0)),
    }


def ticker_text_scale(config):
    """Its text size as a factor: its own, else all overlays' size."""
    return overlay_text_scale(config, "galnet_ticker_hud")


def ticker_text(body, content):
    """How much of a story it reads after its headline."""
    text = re.sub(r"\s+", " ", str(body or "")).strip()
    if content == "headlines" or not text:
        return ""
    limit = SUMMARY_CHARS if content == "summary" else FULL_CHARS
    if len(text) <= limit:
        return text
    # Whole sentences where they fit, otherwise a clean word break.
    sentences = re.split(r"(?<=[.!?])\s+", text)
    kept = ""
    for sentence in sentences:
        candidate = f"{kept} {sentence}".strip()
        if len(candidate) > limit:
            break
        kept = candidate
    if kept:
        return kept
    return text[:limit].rsplit(" ", 1)[0].rstrip(",;:") + "…"


def days_ago(published, today=None):
    """How many days ago GalNet dated a story ("3312-12-17T00:00:00Z"), or None."""
    try:
        when = datetime.fromisoformat(str(published or "").replace("Z", "+00:00")).date()
    except ValueError:
        return None
    today = today or datetime.now(timezone.utc).date()
    try:
        game_today = today.replace(year=today.year + GAME_YEARS)
    except ValueError:
        game_today = today.replace(year=today.year + GAME_YEARS, day=28)
    days = (game_today - when).days
    return max(0, days) if days > -2 else None


def stay_s(story, speed="standard", whole=True):
    """How long a story stays up: its headline, and its text too when the overlay has room for it (``whole``)."""
    said = f"{story.get('title') or ''} {(story.get('text') or '') if whole else ''}"
    low, high = STAY_S
    return max(low, min(high, 5.0 + len(said.split()) / WORDS_PER_S)) * TICKER_SPEEDS.get(speed, 1.0)


def story_on(stories, speed="standard", whole=True, now=None):
    """Which story is up now, and how long it has left: they take turns by the clock, newest first."""
    if not stories:
        return 0, 0.0
    each = [stay_s(story, speed, whole) for story in stories]
    at = (time.time() if now is None else now) % sum(each)
    for index, seconds in enumerate(each):
        if at < seconds:
            return index, seconds - at
        at -= seconds
    return len(stories) - 1, 0.0


class GalnetTickerHUD:

    def __init__(self, root, config):
        self.root = root
        self.config = config
        self._palette = themes.normalize_theme(themes.ACTIVE_PALETTE)
        self._feed = {}
        self._feed_enabled = True
        self._seen_ids = None
        self._new_ids = {}
        self._signature = None
        self._html_render_model = {}
        self._rebuild()
        self.win = OverlayWindowState(root)
        x = self._safe_int(config.get("galnet_ticker_hud_x"), 360)
        y = self._safe_int(config.get("galnet_ticker_hud_y"), 12)
        self.win.geometry(overlay_chrome.position_geometry(x, y))

    @staticmethod
    def _safe_int(value, default):
        try:
            return int(float(value))
        except Exception:
            return int(default)

    def destroy(self):
        try:
            self.win.destroy()
        except Exception:
            pass

    def update_feed(self, galnet, enabled=True):
        """Take the relay's latest snapshot (the dashboard's Galnet model)."""
        self._feed = dict(galnet or {})
        self._feed_enabled = bool(enabled)
        self._rebuild()

    def apply_settings(self):
        """Overlay Studio changed its options."""
        self._rebuild()

    def apply_theme(self, palette=None):
        self._palette = themes.normalize_theme(palette or themes.ACTIVE_PALETTE)

    def _rebuild(self):
        options = ticker_options(self.config)
        articles = [row for row in (self._feed.get("articles") or []) if isinstance(row, dict) and row.get("title")]
        signature = (
            tuple((row.get("id"), row.get("title")) for row in articles[: options["stories"]]),
            self._feed.get("status"), self._feed.get("busy"), self._feed_enabled,
            tuple(sorted(options.items())),
        )
        if signature == self._signature:
            return
        self._signature = signature
        ids = [str(row.get("id") or row.get("title")) for row in articles]
        # Dispatches that arrive while it's up are marked new for a while; whatever was already there when it started is not news.
        now = time.time()
        if self._seen_ids is None:
            if ids:
                self._seen_ids = set(ids)
        else:
            for identifier in ids:
                if identifier not in self._seen_ids:
                    self._seen_ids.add(identifier)
                    self._new_ids[identifier] = now
        self._new_ids = {key: at for key, at in self._new_ids.items() if now - at < NEW_S}
        stories = []
        for row, identifier in zip(articles, ids):
            if len(stories) >= options["stories"]:
                break
            stories.append({
                "id": identifier[:300],
                "title": str(row.get("title") or "")[:300],
                "text": ticker_text(row.get("body"), options["content"]),
                "stamp": str(row.get("stamp") or row.get("published") or "")[:40],
                "published": str(row.get("published") or "")[:40],
                "new": identifier in self._new_ids,
            })
        if not self._feed_enabled:
            status = "off"
        elif self._feed.get("busy") and not stories:
            status = "receiving"
        elif stories:
            status = "live"
        elif str(self._feed.get("status") or "") == "error":
            status = "error"
        else:
            status = "waiting"
        self._html_render_model = {
            "status": status,
            "busy": bool(self._feed.get("busy")),
            "detail": str(self._feed.get("detail") or "")[:180],
            "stories": stories,
            "options": options,
        }
