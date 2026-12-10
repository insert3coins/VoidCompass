"""A crime's jurisdictions (5.8.9, Law & Disorder). CommitCrime used to name one faction with its bounty or fine;
since the update it lists each jurisdiction (a faction or a Power) with its bounty and whether that's confirmed yet,
and CrimeConfirm lists what was confirmed. These read every shape, so older journals still count."""

from __future__ import annotations


def _whole(value):
    try:
        return int(round(float(value)))
    except (TypeError, ValueError):
        return 0


def jurisdictions(raw):
    """Each jurisdiction a CommitCrime or CrimeConfirm names: {"type": "Faction" or "Power", "name", "bounty", "fine",
    "confirmed"}. A crime from before the update is one faction's, confirmed."""
    raw = raw or {}
    rows = [row for row in raw.get("Jurisdictions") or () if isinstance(row, dict)]
    if rows:
        # A Name can be the game's symbol ("$faction_PilotsFederation;", schemas 1d8bf3d): its Name_Localised is the name.
        return [{"type": str(row.get("Type") or ""), "name": str(row.get("Name_Localised") or row.get("Name") or ""),
                 "bounty": _whole(row.get("Bounty", row.get("ConfirmedBounty"))),
                 "fine": _whole(row.get("Fine", row.get("ConfirmedFine"))),
                 # CrimeConfirm's rows are confirmed by being there.
                 "confirmed": bool(row.get("Confirmed", "ConfirmedBounty" in row or "ConfirmedFine" in row))}
                for row in rows]
    if raw.get("Faction") or raw.get("Bounty") or raw.get("Fine"):
        return [{"type": "Faction", "name": str(raw.get("Faction") or ""), "bounty": _whole(raw.get("Bounty")),
                 "fine": _whole(raw.get("Fine")), "confirmed": True}]
    return []


def faction(raw):
    """The faction the crime was against (its first faction jurisdiction), or ""."""
    return next((row["name"] for row in jurisdictions(raw) if row["type"].casefold() == "faction" and row["name"]), "")


def bounty(raw):
    return sum(row["bounty"] for row in jurisdictions(raw))


def fine(raw):
    return sum(row["fine"] for row in jurisdictions(raw))


def unconfirmed(raw):
    """A bounty or fine not confirmed yet: until it is, other commanders may attack you for it."""
    return any(not row["confirmed"] and (row["bounty"] or row["fine"]) for row in jurisdictions(raw))
