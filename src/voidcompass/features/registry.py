"""The features, started and routed (5.8.7).

The deck makes one Registry and hands it everything that isn't its own: the
journal (observe), its pages (workspace builders and commands) and the
questions one part of the app asks the others (hooks). The registry runs the
features' clocks itself. Every call into a feature is guarded, so one feature's
error is logged and the rest carry on.

Hooks, by how the answers are used:
- any(name, ...)          True if any feature says yes
- emit(name, ...)         tell every feature; answers ignored
- pipe(name, value, ...)  each feature may change the value in turn
- merge(name, ...)        the features' dicts, merged
"""

from __future__ import annotations

import logging
import time


class Registry:
    def __init__(self, core, kinds=None):
        if kinds is None:
            from voidcompass.features import catalog
            kinds = catalog.BUILT_IN
        self.core = core
        if core is not None:
            core.features = self
        self.kinds = tuple(kinds)
        self.features = []
        self.by_id = {}
        self.errors = {}
        self._hearing = {}
        self._due = {}
        self._period = 0.0
        self._clock_running = False
        self.replaying = False

    def __bool__(self):
        return True

    # -- starting and stopping ------------------------------------------------------------
    def start(self, clock=True):
        for kind in self.kinds:
            try:
                feature = kind(self.core)
            except Exception:
                logging.exception("Feature %s could not be made", getattr(kind, "id", kind))
                continue
            self.features.append(feature)
            self.by_id[feature.id] = feature
            self._guard(feature, "start")
        self._hearing.clear()
        if clock:
            self._start_clock()
        return self

    def ready(self):
        for feature in self.features:
            self._guard(feature, "ready")

    def profile_changed(self, profile):
        for feature in self.features:
            self._guard(feature, "profile_changed", profile)

    def settings_changed(self, keys):
        keys = frozenset(keys or ())
        for feature in self.features:
            self._guard(feature, "settings_changed", keys)

    def stop(self):
        for feature in reversed(self.features):
            self._guard(feature, "stop")

    def get(self, feature_id):
        """A feature, for the parts of the deck that aren't features yet."""
        return self.by_id.get(feature_id)

    def of(self, feature_id):
        """A feature to tell something, or a stand-in that does nothing when there's no such feature
        (decks made in tests): for the deck's one-line calls into a feature."""
        return self.by_id.get(feature_id) or _ABSENT

    def _guard(self, feature, method, *args, default=None):
        try:
            return getattr(feature, method)(*args)
        except Exception:
            count = self.errors[feature.id] = self.errors.get(feature.id, 0) + 1
            # The first of a feature's errors in full; the rest quietly.
            (logging.warning if count == 1 else logging.debug)(
                "Feature %s: %s failed", feature.id, method, exc_info=True)
            return default

    # -- the journal ----------------------------------------------------------------------
    def observe(self, event, raw, replay=False):
        listeners = self._listeners(event)
        if not listeners or not isinstance(raw, dict):
            return
        catching_up = replay or self.core.catching_up
        self.replaying = catching_up
        try:
            for feature in listeners:
                if catching_up and not feature.replay:
                    continue
                self._guard(feature, "observe", event, raw)
        finally:
            self.replaying = False

    def _listeners(self, event):
        found = self._hearing.get(event)
        if found is None:
            found = self._hearing[event] = tuple(
                feature for feature in self.features if "*" in feature.events or event in feature.events)
        return found

    # -- the clock ------------------------------------------------------------------------
    def tick(self, now=None):
        """Tick every feature that's due."""
        now = time.time() if now is None else now
        for feature in self.features:
            if feature.tick_s > 0 and now >= self._due.get(feature.id, 0.0):
                self._due[feature.id] = now + feature.tick_s - 0.05
                self._guard(feature, "tick", now)

    def _start_clock(self):
        periods = [feature.tick_s for feature in self.features if feature.tick_s > 0]
        if not periods or self._clock_running:
            return
        self._period = min(periods)
        self._clock_running = True
        self._next_wake()

    def _next_wake(self):
        if self.core.closing or self.core.later(int(self._period * 1000), self._wake) is False:
            self._clock_running = False

    def _wake(self):
        try:
            self.tick()
        finally:
            self._next_wake()

    # -- pages and commands ---------------------------------------------------------------
    def pages(self):
        return {feature.page for feature in self.features if feature.page} | {
            page for feature in self.features for page in feature.pages}

    def _owner(self, page):
        """The feature with this page among its pages (not its main one), or None."""
        for feature in self.features:
            if page in feature.pages:
                return feature
        return None

    def workspace_builder(self, page):
        """What builds a feature's page (errors are the caller's to report), or None."""
        for feature in self.features:
            if feature.page and feature.page == page:
                return feature.workspace
        owner = self._owner(page)
        return getattr(owner, owner.pages[page][0]) if owner is not None else None

    def data(self, name, query):
        """A feature's answer for /api/data/<name> (by its data_prefix), or None."""
        for feature in self.features:
            if feature.data_prefix and str(name).startswith(feature.data_prefix):
                answer = self._guard(feature, "data", name, query or {})
                if answer is not None:
                    return answer
        return None

    def handles(self, target):
        return target in self.by_id or self._owner(target) is not None

    def command(self, target, operation, payload):
        # A page a feature lists goes to that page's command first, even when the page is
        # named like the feature (Materials, Mining): the feature's own command() never sees it.
        owner = self._owner(target)
        if owner is not None:
            return bool(self._guard(owner, owner.pages[target][1], operation, payload or {}, default=False))
        feature = self.by_id.get(target)
        if feature is None:
            return False
        return bool(self._guard(feature, "command", operation, payload or {}, default=False))

    # -- hooks ----------------------------------------------------------------------------
    def _answering(self, hook):
        for feature in self.features:
            method = feature.hooks.get(hook)
            if method:
                yield feature, method

    def any(self, hook, *args):
        return any(bool(self._guard(feature, method, *args, default=False))
                   for feature, method in self._answering(hook))

    def emit(self, hook, *args):
        for feature, method in self._answering(hook):
            self._guard(feature, method, *args)

    def pipe(self, hook, value, *args):
        for feature, method in self._answering(hook):
            value = self._guard(feature, method, value, *args, default=value)
        return value

    def merge(self, hook, *args):
        merged = {}
        for feature, method in self._answering(hook):
            answer = self._guard(feature, method, *args)
            if isinstance(answer, dict):
                merged.update(answer)
        return merged


class _Absent:
    """No such feature: every call does nothing and answers None."""

    def __bool__(self):
        return False

    def __getattr__(self, name):
        if name.startswith("__"):
            raise AttributeError(name)
        return _nothing


def _nothing(*args, **kwargs):
    return None


_ABSENT = _Absent()

# Before the deck starts its own (and for decks made in tests): no features.
EMPTY = Registry(None, kinds=())
