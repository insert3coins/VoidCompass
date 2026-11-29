"""The shape every feature has (5.8.7). Everything is optional except ``id``."""

from __future__ import annotations


class Feature:
    id = ""                 # unique, lower case; commands from the deck are addressed to it
    title = ""
    page = ""               # the deck page it owns (its workspace data), if any
    pages = {}              # more pages it owns: {page: (workspace method, command method)}
    events = frozenset()    # the journal events it hears; {"*"} for every one
    replay = False          # also hear the startup catch-up and history imports, not only live play
    tick_s = 0.0            # how often tick() runs, in seconds (0: never)
    settings = {}           # its per-commander settings and their defaults
    hooks = {}              # hook name: method name, for the rest of the app to ask it
    assets = ()             # shared web files its pages or overlays load ("/assets/x.js"), served by the deck
    overlays = {}           # its overlays' page templates: {template: "/folder/index.html"} under web/
    data_prefix = ""        # it answers /api/data/<name> for names starting with this (see data())

    def __init__(self, core):
        self.core = core

    def start(self):
        """Light: listeners and state only. Pages are built when opened."""

    def ready(self):
        """The app is up (the journal watcher too): background work may begin."""

    def profile_changed(self, profile):
        """Another commander: switch to their files."""

    def settings_changed(self, keys):
        """Settings were saved; ``keys`` are the ones that changed."""

    def stop(self):
        """The app is closing: save what needs saving."""

    def observe(self, event, raw):
        """A journal event it listens for."""

    def tick(self, now):
        """Every ``tick_s`` seconds, on the UI thread."""

    def workspace(self):
        """Its page's data, built when the page is open."""
        return None

    def command(self, operation, payload):
        """A button on its page (or on another page that sends to it). True when done."""
        return False

    def data(self, name, query):
        """An answer for /api/data/<name> (a page asking for more than each refresh carries), or None.
        Called on the deck server's thread: hold a lock around anything the journal also changes."""
        return None

    def page_state(self, name, defaults):
        """State a page keeps while the app runs (its open tab, a search's results), per commander:
        a new commander starts from ``defaults``."""
        profile = self.core.profile()
        state = getattr(self, name, None)
        if not isinstance(state, dict) or state.get("profile") != profile:
            state = {"profile": profile, **defaults}
            setattr(self, name, state)
        return state
