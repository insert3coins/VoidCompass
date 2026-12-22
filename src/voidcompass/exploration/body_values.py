"""What a body pays Universal Cartographics: the game's formula as EDDiscovery has it (from 3.3).

Pure, so the scanner, the cartographic data you carry (unsold_carto) and its rebuild from the journals
value a body alike. Stars by :func:`stellar_types.star_value`.
"""

from __future__ import annotations

from voidcompass.exploration.stellar_types import star_value

Q = 0.56591828


def planet_k(planet_class, terraformable=False):
    """A planet's k value: what its class pays, before its mass."""
    planet_class = planet_class or ""
    if planet_class == "Metal rich body":
        return 21790
    if planet_class == "Ammonia world":
        return 96932
    if planet_class == "Sudarsky class I gas giant":
        return 1656
    if planet_class in ("Sudarsky class II gas giant", "High metal content body"):
        return 9654 + (100677 if terraformable else 0)
    if planet_class == "Water world":
        return 64831 + (116295 if terraformable else 0)
    if planet_class.startswith("Earth"):
        return 64831 + 116295
    return 300 + (93328 if terraformable else 0)


def is_star(planet_class, star_type):
    """Whether a body is a star: a StarType, or a star's code saved where a planet class goes."""
    if star_type:
        return True
    return bool(planet_class and (len(planet_class) < 8 or (len(planet_class) > 1 and planet_class[1] == "_")
                                  or planet_class in ("SupermassiveBlackHole", "Nebula", "StellarRemnantNebula")))


def body_value(planet_class, star_type, terraformable, mass, first_discoverer, mapped, first_mapped, efficient=True):
    """What a body pays: scanned, or mapped with your own probes (``efficient``: in the probes the game asked of you).
    A star is its type and mass alone."""
    if is_star(planet_class, star_type):
        return star_value(star_type or planet_class or "", mass)
    k = planet_k(planet_class, terraformable)
    multiplier = 1
    if mapped:
        if first_discoverer and first_mapped:
            multiplier = 3.699622554
        elif first_mapped:
            multiplier = 8.0956
        else:
            multiplier = 3.3333333333
    value = (k + k * Q * pow(mass or 0, 0.2)) * multiplier
    if mapped:
        value += max(value * 0.3, 555)
        if efficient:
            value *= 1.25
    value = max(500, value)
    if first_discoverer:
        value *= 2.6
    return int(round(value))
