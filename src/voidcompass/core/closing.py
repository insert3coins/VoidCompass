"""How fast you're closing on a place, and about when you'd be there, from its distance as it's read (the Planet Waypoint
overlay, and the Navigation HUD's world, landed and on-foot moments)."""
from __future__ import annotations

# Measured, never modelled: from the change in real distance between Status.json positions. Elite repeats a position while
# nothing moves, so one this old means you've stopped.
STALE_S = 3.0
# Faster than any glide or boost: a relog, a respawn or a new fix, so the old readings aren't one approach any more.
MAX_MPS = 3000.0


class Closing:
    def __init__(self):
        self.key = self.sample = self.mps = None

    def read(self, key, distance, now):
        """(closing m/s, seconds to go) for the place named by ``key``; None for either that isn't known yet."""
        if distance is None or key != self.key:
            self.key, self.mps = key, None
            self.sample = None if distance is None else (float(distance), now)
            return None, None
        distance = float(distance)
        if self.sample is None:
            self.sample = (distance, now)
            return None, None
        last, at = self.sample
        if distance != last:
            elapsed = now - at
            if elapsed >= 0.05:
                rate = (last - distance) / elapsed
                self.mps = None if abs(rate) > MAX_MPS else rate if self.mps is None else self.mps * 0.6 + rate * 0.4
                self.sample = (distance, now)
        elif self.mps is not None and now - at > STALE_S:
            self.mps = 0.0
        if self.mps is None:
            return None, None
        return round(self.mps, 1), int(round(distance / self.mps)) if self.mps > 0.5 else None
