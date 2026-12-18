"""What a plugin may change (5.8.7): everything in Void Compass, as you could from the deck, except your keys
and the PC itself.

- Keys, tokens, webhooks, secrets and passwords: hidden when read, never changed.
- The PC: no file or folder a plugin names (only its own files, kept per commander: vc.files), no opening folders,
  links or programs, no downloads or installs, no backups, exports or imports of files.
- Plugins themselves: no plugin turns plugins on or off, grants permissions or opens the Local API to the network.
- The clipboard: only with the clipboard permission.

check_command() and check_setting() say why not (a sentence), or None when it may.
"""
from __future__ import annotations

import re

from voidcompass.services.local_api import _SECRET_NAME as SECRET_NAME

# A name that points at the PC: a path, a file, a folder, a program, an address to open.
PC_NAME = re.compile(r"(^|_)(path|paths|file|files|filename|folder|folders|dir|dirs|directory|exe|program|"
                     r"url|urls|uri|href|link_url)(_|$)", re.I)
# Deck commands that reach outside Void Compass.
PC_OPERATION = re.compile(r"(^|_)(open|folder|browse|reveal|launch|export|backup|restore|bundle|download|install|"
                          r"uninstall|paths)(_|$)|^(import|import_file|import_pads|save_file|save_book|merge_file|"
                          r"delete_backup|support_bundle)$", re.I)
COPY_OPERATION = re.compile(r"(^|_)copy(_|$)", re.I)
# Pages a plugin's commands never reach: its own kind's switches.
CLOSED_PAGES = {"plugins"}
# The deck's own actions (beside "workspace") no plugin sends: quitting, the updater, the app's housekeeping.
CLOSED_ACTIONS = {"quit", "check_updates", "install_update", "restart_to_update", "page_changed", "client_error",
                  "onboarding_submit", "onboarding_probe", "onboarding_cancel", "onboarding_bring_over", "watcher_renderer",
                  "rebuild_cache"}
# Settings no plugin changes: the plugins' own switches, the Local API's doors, the updater, the backups.
# 5.9.1: Pocket Deck's too: its devices list is who may reach the app from the network.
PROTECTED_SETTING = re.compile(r"^(plugins_|plugin_overlay_slots$|api_|pocket_|update|auto_update|release_|app_backups_)", re.I)
MAX_DEPTH = 12


def _names(value, depth=0):
    """Every key in a payload, however deep."""
    if depth > MAX_DEPTH:
        return
    if isinstance(value, dict):
        for key, item in value.items():
            yield str(key)
            yield from _names(item, depth + 1)
    elif isinstance(value, (list, tuple)):
        for item in value:
            yield from _names(item, depth + 1)


def check_payload(payload):
    for name in _names(payload):
        if SECRET_NAME.search(name):
            return f"Plugins never touch keys, tokens or webhooks ({name})"
        if PC_NAME.search(name):
            return f"Plugins don't reach the PC: no paths, files, folders or links ({name})"
    return None


def check_command(page, operation, payload, permissions=()):
    page, operation = str(page or "").casefold(), str(operation or "").casefold()
    if not page or not operation:
        return "A deck command needs a page and an operation"
    if page in CLOSED_PAGES:
        return "Plugins don't turn plugins on or off, or change what they're allowed"
    if PC_OPERATION.search(operation):
        return f"Plugins don't reach the PC: {operation} opens, saves or fetches files, folders or links"
    if COPY_OPERATION.search(operation) and "clipboard" not in permissions:
        return f"{operation} copies to the clipboard: that needs the clipboard permission"
    if page == "settings" and operation != "save":
        return "In Settings, plugins change settings (vc.config.set), nothing else"
    if operation.startswith("pocket_"):
        # 6.0.1: Pocket Deck's buttons are chosen in Helm, and who may press them is who may press keys from the network.
        return "Plugins don't change Pocket Deck: its buttons, or who may press them"
    return check_payload(payload)


def check_action(action, payload, permissions=()):
    """One of the deck's actions (vc.deck.action): its workspace commands as check_command says, Overlay Studio's
    and the music player's operations, and the rest by name."""
    action = str(action or "").casefold()
    payload = payload if isinstance(payload, dict) else {}
    if not action:
        return "Which action?"
    if action == "workspace":
        return check_command(payload.get("page"), payload.get("operation"), payload, permissions)
    if action in CLOSED_ACTIONS:
        return f"Plugins don't send {action}: quitting, the updater and the app's housekeeping are yours"
    for name in (action, str(payload.get("operation") or "")):
        if PC_OPERATION.search(name):
            return f"Plugins don't reach the PC: {name} opens, saves or fetches files, folders or links"
        if COPY_OPERATION.search(name) and "clipboard" not in permissions:
            return f"{name} copies to the clipboard: that needs the clipboard permission"
    return check_payload(payload)


def check_setting(key):
    key = str(key or "")
    if not key:
        return "Which setting?"
    if SECRET_NAME.search(key):
        return "Plugins never touch keys, tokens or webhooks"
    if PC_NAME.search(key):
        return "Plugins don't reach the PC: no paths, files, folders or links"
    if PROTECTED_SETTING.match(key):
        return "Plugins don't change the plugins' switches, the Local API's doors, Pocket Deck or the updater"
    return None


def same_kind(old, new):
    """A setting keeps its kind: a switch stays a switch, a number a number, a list a list."""
    if isinstance(old, bool) or isinstance(new, bool):
        return isinstance(old, bool) and isinstance(new, bool)
    if isinstance(old, (int, float)):
        return isinstance(new, (int, float))
    if old is None:
        return isinstance(new, (str, int, float, bool)) or new is None
    return type(old) is type(new)
