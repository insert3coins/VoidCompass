"""Crew Orders and crew banter (5.7.7; a feature of its own since 5.8.7).

Orders: the crew's offers, reminders and campaign stages, worked out every few
seconds from the journal and the other features' records (BGS, Trading,
Colonisation...), the Order Files and the orders overlay (orders.py). Banter:
the crew talking to each other at the moments that matter (banter.py).

It hears the journal after the other features (it's last in the catalog), as
it did when it was the deck's. The voices are still the deck's (the Watcher
and crew voice): reached through core.service until the companions move.
"""

from __future__ import annotations

from voidcompass.features.base import Feature
from voidcompass.features.orders.banter import BanterPart
from voidcompass.features.orders.orders import OrdersPart, _fresh_place


class OrdersFeature(OrdersPart, BanterPart, Feature):
    id = "orders"
    overlays = {'crew_orders': '/crew_orders/index.html'}
    title = "Crew Orders"
    events = frozenset({"*"})
    replay = True               # both read the catch-up (and say nothing then)
    hooks = {"overlay.opened": "overlay_opened"}

    def __init__(self, core):
        super().__init__(core)
        # The parts' own state, before start() reads the commander's files.
        self._banter_path = None
        self._banter_session = None
        self._banter_why = None
        self._orders_ask_pending = None
        self._orders_codex_names = None
        self._orders_file_last = None
        self._orders_generation = 0
        self._orders_home_far = None
        self._orders_job = None
        self._orders_lookups = None
        self._orders_notice = None
        self._orders_overlay_key = None
        self._orders_place = _fresh_place()
        self._orders_region_cache = None
        self._orders_regions = None
        self._orders_reminded = None
        self._orders_retry = None
        self._orders_view = "active"
        self._orders_why = None
        self.order_ledger = None

    def start(self):
        self._orders_init()
        self._banter_init()

    def ready(self):
        # Offers, reminders and campaign stages, every few seconds.
        self._orders_schedule()
        # An order already on the board shows in the cockpit from the start.
        self._orders_update_overlay()

    def profile_changed(self, profile):
        self._orders_switch_profile(profile)
        self._banter_switch_profile(profile)

    def stop(self):
        self._orders_close()
        self._banter_save(immediate=True)

    def observe(self, event, raw):
        startup_replay = self.core.catching_up
        # Crew Orders: the journal finishes them; then the crew's banter.
        self._orders_observe(event, raw, startup_replay=startup_replay)
        self._banter_observe(event, raw, startup_replay=startup_replay)

    def command(self, operation, payload):
        return self._orders_command(operation, payload)

    def overlay_opened(self, name):
        if name == "orders_hud":
            self._orders_update_overlay()
