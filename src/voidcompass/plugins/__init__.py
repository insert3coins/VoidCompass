"""Plugins (5.8.7): features that live outside the app, written in JavaScript.

A plugin is a folder with a plugin.json beside the exe (plugins/<id>/). Its
code runs sandboxed in the deck's browser, on an origin of its own
(http://<id>.localhost:<port>), and reaches Void Compass only through the SDK:
the whole Local API, its own storage and settings, the crew, notifications,
its pages and overlays, each behind a permission its manifest asks for.

manifest.py reads and checks plugin.json; store.py keeps each plugin's data
per commander; server.py serves plugin files and the SDK and answers calls;
the runtime itself is the "plugins" feature (features/plugins).
"""
