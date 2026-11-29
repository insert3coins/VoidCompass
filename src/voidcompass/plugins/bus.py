"""What plugins hear (5.8.7), numbered: the app's events and the plugins' own messages."""
from __future__ import annotations

from collections import deque
import threading
import time

BUS_SIZE = 2000


class PluginBus:
    def __init__(self, size=BUS_SIZE):
        self._events = deque(maxlen=size)
        self.seq = 0
        self._wake = threading.Condition()

    def publish(self, kind, data, plugin=None):
        with self._wake:
            self.seq += 1
            self._events.append({"seq": self.seq, "type": str(kind), "at": round(time.time(), 3), "data": data,
                                 "plugin": plugin})
            self._wake.notify_all()

    def since(self, seq):
        with self._wake:
            return [event for event in self._events if event["seq"] > seq]

    def wait(self, seq, timeout):
        with self._wake:
            if self.seq <= seq and timeout > 0:
                self._wake.wait(timeout)
            return self.seq
