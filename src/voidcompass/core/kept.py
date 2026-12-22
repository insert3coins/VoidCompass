"""An answer that's asked for many times a second and hardly ever changes, looked up again every few seconds.

Asking Windows anything (is this file there, how big is that screen) lets go of Python's lock, and the UI thread then waits its
turn to have it back: up to 5 ms each while another thread is busy. Sixty of those in one go was a stall (6.0.3).
"""

import time


class Kept:
    def __init__(self, seconds, most=256):
        self.seconds, self.most = float(seconds), int(most)
        self._answers = {}

    def get(self, key, look):
        """The answer for ``key``, from ``look()`` when there's none this fresh."""
        now = time.monotonic()
        held = self._answers.get(key)
        if held is not None and now - held[0] < self.seconds:
            return held[1]
        answer = look()
        if len(self._answers) >= self.most:
            self._answers.clear()
        self._answers[key] = (now, answer)
        return answer

    def clear(self):
        self._answers.clear()
