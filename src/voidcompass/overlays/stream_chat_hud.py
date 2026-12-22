"""Stream Chat overlay (5.8.3): your companion's answers to stream chat, the naming vote running, a banner for raids, subs and
promotions, and the end credits. Shown while stream chat is connected (or the credits roll); the model is the stream chat
feature's _stream_overlay_model. Drawn as the Navigation HUD is since 6.0.3 (the deck's _own_facts_chat)."""
from __future__ import annotations

from voidcompass.overlays.colony_needs_hud import ColonyNeedsHUD, _integer


class StreamChatHUD(ColonyNeedsHUD):
    """Its window: up while it has a model."""

    def _position(self):
        return (_integer(self.config.get("stream_chat_hud_x"), 40),
                _integer(self.config.get("stream_chat_hud_y"), 300))
