"""Every built-in feature (5.8.7), and what config needs to know of them.

Importing this never imports core.config (config imports it)."""

from __future__ import annotations

import copy

from voidcompass.features.bgs.feature import BgsFeature
from voidcompass.features.bridge.feature import BridgeFeature
from voidcompass.features.colonisation.feature import ColonisationFeature
from voidcompass.features.discovery_cards.feature import DiscoveryCardsFeature
from voidcompass.features.expeditions.feature import ExpeditionsFeature
from voidcompass.features.galnet.feature import GalnetFeature
from voidcompass.features.games.feature import GamesFeature
from voidcompass.features.home.feature import HomeFeature
from voidcompass.features.keepsakes.feature import KeepsakesFeature
from voidcompass.features.materials.feature import MaterialsFeature
from voidcompass.features.mining.feature import MiningFeature
from voidcompass.features.music.feature import MusicFeature
from voidcompass.features.orders.feature import OrdersFeature
from voidcompass.features.plugins.feature import PluginsFeature
from voidcompass.features.powerplay.feature import PowerplayFeature
from voidcompass.features.ship_history.feature import ShipHistoryFeature
from voidcompass.features.stream_chat.feature import StreamChatFeature
from voidcompass.features.prologue.feature import PrologueFeature
from voidcompass.features.trading.feature import TradingFeature
from voidcompass.features.year_turn.feature import YearTurnFeature

BUILT_IN = (
    PrologueFeature,
    GamesFeature,
    BgsFeature,
    TradingFeature,
    ColonisationFeature,
    GalnetFeature,
    HomeFeature,
    MusicFeature,
    KeepsakesFeature,
    PowerplayFeature,
    MaterialsFeature,
    MiningFeature,
    ExpeditionsFeature,
    StreamChatFeature,
    BridgeFeature,
    ShipHistoryFeature,
    DiscoveryCardsFeature,
    YearTurnFeature,
    PluginsFeature,
    # Last: Crew Orders and banter read the others' records as the journal arrives.
    OrdersFeature,
)


def pages():
    """The deck pages features own."""
    return frozenset(kind.page for kind in BUILT_IN if kind.page) | frozenset(
        page for kind in BUILT_IN for page in kind.pages)


def targets():
    """Who the deck's commands can be addressed to."""
    return frozenset(kind.id for kind in BUILT_IN)


def assets():
    """The shared web files the features' pages and overlays load."""
    return frozenset(path for kind in BUILT_IN for path in kind.assets)


def overlay_templates():
    """The features' overlay pages: {template: path under web/}."""
    return {template: path for kind in BUILT_IN for template, path in kind.overlays.items()}


def profile_settings():
    """The features' settings, all per commander."""
    return tuple(key for kind in BUILT_IN for key in kind.settings)


def setting_defaults():
    return {key: copy.deepcopy(value) for kind in BUILT_IN for key, value in kind.settings.items()}
