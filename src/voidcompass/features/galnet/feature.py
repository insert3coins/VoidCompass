"""Galnet (5.4.9.7; a feature of its own since 5.8.7): Frontier's news relay,
kept fresh on its own clock, and the ticker overlay that scrolls it.

The Dashboard's Galnet card, the Bridge, the crew (TALK and their idle
thoughts) and the Local API read snapshot(). The relay is only asked while
Galnet is on in Settings (or when the commander presses REFRESH); its last
answer is cached on disk so the card fills at once on the next launch.
"""

from __future__ import annotations

import logging

from voidcompass.features.base import Feature


def _integer(value, default=0):
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return default


def _text(value, limit=200):
    return str(value if value is not None else "").strip()[:limit]


def snapshot_of(service, config):
    """What the deck shows of the relay (also when there's no relay yet)."""
    settings = {
        "enabled": bool(config.get("galnet_enabled", True)),
        "auto_rotate": bool(config.get("galnet_auto_rotate_enabled", True)),
        "rotation_seconds": max(4, min(60, _integer(config.get("galnet_rotation_seconds"), 7))),
        "refresh_minutes": max(5, min(240, _integer(config.get("galnet_refresh_minutes"), 30))),
    }
    if service is None:
        return {**settings, "status": "waiting", "detail": "Awaiting Galnet relay", "busy": False,
                "source": "Frontier Galnet", "updated_at": "", "articles": []}
    try:
        snapshot = service.snapshot()
    except Exception:
        return {**settings, "status": "error", "detail": "Galnet relay unavailable", "busy": False,
                "source": "Frontier Galnet", "updated_at": "", "articles": []}
    articles = []
    for row in (snapshot.get("articles") or [])[:16]:
        if not isinstance(row, dict):
            continue
        articles.append({
            "id": _text(row.get("id"), 300),
            "title": _text(row.get("title"), 300),
            "body": _text(row.get("body"), 20_000),
            "published": _text(row.get("published"), 80),
            "stamp": _text(row.get("stamp"), 40),
        })
    return {
        **settings,
        "status": _text(snapshot.get("status") or "waiting", 30).casefold(),
        "detail": _text(snapshot.get("detail") or "Awaiting Galnet relay", 180),
        "busy": bool(snapshot.get("busy")),
        "source": "Frontier Galnet",
        "updated_at": _text(snapshot.get("updated_at"), 80),
        "articles": articles,
    }


class GalnetFeature(Feature):
    id = "galnet"
    overlays = {'galnet_ticker': '/galnet_ticker/index.html'}
    title = "Galnet"
    hooks = {"overlay.opened": "overlay_opened"}

    def __init__(self, core):
        super().__init__(core)
        self.service = None
        self.job = None

    # -- lifecycle ----------------------------------------------------------------------
    def start(self):
        from voidcompass.core.diagnostic_logs import application_base_dir
        from voidcompass.core.version import APP_VERSION
        from voidcompass.services.galnet import GalnetFeedService
        self.service = GalnetFeedService(application_base_dir() / "cache" / "galnet.json", APP_VERSION,
                                         refresh_seconds=self.refresh_minutes() * 60)

    def ready(self):
        self.restart(delay_ms=900)

    def profile_changed(self, profile):
        self.restart(delay_ms=250)

    def settings_changed(self, keys):
        if {"galnet_enabled", "galnet_refresh_minutes"} & set(keys or ()):
            self.restart(delay_ms=250)
            self.update_ticker()

    def stop(self):
        self._cancel()
        if self.service is not None:
            self.service.request_stop()

    # -- the relay ----------------------------------------------------------------------
    def enabled(self):
        return bool(self.core.config.get("galnet_enabled", True))

    def refresh_minutes(self):
        try:
            value = int(float(self.core.config.get("galnet_refresh_minutes", 30) or 30))
        except (TypeError, ValueError):
            value = 30
        return max(5, min(240, value))

    def snapshot(self):
        return snapshot_of(self.service, self.core.config)

    def headline(self):
        """The latest dispatch's title, or ""."""
        articles = self.snapshot().get("articles") or []
        return str(articles[0].get("title") or "") if articles else ""

    def _cancel(self):
        if self.job is not None:
            self.core.cancel(self.job)
        self.job = None

    def restart(self, delay_ms=None):
        """Start the refresh clock again (now, after ``delay_ms``, or one interval from now)."""
        self._cancel()
        if self.service is not None:
            self.service.set_refresh_seconds(self.refresh_minutes() * 60)
        if not self.core.running or not self.enabled():
            self.core.publish()
            return
        interval_ms = self.refresh_minutes() * 60 * 1000
        self.job = self.core.later(interval_ms if delay_ms is None else max(0, int(delay_ms)), self._tick) or None

    def _tick(self):
        self.job = None
        if not self.core.running:
            return
        if not self.enabled():
            self.core.publish()
            return
        self.refresh(force=False)
        self.restart()

    def refresh(self, force=False):
        if self.service is None or not self.core.running or (not force and not self.enabled()):
            return False
        started = self.service.refresh_async(lambda: self.core.post(self._refreshed, key="galnet:refresh-complete"),
                                             force=force)
        if started:
            self.update_ticker()
            self.core.publish()
        return started

    def _refreshed(self):
        if not self.core.running:
            return
        self.update_ticker()
        self.core.publish()

    def clear_cache(self):
        if self.service is None or not self.service.clear_cache():
            return False
        self.update_ticker()
        self.core.publish()
        return True

    # -- the ticker overlay -------------------------------------------------------------
    def overlay_opened(self, name):
        if name == "galnet_ticker_hud":
            self.update_ticker()

    def update_ticker(self):
        """Hand the Galnet ticker overlay the relay's current dispatches."""
        ticker = self.core.overlay("galnet_ticker_hud")
        if ticker is None:
            return
        try:
            ticker.update_feed(self.snapshot(), enabled=self.enabled())
        except Exception as exc:
            logging.debug("Galnet ticker update skipped: %s", exc)
