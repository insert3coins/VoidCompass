"""Void Compass, one area at a time (5.8.7).

Each feature lives in its own package here. Its ``feature.py`` holds a small
Feature class (base.py) that says what it owns: its page, the journal events it
hears, its settings and the hooks it answers. It does its work through ``core``
(core.py), never through another feature's insides. The registry (registry.py)
starts the features, routes the journal, the clock, pages and commands to them,
and keeps one feature's mistake from stopping the rest. catalog.py lists them.

Rules:
- Importing the catalog never imports core.config: config reads the features'
  settings from it. Heavy modules are imported inside the methods that need
  them, with plain import statements (the build only bundles what it can see).
- A feature asks ``core`` for what it needs. When core lacks something, add it
  there (small, and for everyone) rather than reaching into the deck.
"""
