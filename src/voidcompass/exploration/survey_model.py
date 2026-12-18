"""What a system's survey comes to (6.0.1, from the old Survey overlay's own code): its worlds, the life on them and what it
could pay, what the Codex still lacks, and which world to go to next. The Survey overlay, the Navigation HUD, Explore & Survey,
Planetary Operations, Pocket Deck and the Local API all read it here, so they say the same."""
from voidcompass.exploration import bio_values
from voidcompass.exploration.notable_bodies import build_notable_body_rows


def _safe_int(value, default=0):
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return int(default)


def _short_body_name(name, system_name):
    name = str(name or 'Unknown body').strip()
    system = str(system_name or '').strip()
    prefix = system + ' '
    if system and name.casefold().startswith(prefix.casefold()):
        return name[len(prefix):].strip() or name
    return name


def _planet_label(value):
    label = str(value or '').strip()
    if label.casefold().endswith(' body'):
        label = label[:-5]
    return label


def planet_label(value):
    """A kind of world, short: "High metal content", "Class I gas giant"."""
    label = _planet_label(value).removeprefix('Sudarsky ')
    return label[:1].upper() + label[1:]


def _body_display_name(name, system_name, planet_class=None, terraformable=False):
    designation = _short_body_name(name, system_name)
    planet = _planet_label(planet_class)
    label = f'{designation} · {planet}' if planet else designation
    if terraformable:
        label += ' · TF'
    return label


def survey_body_name(item, system_name):
    """A scanned body as the survey names it."""
    return _body_display_name(item.get('name'), system_name, item.get('planet_class'), item.get('terraformable'))


def _body_visual_meta(item, system_name):
    """Expose only scan-backed facts for the illustrated body cards.

    A surface-signal event may precede the body's ``Scan`` event. In that
    case the designation is known, but its class, atmosphere and rings are
    not; an empty label/``None`` lets the renderer show a neutral globe.
    """
    rings = item.get('rings')
    return {
        'designation': _short_body_name(item.get('name'), system_name),
        'class_label': _planet_label(item.get('planet_class')),
        'atmosphere_label': str(item.get('atmosphere_type') or item.get('atmosphere') or '').strip(),
        'ring_count': len(rings) if isinstance(rings, (list, tuple)) else None,
        # Surface temperature (EDDiscovery shows it; species depend on it).
        'temperature_k': round(float(item['surface_temp'])) if isinstance(item.get('surface_temp'), (int, float)) else None,
        # What stands out about it (EDDiscovery's notes).
        'notes': _body_notes(item),
    }


def _body_notes(item):
    # The orrery's cached facts (5.6.1): the survey was rebuilding them too.
    from voidcompass.exploration.stellar_cartography import _cached_body_facts
    try:
        return list(_cached_body_facts(item, bool(item.get('is_star'))).get('notes') or ())
    except Exception:
        return []


def _body_matches(item, body_id, body_name):
    if body_id is not None and str(item.get('body_id')) == str(body_id):
        return True
    return bool(body_name and str(item.get('name') or '').casefold() == str(body_name).casefold())


def _signal_record(body_signals, body_id):
    """Find a body's latest signal record across restored int/string keys."""
    if body_id is None or not isinstance(body_signals, dict):
        return None
    for key in (body_id, str(body_id)):
        value = body_signals.get(key)
        if isinstance(value, dict):
            return value
    try:
        value = body_signals.get(int(body_id))
    except (TypeError, ValueError):
        value = None
    return value if isinstance(value, dict) else None


def survey_bodies(scan_items, body_signals):
    """Merge journal scan rows with the newer surface-signal cache.

    FSS/SAASignalsFound can arrive before the matching detailed ``Scan`` row,
    and restored profiles may briefly hydrate the two caches in separate UI
    passes.  Work on copies so nothing here changes dashboard state.
    """
    bodies = [dict(row) for row in scan_items or [] if not row.get('is_star')]
    represented = set()
    for body in bodies:
        body_id = body.get('body_id')
        if body_id is not None:
            represented.add(str(body_id))
        signals = _signal_record(body_signals, body_id)
        if not signals:
            continue
        body['bio_count'] = _safe_int(signals.get('bio'), _safe_int(body.get('bio_count')))
        body['geo_count'] = _safe_int(signals.get('geo'), _safe_int(body.get('geo_count')))
        body['mining_count'] = _safe_int(signals.get('mining'), _safe_int(body.get('mining_count')))
        body['dss_complete'] = bool(body.get('dss_complete') or signals.get('dss_complete'))
        for key in ('dss_probes_used', 'dss_efficiency_target', 'dss_efficiency_met'):
            if signals.get(key) is not None:
                body[key] = signals.get(key)
        if signals.get('genuses'):
            body['genuses'] = list(signals['genuses'])
        if signals.get('sites'):
            body['sites'] = dict(signals['sites'])
    for body_id, signals in (body_signals or {}).items():
        if not isinstance(signals, dict) or str(body_id) in represented:
            continue
        bio_count = _safe_int(signals.get('bio'))
        geo_count = _safe_int(signals.get('geo'))
        mining_count = _safe_int(signals.get('mining'))
        if not bio_count and (not geo_count) and (not mining_count):
            continue
        bodies.append({'body_id': body_id, 'name': signals.get('body_name') or f'Body {body_id}', 'bio_count': bio_count, 'geo_count': geo_count, 'mining_count': mining_count, 'genuses': list(signals.get('genuses') or []), 'organic_scans': {}, 'organic_complete_count': 0, 'dss_complete': bool(signals.get('dss_complete')), 'dss_probes_used': signals.get('dss_probes_used'), 'dss_efficiency_target': signals.get('dss_efficiency_target'), 'dss_efficiency_met': signals.get('dss_efficiency_met')})
    return bodies


def _genus_name(value):
    if isinstance(value, dict):
        return value.get('Genus_Localised') or value.get('Name_Localised') or value.get('name') or value.get('Genus') or value.get('Name')
    return str(value) if value else ''


def _credits(value):
    value = _safe_int(value)
    if value >= 1000000:
        return f'{value / 1000000:.2f} M'
    if value >= 1000:
        return f'{value / 1000:.0f} K'
    return f'{value:,}' if value else '-'


def _bio_display_name(name, variant=None):
    """Prefer the localized variant without repeating its species prefix."""
    name = str(name or 'Organic').strip()
    variant = str(variant or '').strip()
    if not variant:
        return name
    if variant.casefold().startswith(name.casefold()):
        return variant
    return f'{name} · {variant}'


PREDICTED_KINDS = frozenset({'predicted', 'possible'})


def _predicted_display_name(genus, species):
    """Name the species behind a prediction while the row stays HUD-narrow."""
    epithets = []
    for entry in species:
        name = str(entry.get('name') or '').strip()
        if name.casefold().startswith(genus.casefold()):
            epithet = name[len(genus):].strip()
        elif name.casefold().endswith(genus.casefold()):
            epithet = name[:-len(genus)].strip()
        else:
            continue
        if epithet and epithet not in epithets:
            epithets.append(epithet)
    if not epithets or len(epithets) > 2:
        return genus if not epithets else f'{genus} ×{len(epithets)}'
    return f"{genus} {'/'.join(epithets)}"


_SPECIES_KEYS = None


def _species_key(entry):
    """The game's identifier for a predicted species (older cached
    predictions carry only its English name)."""
    global _SPECIES_KEYS
    key = str(entry.get('key') or '').strip()
    if key:
        return key
    if _SPECIES_KEYS is None:
        from voidcompass.exploration import bio_requirements
        _SPECIES_KEYS = {
            str(species.get('name') or '').casefold(): species_key
            for species_map in bio_requirements.CATALOG.values()
            for species_key, species in species_map.items()
        }
    return _SPECIES_KEYS.get(str(entry.get('name') or '').strip().casefold(), '')


def _codex_species(genus, species):
    """``[{'epithet', 'key'}]`` for the species behind a genus row."""
    rows = []
    for entry in species or ():
        name = str(entry.get('name') or '').strip()
        if name.casefold().startswith(genus.casefold()):
            epithet = name[len(genus):].strip()
        elif name.casefold().endswith(genus.casefold()):
            epithet = name[:-len(genus)].strip()
        else:
            epithet = name
        # A single-species family is named for itself (Crystalline Shards).
        epithet = epithet or name
        # A species whose identifier is unknown keeps its place, unflagged,
        # so the row still names every species it could be.
        key = _species_key(entry)
        if epithet and all(row['epithet'] != epithet for row in rows):
            rows.append({'epithet': epithet, 'key': key, 'name': name})
    return rows


_GENUS_SPECIES_KEYS = None


def _genus_species_keys(genus):
    """Every catalogue species identifier of a genus (for a DSS-detected
    genus no prediction names)."""
    global _GENUS_SPECIES_KEYS
    if _GENUS_SPECIES_KEYS is None:
        from voidcompass.exploration import bio_requirements
        _GENUS_SPECIES_KEYS = {}
        for genus_key, species_map in bio_requirements.CATALOG.items():
            family = bio_requirements.GENUS_FAMILIES.get(genus_key) or ''
            _GENUS_SPECIES_KEYS.setdefault(family.casefold(), []).extend(species_map)
    keys = list(_GENUS_SPECIES_KEYS.get(str(genus or '').casefold(), ()))
    if not keys:
        # Families the species catalogue lacks (Bark Mounds, Amphora Plant):
        # their entries from the packaged Codex reference (SrvSurvey's codexRef).
        from voidcompass.exploration import bio_reference
        keys = list(bio_reference.genus_entry_ids().get(str(genus or '').casefold(), ()))
    return keys


# 'logged': already in the Codex for this region. Shown as a dim tick so a
# colour is never left unmarked (a blank read as 'unknown' to new players).
_CODEX_RANK = {'new': 2, 'region': 1, 'logged': .5}


def _strongest(flags):
    return max(flags, key=lambda flag: _CODEX_RANK.get(flag, 0), default='')


def _criteria_species(genus, known):
    """``codex_species`` rows for the species the bio criteria themselves
    predict for a genus (``bio_variants`` marks them ``predicted``)."""
    genus = str(genus or '').strip()
    rows = []
    for name, options in sorted((known or {}).items()):
        if not any(option.get('predicted') for option in options):
            continue
        if not name.startswith(genus.casefold() + ' '):
            continue
        epithet = name[len(genus):].strip().title()
        rows.append({'epithet': epithet, 'key': '', 'name': name})
    return rows


def annotate_codex(model, lookup, variants=None):
    """Mark what the Codex still lacks (SrvSurvey's flags): ``codex`` is
    'new' (never logged), 'region' (not in this galactic region) or ''.

    ``lookup(kind, key, body_id)`` answers for a 'species', a 'variant' being
    sampled or a predicted colour 'entry'. ``variants(body_id)`` names the
    colours each species would show there (``bio_variants``), so a colour the
    Codex lacks is flagged even when another colour of the species is logged.
    In the focused body view a row lists its species with those colours
    (``codex_lines``), as SrvSurvey's bio panel does; elsewhere the row
    carries its strongest flag.
    """
    if not model or not callable(lookup):
        return model
    colours_for = {}
    raw_lookup = lookup

    def lookup(kind, key, body_id):
        # Nothing missing here, for a known entry, reads as "logged".
        flag = raw_lookup(kind, key, body_id)
        return flag if flag else ('logged' if key else '')

    def colours(body_id):
        if not callable(variants) or body_id is None:
            return {}
        if body_id not in colours_for:
            try:
                colours_for[body_id] = variants(body_id) or {}
            except Exception:
                colours_for[body_id] = {}
        return colours_for[body_id]

    def mark(detail, body_id, lines_wanted):
        if detail.get('variant_key'):
            detail['codex'] = lookup('variant', detail['variant_key'], body_id)
            return
        if detail.get('kind') in ('complete', 'sample'):
            # A sample saved before the game's id for its colour was kept: its species still says.
            key = _species_key({'name': detail.get('name'), 'key': detail.get('species_key')})
            detail['codex'] = lookup('species', key, body_id) if key else ''
            return
        known = colours(body_id)
        species = detail.get('codex_species') or ()
        if detail.get('codex_genus'):
            # A genus the game found but BioScan's rules did not predict:
            # the species the bio criteria expect here, as SrvSurvey shows.
            species = _criteria_species(detail.get('name'), known)
            _narrow_value(detail, species)
        if not species and detail.get('codex_genus'):
            # Whole-genus answer: flagged only when every species of it is
            # unlogged (anywhere, or in this region), so never overclaims.
            flags = {lookup('species', key, body_id) for key in detail['codex_genus']}
            detail['codex'] = 'new' if flags == {'new'} else 'region' if flags <= {'new', 'region'} else ''
            return
        lines = []
        for row in species:
            options = known.get(str(row.get('name') or '').casefold()) or ()
            parts = [{'text': option['colour'], 'flag': lookup('entry', option['key'], body_id)}
                     for option in options]
            if parts:
                flag = _strongest(part['flag'] for part in parts)
            else:
                flag = lookup('species', row['key'], body_id) if row.get('key') else ''
            lines.append({'species': row['epithet'], 'flag': flag, 'variants': parts})
        if not any(line['variants'] for line in lines) and not any(row.get('key') for row in species):
            return
        detail['codex'] = _strongest(line['flag'] for line in lines)
        # A species named for the genus itself (Crystalline Shards) has no
        # line of its own to add.
        genus = str(detail.get('name') or '').casefold()
        if lines_wanted and all(line['species'].casefold() != genus for line in lines):
            detail['codex_lines'] = lines

    if model.get('mode') == 'body':
        body_id = (model.get('body') or {}).get('body_id')
        for detail in model.get('rows') or ():
            mark(detail, body_id, detail.get('kind') in PREDICTED_KINDS or detail.get('kind') == 'detected')
        _resum_body(model, (model.get('body') or {}).get('bio_count'), model.get('rows'))
    else:
        for row in model.get('rows') or ():
            for detail in row.get('bio_details') or ():
                mark(detail, row.get('body_id'), False)
            for detail in row.get('bio_guesses') or ():
                mark(detail, row.get('body_id'), False)
            _resum_body(row, row.get('bio_count'), row.get('bio_details'))
    return model


def _guesses(details):
    """A world's likely species for the biology not identified yet (5.7.9): the
    system view lists them under it, after what the journal confirmed."""
    return [detail for detail in details if detail.get('kind') in PREDICTED_KINDS and not detail.get('also')]


def _narrow_value(detail, species):
    """Once the species a detected genus can be are known, its value is
    theirs, not the whole genus's (Bacterium Acies is 1M, not 1-8.42M)."""
    values = [bio_values.species_value(row.get('name')) for row in species or ()]
    values = [_safe_int(value) for value in values if value]
    if not values:
        return
    bonus = bio_values.FIRST_LOGGED_MULTIPLIER if detail.get('first_logged_bonus') else 1
    detail['min_value'], detail['max_value'] = min(values) * bonus, max(values) * bonus
    detail['narrowed'] = True


def _resum_body(target, bio_count, details):
    """Re-add a body's estimate from its rows when a row was narrowed and
    the rows account for every biological signal on it."""
    details = [row for row in details or () if row.get('kind') not in PREDICTED_KINDS]
    if not any(row.get('narrowed') for row in details):
        return
    if not details or len(details) != _safe_int(bio_count):
        return
    target['min_value'] = sum(_safe_int(row.get('value') or row.get('min_value')) for row in details)
    target['max_value'] = sum(_safe_int(row.get('value') or row.get('max_value')) for row in details)


def body_codex_flag(item, lookup, variants=None, left=False):
    """The strongest Codex flag among a body's biology ('new', 'region' or
    ''): what the survey would flag on it, for one-line summaries
    such as the Explore survey board. ``left``: only what you haven't sampled."""
    if not item or not callable(lookup):
        return ''
    model = {'mode': 'body', 'body': {'body_id': item.get('body_id')},
             'rows': [row for row in body_detail_rows(item) if not (left and row['kind'] in ('complete', 'sample'))]}
    annotate_codex(model, lookup, variants)
    return _strongest(row.get('codex') or '' for row in model['rows'])


def _base_value_range(item, left=False):
    return rows_value_range(_base_detail_rows(item), item.get('bio_count'), left)


def rows_value_range(rows, signals, left=False):
    """What a world's life is worth, lowest and highest: what you've sampled there, and for each signal still unnamed the
    least or the best it could be. A world has only one of each kind, so none counts twice (6.0.1); the kinds the probes
    named come first, then the likely ones, then whatever else could be. ``left``: only what you haven't finished."""
    found = [row for row in rows if row['kind'] in ('complete', 'sample')]
    low = high = sum(_safe_int(row.get('value')) for row in found if not (left and row['kind'] == 'complete'))
    span = lambda row: (_safe_int(row.get('min_value')), _safe_int(row.get('max_value')))
    sure = [span(row) for row in rows if row['kind'] == 'detected']
    likely = [span(row) for row in rows if row['kind'] in PREDICTED_KINDS and not row.get('also')]
    others = next((row['spans'] for row in rows if row.get('also')), ())
    unnamed = max(_safe_int(signals) - len(found), len(sure))
    for spans in (sure, likely, others):
        low += sum(sorted(span[0] for span in spans)[:unnamed])
        high += sum(sorted((span[1] for span in spans), reverse=True)[:unnamed])
        unnamed = max(0, unnamed - len(spans))
    return (low, high)


def _base_detail_rows(item):
    rows = []
    represented = set()
    scans = list((item.get('organic_scans') or {}).values())
    scans.sort(key=lambda row: (not bool(row.get('is_complete')), str(row.get('species') or '')))
    for scan in scans:
        species = scan.get('species') or scan.get('genus') or 'Organic'
        genus = scan.get('genus') or species.split(' ', 1)[0]
        represented.add(str(genus).casefold())
        sample = _safe_int(scan.get('sample_idx'))
        complete = bool(scan.get('is_complete'))
        rows.append({'status': 'COMPLETE' if complete else f'SAMPLE {sample}/3' if sample else 'LOGGED', 'name': species, 'variant': scan.get('variant') or '', 'variant_key': scan.get('variant_codex') or '', 'species_key': scan.get('species_codex') or '', 'display_name': _bio_display_name(species, scan.get('variant')), 'value': bio_values.species_value(species) or _safe_int(scan.get('species_value')), 'kind': 'complete' if complete else 'sample', 'progress': 3 if complete else sample, 'genus': genus})
    # The species a DSS-detected genus could be come from the predictions.
    predicted_species = {
        _genus_name(raw).casefold(): list(raw.get('species') or ())
        for raw in item.get('predicted_genuses') or () if isinstance(raw, dict)
    }
    predicted = [raw for raw in item.get('predicted_genuses') or () if isinstance(raw, dict)]
    likely = bio_values.likely_genera(predicted)
    # 5.7.8: Starling's rules widen what's possible; the genera only they allow
    # are one line, so the likely ones stay readable.
    others = [raw for raw in predicted if raw not in likely]
    signals = _safe_int(item.get('bio_count'))
    for source, kind in ((item.get('genuses') or [], 'detected'), (likely, 'predicted')):
        # Every signal here has a name, by your probes or your samples, so nothing else could be here (6.0.1).
        if kind == 'predicted' and signals and len(represented) >= signals:
            return rows
        for raw in source:
            name = _genus_name(raw)
            key = name.casefold()
            if not name or key in represented:
                continue
            represented.add(key)
            info = bio_values.genus_info(name)
            low = info.get('min_value')
            high = info.get('max_value')
            display = name
            row_kind = kind
            status = 'DETECTED' if kind == 'detected' else 'PREDICTED'
            species = list(raw.get('species') or ()) if isinstance(raw, dict) else []
            # Within a likely genus, its likely species (5.7.8: Starling's rules add possibles).
            species = [entry for entry in species if entry.get('likely', True)] or species
            # A kind the probes named is worth what it can be on this world, as it's listed (6.0.1), not its family's best.
            fits = species or [entry for entry in predicted_species.get(key) or () if isinstance(entry, dict)]
            fits = [entry for entry in fits if entry.get('likely', True)] or fits
            values = [_safe_int(entry.get('value')) for entry in fits if entry.get('value')]
            if values:
                low, high = (min(values), max(values))
            if kind == 'predicted' and species:
                if not any((entry.get('confirmed') for entry in species)):
                    row_kind = 'possible'
                    status = 'POSSIBLE'
                display = _predicted_display_name(name, species)
            codex_species = _codex_species(name, fits)      # the species it's priced as, no others
            codex_genus = [] if codex_species else _genus_species_keys(name)
            rows.append({'status': status, 'name': name, 'variant': '', 'display_name': display, 'min_value': low, 'max_value': high, 'kind': row_kind, 'progress': 0, 'genus': name, 'codex_species': codex_species, 'codex_genus': codex_genus})
    others = [raw for raw in others if _genus_name(raw).casefold() not in represented]
    if others and not item.get('genuses'):
        names = [_genus_name(raw) for raw in others]
        values = [_safe_int(entry.get('value')) for raw in others for entry in raw.get('species') or () if entry.get('value')]
        rows.append({'status': 'POSSIBLE', 'name': 'Also possible', 'variant': '',
                     'display_name': 'Also possible: ' + ', '.join(names[:5]) + (f' +{len(names) - 5}' if len(names) > 5 else ''),
                     'min_value': min(values) if values else None, 'max_value': max(values) if values else None,
                     'spans': [(min(each), max(each)) for each in ([_safe_int(entry.get('value')) for entry in raw.get('species') or () if entry.get('value')] for raw in others) if each],
                     'kind': 'possible', 'progress': 0, 'codex_species': [], 'codex_genus': [], 'also': names})
    return rows


def _bonus(item):
    """A first-footfall body pays every species five times its base value."""
    return bio_values.FIRST_LOGGED_MULTIPLIER if item.get('first_footfall') else 1


def body_value_range(item, left=False):
    low, high = _base_value_range(item, left)
    bonus = _bonus(item)
    return (low * bonus, high * bonus)


def body_detail_rows(item):
    rows = _base_detail_rows(item)
    bonus = _bonus(item)
    if bonus > 1:
        for row in rows:
            for key in ('value', 'min_value', 'max_value'):
                if row.get(key):
                    row[key] = _safe_int(row[key]) * bonus
            if row.get('spans'):
                row['spans'] = [tuple(value * bonus for value in span) for span in row['spans']]
            row['first_logged_bonus'] = True
    return rows


# Explore & Survey's facts a world carries here (5.7.8): one table for both.
EXPLORE_FACTS = ('first_discovered', 'first_mapped', 'footfall_open', 'codex_type', 'codex_type_name', 'record', 'order', 'leg_ls',
                 'value_now', 'value_max', 'mapped', 'hotspots')


def _explore_index(explore):
    rows = [row for row in (explore or {}).get('rows') or () if isinstance(row, dict)]
    by_id = {str(row.get('body_id')): row for row in rows if row.get('own') and row.get('body_id') is not None}
    by_name = {str(row.get('name') or '').casefold(): row for row in rows if row.get('own')}
    return rows, by_id, by_name


def _explore_facts(row):
    facts = {key: row.get(key) for key in EXPLORE_FACTS}
    facts['ggg'] = bool(row.get('ggg') or row.get('green'))
    facts['green'] = bool(row.get('green'))
    return facts


def _spansh_body_row(row, system_name, min_notable_value):
    """A body only Spansh knows (other commanders' scans), as a row like yours,
    marked as Spansh's: its biology is what they reported, or a guess."""
    cells = [cell for cell in row.get('bio') or () if isinstance(cell, dict)]
    details = [{'status': 'REPORTED' if cell.get('state') == 'detected' else 'PREDICTED', 'name': cell.get('name') or 'Organic',
                'variant': '', 'display_name': cell.get('name') or 'Organic',
                'min_value': _safe_int(cell.get('low') or cell.get('value')), 'max_value': _safe_int(cell.get('value')),
                'kind': 'detected' if cell.get('state') == 'detected' else 'predicted', 'progress': 0} for cell in cells]
    value_max = _safe_int(row.get('value_max'))
    notable = None
    if value_max >= int(min_notable_value or 0) and not _safe_int(row.get('bio_count')):
        notable = {'value': value_max, 'rarity': 0, 'value_line': f"SPANSH · UP TO {_credits(value_max)}"}
    planet_class = str(row.get('cls_full') or row.get('cls') or '')
    return {'body_id': row.get('body_id'), 'name': row.get('name') or 'Unknown body',
            'display_name': _body_display_name(row.get('name'), system_name, planet_class, row.get('terraformable')),
            'designation': _short_body_name(row.get('name'), system_name), 'class_label': _planet_label(planet_class),
            'atmosphere_label': str(row.get('atmosphere') or ''), 'ring_count': len(row.get('rings') or ()), 'temperature_k': None, 'notes': [],
            'planet_class': planet_class, 'terraformable': bool(row.get('terraformable')),
            'bio_count': _safe_int(row.get('bio_count')), 'geo_count': _safe_int(row.get('geo_count')), 'mining_count': 0, 'sites': {},
            'complete': 0, 'bio_complete': False, 'needs_dss': True, 'dss_probes_used': None, 'dss_efficiency_target': None,
            'dss_efficiency_met': None,
            'min_value': sum(detail['min_value'] for detail in details), 'max_value': sum(detail['max_value'] for detail in details),
            'first_footfall': False, 'landable': bool(row.get('landable')), 'landable_known': True, 'gravity_g': row.get('gravity'),
            'notable': notable, 'priority': bool(row.get('bio_count') or row.get('geo_count') or notable), 'expanded': False,
            'recent_scan': False, 'scan_timestamp': None, 'bio_details': [detail for detail in details if detail['kind'] not in PREDICTED_KINDS],
            'guesses': [detail for detail in details if detail['kind'] in PREDICTED_KINDS],
            'bio_guesses': _guesses(details) if _safe_int(row.get('bio_count')) else [],
            'distance_ls': row.get('dist_ls'), 'ring_kinds': [str((ring or {}).get('type') or '') for ring in row.get('rings') or ()],
            'source': 'spansh', 'spansh_date': row.get('updated'), **_explore_facts(row)}


def build_survey_model(system_name, scan_items, focused_body_id=None, focused_body_name=None, sampling=None, scanned=0, total=0, min_notable_value=50000, palette=None, total_known=True, body_signals=None, belt_clusters=None, show_all_bodies=False, dss_stats=None, explore=None):
    """The survey of a system, or of the body you're at (``focused_body_id`` or its name)."""
    bodies = survey_bodies(scan_items, body_signals)
    # Scan rows are newest-first. Highlight the newest planet even when FSS
    # has already filled the system count and every scanned body is visible.
    latest_scan = next((row for row in scan_items or []
                        if not row.get('is_star') and row.get('planet_class')), None)

    # Each body's look and notes once per build (5.6.1): the notable list and
    # the body list share most bodies, and big systems paid for both.
    visual_cache = {}

    def visual(item):
        key = id(item)
        if key not in visual_cache:
            visual_cache[key] = _body_visual_meta(item, system_name)
        return visual_cache[key]

    def is_latest_scan(body):
        return bool(latest_scan and _body_matches(
            body, latest_scan.get('body_id'), latest_scan.get('name'),
        ))
    notable_rows = build_notable_body_rows(scan_items, min_notable_value, palette)
    scanned_by_id = {str(row.get('body_id')): row for row in scan_items or [] if row.get('body_id') is not None}
    scanned_by_name = {str(row.get('name') or '').casefold(): row for row in scan_items or []}
    for row in notable_rows:
        source = scanned_by_id.get(str(row.get('body_id'))) if row.get('body_id') is not None else None
        source = source or scanned_by_name.get(str(row.get('name') or '').casefold()) or row
        row.update(visual(source))
        row['display_name'] = _body_display_name(row.get('name'), system_name, row.get('planet_class'), row.get('terraformable'))
    notable_by_id = {str(row.get('body_id')): row for row in notable_rows if row.get('body_id') is not None}
    notable_by_name = {str(row.get('name') or '').casefold(): row for row in notable_rows}
    focus_requested = focused_body_id is not None or bool(focused_body_name)
    focused = next((row for row in bodies if _body_matches(row, focused_body_id, focused_body_name)), None)
    # A focus the scan list can't match (a body not yet FSS-scanned, or one
    # the journal names differently) falls back to the whole system rather
    # than hiding the survey while other worlds still have biology to find.
    if focus_requested and focused is not None:
        focused.update(visual(focused))
        focused['recent_scan'] = is_latest_scan(focused)
        focused_notable = notable_by_id.get(str(focused.get('body_id'))) if focused.get('body_id') is not None else None
        focused_notable = focused_notable or notable_by_name.get(str(focused.get('name') or '').casefold())
        lo, hi = body_value_range(focused)
        _ex_rows, ex_by_id, ex_by_name = _explore_index(explore)
        match = ex_by_id.get(str(focused.get('body_id'))) or ex_by_name.get(str(focused.get('name') or '').casefold())
        if match:
            focused.update(_explore_facts(match))
        focused['source'] = 'own'
        return {'mode': 'body', 'system': system_name or '', 'body': focused, 'body_display': _body_display_name(focused.get('name'), system_name, focused.get('planet_class'), focused.get('terraformable')), 'rows': body_detail_rows(focused), 'sampling': sampling, 'min_value': lo, 'max_value': hi, 'notable': focused_notable, 'notable_rows': [], 'scanned': _safe_int(scanned), 'total': _safe_int(total), 'total_known': bool(total_known), 'dss_stats': dss_stats or {}}
    rows = []
    represented_notable = set()
    for body in bodies:
        bio_count = _safe_int(body.get('bio_count'))
        geo_count = _safe_int(body.get('geo_count'))
        mining_count = _safe_int(body.get('mining_count'))
        complete = _safe_int(body.get('organic_complete_count'))
        needs_dss = not bool(body.get('dss_complete'))
        notable = notable_by_id.get(str(body.get('body_id'))) if body.get('body_id') is not None else None
        notable = notable or notable_by_name.get(str(body.get('name') or '').casefold())
        sites = {key: _safe_int(value) for key, value in (body.get('sites') or {}).items() if _safe_int(value)}
        priority = bool(bio_count or geo_count or mining_count or sites or body.get('landable') or notable)
        recent_scan = is_latest_scan(body)
        if notable:
            represented_notable.add((str(notable.get('body_id')), str(notable.get('name') or '').casefold()))
        lo, hi = body_value_range(body)
        left_low, left_high = body_value_range(body, left=True)
        body_details = body_detail_rows(body)
        rows.append({'body_id': body.get('body_id'), 'name': body.get('name') or 'Unknown body', 'display_name': _body_display_name(body.get('name'), system_name, body.get('planet_class'), body.get('terraformable')), **visual(body), 'planet_class': body.get('planet_class') or '', 'terraformable': bool(body.get('terraformable')), 'bio_count': bio_count, 'geo_count': geo_count, 'mining_count': mining_count, 'sites': sites, 'complete': complete, 'bio_complete': bool(bio_count and complete >= bio_count), 'needs_dss': needs_dss, 'dss_probes_used': body.get('dss_probes_used'), 'dss_efficiency_target': body.get('dss_efficiency_target'), 'dss_efficiency_met': body.get('dss_efficiency_met'), 'min_value': lo, 'max_value': hi, 'left_low': left_low, 'left_high': left_high, 'first_footfall': bool(body.get('first_footfall')), 'landable': bool(body.get('landable')), 'landable_known': 'landable' in body and body.get('landable') is not None, 'gravity_g': body.get('gravity_g'), 'notable': notable, 'priority': priority, 'expanded': bool(show_all_bodies and not priority), 'recent_scan': recent_scan, 'scan_timestamp': body.get('scan_timestamp'), 'bio_details': [detail for detail in body_details if detail.get('kind') not in PREDICTED_KINDS], 'bio_guesses': _guesses(body_details) if bio_count else []})
    explore_rows, ex_by_id, ex_by_name = _explore_index(explore)
    for row in rows:
        row['source'] = 'own'
        match = ex_by_id.get(str(row.get('body_id'))) or ex_by_name.get(str(row.get('name') or '').casefold())
        if match:
            row.update(_explore_facts(match))
    spansh_rows = [_spansh_body_row(row, system_name, min_notable_value) for row in explore_rows
                   if not row.get('own') and row.get('kind') == 'planet']
    rows.extend(spansh_rows)
    rows.sort(key=lambda row: (not row['recent_scan'], bool(row['bio_complete']), not bool(row['bio_count'] or row['geo_count'] or row['mining_count'] or row['landable']), not bool(row['bio_count']), row['name']))
    remaining_notable = [row for row in notable_rows if (str(row.get('body_id')), str(row.get('name') or '').casefold()) not in represented_notable]
    scan_in_progress = bool(total_known and _safe_int(total) > 0 and (_safe_int(scanned) < _safe_int(total)))
    if not rows and (not remaining_notable) and (not sampling):
        return None
    meta = (explore or {}).get('meta') or {}
    sources = {'own': sum(1 for row in rows if row.get('source') == 'own'), 'spansh': len(spansh_rows),
               'spansh_date': meta.get('spansh_date'), 'spansh_known': bool(meta.get('spansh_known')),
               'asking': (explore or {}).get('status') == 'working',
               'value_now': _safe_int(meta.get('value_now')), 'value_max': _safe_int(meta.get('value_max')),
               'ordered': _safe_int(meta.get('ordered'))} if explore else None
    return {'mode': 'system', 'system': system_name or '', 'rows': rows, 'scope': 'all' if show_all_bodies else 'compact', 'notable_rows': remaining_notable, 'sampling': sampling, 'scanned': _safe_int(scanned), 'total': _safe_int(total), 'total_known': bool(total_known), 'notable_count': len(notable_rows), 'scan_in_progress': scan_in_progress, 'dss_stats': dss_stats or {}, 'explore': sources}


# -- which world comes next ---------------------------------------------------------------------------------------------
WORTH_MAPPING_CR = 250_000
FAR_LS = 100_000   # a long way out: these come after the rest, whatever they pay


def map_value(row):
    """What a world pays once you've mapped it (only the notable ones have a figure)."""
    return _safe_int((row.get('notable') or {}).get('value'))


def worth_mapping(row):
    """A world you haven't mapped and that pays to: an earthlike, water or ammonia one, one that could be terraformed, or
    anything worth a quarter of a million or more."""
    from voidcompass.exploration.deep_survey import HIGH_VALUE_WORLDS
    return bool(row.get('needs_dss') and (row.get('terraformable') or row.get('planet_class') in HIGH_VALUE_WORLDS
                                          or map_value(row) >= WORTH_MAPPING_CR))


def living(row):
    """A world with life on it you haven't finished."""
    return bool(row.get('bio_count') and not row.get('bio_complete'))


def worth_the_trip(row):
    return row.get('source') != 'spansh' and (living(row) or worth_mapping(row))


def worth_of(row):
    """What there still is for you on a world: the most its unfinished life could pay, and its map where that pays."""
    left = row.get('left_high') if row.get('left_high') is not None else row.get('max_value') or row.get('min_value')
    return (_safe_int(left) if living(row) else 0) + (map_value(row) if worth_mapping(row) else 0)


def next_key(far_ls, worth):
    """The one order to see worlds in (6.0.1, everywhere): the best paid first, the nearest of two that pay the same, and those
    a long way out after the rest."""
    return _safe_int(far_ls) >= FAR_LS, -_safe_int(worth), _safe_int(far_ls)


def survey_order(rows, far=None):
    """The worlds worth the trip, in the order to see them, then the rest: those with something else on them first, and the
    ones only other commanders have scanned last. ``far``: {body_id: light seconds out}."""
    far = far or {}

    def key(row):
        out = far.get(row.get('body_id')) or 0
        if worth_the_trip(row):
            return (0, *next_key(out, worth_of(row)))
        told = row.get('source') == 'spansh'
        signs = bool(row.get('sites') or row.get('geo_count') or row.get('mining_count') or row.get('rhino'))
        return (2 if told else 1, not (signs or (told and row.get('bio_count'))), 0, _safe_int(out))
    return sorted(rows or (), key=key)
