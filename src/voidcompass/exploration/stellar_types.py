"""Display labels for Elite Dangerous journal ``StarType`` identifiers, and what each star pays scanned.

Raw identifiers must remain intact for route fuel, valuation, and biological
prediction logic.  UI code should use :func:`star_type_label` instead.
"""

from __future__ import annotations

import math
import re


_STAR_TYPE_LABELS = {
    "TTS": "T Tauri Star",
    "AeBe": "Herbig Ae/Be Star",
    "W": "Wolf-Rayet Star",
    "WN": "Wolf-Rayet N Star",
    "WNC": "Wolf-Rayet NC Star",
    "WC": "Wolf-Rayet C Star",
    "WO": "Wolf-Rayet O Star",
    "CS": "Carbon Star (CS)",
    "C": "Carbon Star",
    "CN": "Carbon Star (CN)",
    "CJ": "Carbon Star (CJ)",
    "CHd": "Carbon Star (CHd)",
    "MS": "MS-type Star",
    "S": "S-type Star",
    "D": "White Dwarf (D)",
    "DA": "White Dwarf (DA)",
    "DAB": "White Dwarf (DAB)",
    "DAO": "White Dwarf (DAO)",
    "DAZ": "White Dwarf (DAZ)",
    "DAV": "White Dwarf (DAV)",
    "DB": "White Dwarf (DB)",
    "DBZ": "White Dwarf (DBZ)",
    "DBV": "White Dwarf (DBV)",
    "DO": "White Dwarf (DO)",
    "DOV": "White Dwarf (DOV)",
    "DQ": "White Dwarf (DQ)",
    "DC": "White Dwarf (DC)",
    "DCV": "White Dwarf (DCV)",
    "DX": "White Dwarf (DX)",
    "N": "Neutron Star",
    "NS": "Neutron Star",
    "H": "Black Hole",
    "BH": "Black Hole",
    "SupermassiveBlackHole": "Supermassive Black Hole",
    "X": "Exotic Star",
    "A_BlueWhiteSuperGiant": "A Blue-White Supergiant",
    "B_BlueWhiteSuperGiant": "B Blue-White Supergiant",
    "F_WhiteSuperGiant": "F White Supergiant",
    "G_WhiteSuperGiant": "G White Supergiant",
    "K_OrangeGiant": "K Orange Giant",
    "M_RedGiant": "M Red Giant",
    "M_RedSuperGiant": "M Red Supergiant",
    "RoguePlanet": "Rogue Planet",
    "Nebula": "Nebula",
    "StellarRemnantNebula": "Stellar Remnant Nebula",
}


def star_type_label(star_type, default="", *, include_star=False):
    """Return a readable label while accepting unknown future identifiers."""
    raw = str(star_type or "").strip()
    if not raw:
        return default
    if include_star and raw in {"O", "B", "A", "F", "G", "K", "M", "L", "T", "Y"}:
        return f"{raw} Star"
    known = _STAR_TYPE_LABELS.get(raw)
    if known:
        return known
    words = raw.replace("_", " ")
    words = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", " ", words)
    return re.sub(r"\s+", " ", words).strip()


def star_value(star_type, mass=0):
    """What a star pays scanned, before any first-discovery bonus: k + mass × k / 66.25, the game's formula as
    EDDiscovery has it. k is 14057 for a white dwarf, 22628 for a neutron star or black hole, 33.5678 for a
    supermassive black hole and 1200 for every other star. ``star_type`` is the journal's code ("DA", "N", "H",
    "SupermassiveBlackHole") or a name as Spansh and EDSM give it ("White Dwarf (DA) Star", "Neutron Star")."""
    raw = str(star_type or "").strip()
    low = raw.casefold()
    if "supermassive" in low:
        k = 33.5678
    elif raw in ("N", "NS", "H", "BH") or "neutron" in low or "black hole" in low:
        k = 22628.0
    elif re.fullmatch(r"D[A-Z]{0,2}", raw) or "white dwarf" in low:
        k = 14057.0
    else:
        k = 1200.0
    try:
        mass = float(mass or 0)
    except (TypeError, ValueError):
        mass = 0.0
    if not math.isfinite(mass) or mass < 0:
        mass = 0.0
    return int(round(k + mass * k / 66.25))
