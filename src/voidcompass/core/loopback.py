"""A local server that keeps its port from one start to the next (6.0.1).

A page's origin is its address with the port, and the browser keeps its copies of the page's files, and what the
page remembers (the deck's last page, its folded header), by origin. The command deck's server took a new port at
every start, so both were thrown away each time and every file was fetched again while the boot screen waited. It
now asks for the port it had last time, and takes any free one when another program has it.
"""

from __future__ import annotations

import json
import logging
from pathlib import Path

PORTS_NAME = "ports.json"


def remembered_port(folder, name):
    """The port ``name`` had last time, or 0."""
    try:
        port = int((json.loads((Path(folder) / PORTS_NAME).read_text(encoding="utf-8")) or {}).get(name) or 0)
    except (OSError, ValueError, TypeError, AttributeError):
        return 0
    return port if 1024 <= port <= 65535 else 0


def remember_port(folder, name, port):
    path = Path(folder) / PORTS_NAME
    try:
        kept = json.loads(path.read_text(encoding="utf-8"))
        kept = kept if isinstance(kept, dict) else {}
    except (OSError, ValueError):
        kept = {}
    if kept.get(name) == int(port):
        return
    kept[name] = int(port)
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(kept), encoding="utf-8")
    except OSError:
        logging.debug("Could not keep the %s server's port", name, exc_info=True)


def bind_loopback(server_type, handler, port=0):
    """``server_type`` serving ``handler`` on 127.0.0.1: at ``port`` when it's free, else at any free port. The port
    asked for is bound without SO_REUSEADDR, which on Windows would let us share one another program is listening on."""
    if port:
        server = server_type(("127.0.0.1", int(port)), handler, bind_and_activate=False)
        server.allow_reuse_address = False
        try:
            server.server_bind()
            server.server_activate()
            return server
        except OSError:
            server.server_close()
    return server_type(("127.0.0.1", 0), handler)
