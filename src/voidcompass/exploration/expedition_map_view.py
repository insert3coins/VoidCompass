"""HTML/WebGL Galactic Atlas host and profile-aware data bridge.

The former Tk/Pillow renderer has been retired. This module owns only the
small native launch surface, the immutable exploration snapshot sent to the
browser, and validated commands returned by the HTML atlas.
"""
from __future__ import annotations
from collections import defaultdict
from datetime import datetime
import math
import json
import logging
from pathlib import Path
import queue
import time
from voidcompass.exploration.explorer_fieldcraft import sector_grid
from voidcompass.exploration.exploration_intelligence import route_context
from voidcompass.exploration.galactic_map_server import GalacticMapServer
from voidcompass.exploration.expedition_manager import PLACE_KINDS
from voidcompass.exploration.galactic_regions import find_region, region_labels, region_raster
from voidcompass.exploration.map_styles import MAP_STYLES, normal_style, paper_options, ship_on_map
from voidcompass.core import home_anchor
from voidcompass.core.theme_state import THEME
from voidcompass.core.paths import resource_path
ANNOTATION_TYPES = ('Note', 'Danger', 'Region of Interest', 'Survey Target', 'Waypoint')
LAYER_NAMES = ('Regions', 'Travel', 'Planned', 'Expedition', 'Return', 'Sectors', 'Valuable', 'Biology', 'Codex', 'Photos', 'Recon', 'Revisit', 'Bookmarks', 'Orders', 'Plugins', 'Annotations')
SCOPES = ('All History', 'Current Session', 'Active Expedition')
GALACTIC_CENTRE = (0.0, 0.0, 25899.0)
GALAXY_RADIUS_LY = 51500.0
# v3: the camera is a target, a distance, a heading and a tilt; older
# saved cameras (a free position) are dropped rather than misread.
MAP_ORIENTATION = 'galactic-north-up-east-right-v3'
CAMERA_DISTANCE_LY = (20.0, 400000.0)
CAMERA_TILT_DEG = (0.0, 72.0)
# The journey the atlas draws: all of it up to this many jumps; beyond that,
# every recent jump and an even spread of the older ones.
MAX_ROUTE_POINTS = 8000
RECENT_ROUTE_POINTS = 3000
STATIC_ROOT = Path('web') / 'galactic_map'
ATLAS_ASSET = Path('assets') / 'images' / 'Galaxy' / 'voidcompass-galactic-atlas.png'

def _resource_path(relative_path):
    return resource_path(relative_path)

def _position(value):
    if not isinstance(value, (list, tuple)) or len(value) < 3:
        return None
    try:
        return tuple((float(value[index]) for index in range(3)))
    except (TypeError, ValueError):
        return None

def current_position_of(system, coords):
    """Where you are, or None. 0, 0, 0 is the default before the journal has
    said; it is only believed in Sol, or FOLLOW ME took you there (5.7.6)."""
    position = _position(coords)
    if position == (0.0, 0.0, 0.0) and str(system or '').strip().casefold() != 'sol':
        return None
    return position


def _row_epoch(row):
    value = (row or {}).get('timestamp')
    try:
        return datetime.fromisoformat(str(value or '').replace('Z', '+00:00')).timestamp()
    except (TypeError, ValueError):
        return 0.0

def _bounded_text(value, limit):
    return str(value or '').strip()[:limit]

def _sample_rows(rows, limit=MAX_ROUTE_POINTS):
    rows = list(rows or [])
    if limit <= 1:
        return rows[-1:] if rows else []
    if len(rows) <= limit:
        return rows
    last = len(rows) - 1
    return [rows[round(index * last / (limit - 1))] for index in range(limit)]

def _journey_rows(rows, limit=MAX_ROUTE_POINTS, recent=RECENT_ROUTE_POINTS):
    rows = list(rows or [])
    if len(rows) <= limit:
        return rows
    return _sample_rows(rows[:-recent], limit - recent) + rows[-recent:]

def _theme_payload():
    return {key: str(getattr(THEME, key)) for key in ('bg', 'panel', 'panel_alt', 'panel_raised', 'header', 'input', 'inset', 'border', 'border_soft', 'selection', 'accent', 'orange', 'text', 'muted', 'dim', 'green', 'yellow', 'red')}

def galactic_region_payload():
    """The 42 Codex regions as the atlas draws them: the raster and its labels."""
    return {'schema': 2, **region_raster(), 'centre': list(GALACTIC_CENTRE), 'radius': GALAXY_RADIUS_LY,
            'labels': [{'id': int(row['id']), 'name': str(row['name']), 'position': list(row['position']),
                        'weight': int(row['cells'])} for row in region_labels()]}

class ExpeditionMapView:
    """Native status surface and live bridge for the embedded Galactic Atlas."""

    def __init__(self, parent, app, open_record_callback=None):
        self.parent = parent
        self.app = app
        self.open_record_callback = open_record_callback
        self.config = getattr(app, 'config', None) or {}
        self._system_rows = []
        self._value_rows = []
        self._latest_snapshot = {}
        self._annotations = []
        self._view_state = self._normalise_view_state(self.config.get('explore_map_view_state'))
        self._focus_request = None
        self._focus_sequence = 0
        self._disposed = False
        self._embedded_parent_origin = ''
        self._status_job = None
        self._browser_commands = queue.SimpleQueue()
        self._journey_cache = (None, [], {})
        self._region_by_system = {}
        self._server_status_hint = (0, 0.0)
        pass
        self.server = GalacticMapServer(_resource_path(STATIC_ROOT), _resource_path(ATLAS_ASSET), command_callback=self._queue_browser_command, regions_provider=galactic_region_payload, status_callback=self._server_status_changed, recorder_provider=self._recorder_data)
        self.refresh()
        self._schedule_status_tick()

    @staticmethod
    def _normalise_annotations(rows):
        output = []
        for index, row in enumerate(rows or ()):
            if not isinstance(row, dict):
                continue
            position = _position(row.get('position'))
            if position is None:
                continue
            category = _bounded_text(row.get('category') or 'Note', 40)
            if category not in ANNOTATION_TYPES:
                category = 'Note'
            output.append({'id': _bounded_text(row.get('id') or f'legacy-{index}', 100), 'category': category, 'title': _bounded_text(row.get('title') or category, 120), 'note': _bounded_text(row.get('note'), 2000), 'system': _bounded_text(row.get('system'), 120), 'position': list(position), 'created': _bounded_text(row.get('created'), 80)})
        return output

    def _normalise_view_state(self, state):
        state = state if isinstance(state, dict) else {}
        layers = {name: name != 'Return' for name in LAYER_NAMES}
        for name, enabled in (state.get('layers') or {}).items():
            if name in layers:
                layers[name] = bool(enabled)
        scope = str(state.get('scope') or self.config.get('explore_map_scope') or 'All History')
        if scope not in SCOPES:
            scope = 'All History'
        camera = state.get('camera') if isinstance(state.get('camera'), dict) else {}
        target = _position(camera.get('target')) if state.get('orientation') == MAP_ORIENTATION else None
        saved_camera = None
        if target is not None:
            try:
                distance = max(CAMERA_DISTANCE_LY[0], min(CAMERA_DISTANCE_LY[1], float(camera.get('distance'))))
                heading = float(camera.get('heading') or 0.0) % 360.0
                tilt = max(CAMERA_TILT_DEG[0], min(CAMERA_TILT_DEG[1], float(camera.get('tilt') or 0.0)))
                if all(math.isfinite(value) for value in (distance, heading, tilt)):
                    saved_camera = {'target': list(target), 'distance': distance, 'heading': heading, 'tilt': tilt}
            except (TypeError, ValueError):
                saved_camera = None
        try:
            depth_scale = max(1.0, min(20.0, float(state.get('depth_scale', 4.0))))
        except (TypeError, ValueError):
            depth_scale = 4.0
        return {'renderer': 'webgl', 'orientation': MAP_ORIENTATION, 'scope': scope, 'layers': layers, 'camera': saved_camera, 'depth_scale': depth_scale, 'grid': state.get('grid') is not False, 'atmosphere': state.get('atmosphere') is not False, 'labels': state.get('labels') is not False,
                # 5.7.4: FOLLOW ME keeps the commander centred as they travel.
                'follow': state.get('follow') is True,
                # 5.8.8: how the map looks (the Galaxy Minimap wears it too), and the Paper style's own options.
                'style': normal_style(state.get('style')), 'paper': paper_options(state.get('paper'))}

    def apply_view_state(self, state):
        self._view_state = self._normalise_view_state(state)
        if hasattr(self, 'server'):
            self.refresh()

    def view_state(self):
        return dict(self._view_state)

    def _persist_view_state(self):
        self.config['explore_map_view_state'] = dict(self._view_state)
        self.config['explore_map_scope'] = self._view_state.get('scope', 'All History')
        persist = getattr(self.app, '_persist_config', None)
        if callable(persist):
            persist()

    def _persist_annotations(self):
        self.config['explore_map_annotations'] = [dict(row) for row in self._annotations]
        persist = getattr(self.app, '_persist_config', None)
        if callable(persist):
            persist()

    @staticmethod
    def _light_route_row(row):
        position = _position(row.get('pos'))
        if position is None:
            return None
        return {'system': _bounded_text(row.get('system'), 120), 'pos': list(position), 'timestamp': _bounded_text(row.get('timestamp'), 80), 'jump_dist': round(float(row.get('jump_dist') or 0.0), 3), 'star_class': _bounded_text(row.get('star_class'), 40), 'fss_complete': bool(row.get('fss_complete'))}

    def _build_markers(self, survey_snapshot, bookmarks, positions):
        markers = []

        def add(layer, kind, system='', subject='', detail='', position=None, **extra):
            position_value = _position(position) or positions.get(str(system or '').casefold())
            if position_value is None:
                return
            row = {'layer': layer, 'kind': kind, 'system': _bounded_text(system, 120), 'subject': _bounded_text(subject or kind, 160), 'detail': _bounded_text(detail, 500), 'position': list(position_value)}
            row.update(extra)
            markers.append(row)
        grouped_values = defaultdict(list)
        for row in self._value_rows:
            if row.get('system'):
                grouped_values[str(row['system'])].append(row)
        for system, rows in grouped_values.items():
            top = max(rows, key=lambda row: int(row.get('value') or 0))
            add('Valuable', 'Valuable', system, top.get('body') or f'{len(rows)} valuable worlds', f"{len(rows)} retained · top {int(top.get('value') or 0):,} cr")
        for row in self._system_rows:
            signals = int(row.get('bio_signals') or 0)
            if signals:
                add('Biology', 'System', row.get('system'), 'Biological survey', f"{signals} biological signal{('s' if signals != 1 else '')}")

        def grouped(rows):
            output = defaultdict(list)
            for row in rows or ():
                if isinstance(row, dict) and row.get('system'):
                    output[str(row['system'])].append(row)
            return output
        for system, rows in grouped(survey_snapshot.get('codex')).items():
            add('Codex', 'Codex', system, rows[-1].get('name') or 'Codex records', f'{len(rows)} Codex record(s)')
        for system, rows in grouped(survey_snapshot.get('screenshots')).items():
            add('Photos', 'Photo', system, rows[-1].get('body') or 'Screenshot', f'{len(rows)} screenshot(s)')
        for row in survey_snapshot.get('candidates') or ():
            add('Recon', 'Recon', row.get('system'), 'Recon candidate', f"{int(row.get('score') or 0)}/100 {row.get('grade') or ''}")
        for row in survey_snapshot.get('revisit_queue') or ():
            add('Revisit', 'Revisit', row.get('system'), 'Unfinished exploration', row.get('detail') or 'Worthwhile survey work remains', position=row.get('position'))
        for row in bookmarks:
            add('Bookmarks', 'Bookmark', row.get('system'), row.get('title') or row.get('kind') or 'Bookmark', ' · '.join(filter(None, (PLACE_KINDS.get(str(row.get('kind') or ''), ''), str(row.get('body') or ''), 'visited' if row.get('status') == 'visited' else '', ', '.join(row.get('tags') or [])))), position=row.get('position'), bookmark_id=row.get('id'))
        for row in self._annotations:
            add('Annotations', 'Annotation', row.get('system'), row.get('title'), row.get('note') or row.get('category'), position=row.get('position'), annotation_id=row.get('id'), category=row.get('category'), note=row.get('note'))
        manager = getattr(self.app, 'expedition_manager', None)
        active = manager.active() if manager else None
        plan = (active or {}).get('sector_plan')
        if isinstance(plan, dict) and plan.get('center'):
            grid = sector_grid(survey_snapshot.get('route_points') or (), plan.get('center'), plan.get('radius_ly', 500), plan.get('cell_size_ly', 100))
            cells = list(grid.get('cells') or [])
            important = [row for row in cells if row.get('status') != 'untouched']
            untouched = [row for row in cells if row.get('status') == 'untouched']
            allowance = max(0, 140 - len(important))
            if allowance and len(untouched) > allowance:
                untouched = _sample_rows(untouched, allowance)
            for row in important + untouched[:allowance]:
                status = str(row.get('status') or 'untouched')
                add('Sectors', 'Sector', '', f"{plan.get('name') or 'Expedition sector'} · cell {row.get('id')}", f"{status.title()} · {int(row.get('surveyed_systems') or 0)}/{int(row.get('visited_systems') or 0)} visited systems FSS complete", position=row.get('position'), status=status, cell_size=float(grid.get('cell_size_ly') or plan.get('cell_size_ly') or 100))
        # 5.7.7: where the crew's orders point, waiting or under way.
        targets = getattr(self.app, '_orders_map_targets', None)
        for row in (targets() if callable(targets) else ()) or ():
            add('Orders', 'Order', row.get('system'), f"{row.get('officer_name') or 'Crew'}'s order: {row.get('title') or ''}",
                'Waiting for your answer' if row.get('status') == 'offered' else 'Under way', position=row.get('coords'),
                officer=row.get('officer'), order_id=row.get('id'))
        # 5.8.7: what plugins marked (notes on places with coordinates), in their names.
        from voidcompass.plugins import places
        for row in places.markers():
            add('Plugins', row['by'], row['system'], row['label'], f"{row['text']} · {row['by']}", position=row['coords'],
                plugin=row['plugin'])
        return markers

    def _build_snapshot(self):
        tracker = getattr(self.app, 'deep_survey', None)
        survey = tracker.snapshot() if tracker else {}
        raw_route = [row for row in survey.get('route_points') or () if isinstance(row, dict) and _position(row.get('pos')) is not None]
        route, journey = self._journey(raw_route)
        positions = {str(row.get('system') or '').casefold(): tuple(row['pos']) for row in route if row.get('system')}
        current_system = _bounded_text(getattr(self.app, 'current_sys', ''), 120)
        current_position = current_position_of(current_system, getattr(self.app, 'current_coords', None))
        if current_position is not None and current_system:
            positions[current_system.casefold()] = current_position
        manager = getattr(self.app, 'expedition_manager', None)
        bookmarks = list(manager.bookmarks() if manager else [])
        for row in bookmarks:
            position = _position(row.get('position'))
            if position is not None and row.get('system'):
                positions[str(row['system']).casefold()] = position
        self._annotations = self._normalise_annotations(self.config.get('explore_map_annotations'))
        planned_context = route_context(self.app)
        planned = []
        for row in planned_context.get('planned') or ():
            position = _position(row.get('pos'))
            if position is None:
                continue
            planned.append({'system': _bounded_text(row.get('system'), 120), 'pos': list(position), 'source': _bounded_text(row.get('source'), 30), 'visited': bool(row.get('visited'))})
            if row.get('system'):
                positions[str(row['system']).casefold()] = position
        markers = self._build_markers(survey, bookmarks, positions)
        active = manager.active() if manager else None
        active_stats = (active or {}).get('stats') or {}
        # 5.6.1: the expedition's legs, drawn as its own line on the atlas.
        legs = []
        for leg in (active or {}).get('legs') or ():
            position = _position(leg.get('coords')) or positions.get(str(leg.get('system') or '').casefold())
            if position is not None:
                legs.append({'system': _bounded_text(leg.get('system'), 120), 'pos': list(position),
                             'kind': _bounded_text(leg.get('kind'), 20), 'reached': bool(leg.get('reached'))})
        start_pos = _position(active_stats.get('start_pos')) or positions.get(str((active or {}).get('start_system') or '').casefold())
        active_systems = [str(value) for value in active_stats.get('systems') or []]
        region = find_region(*current_position) if current_position else None
        total_ly = journey.get('distance_ly', 0.0)
        unique_systems = journey.get('systems', 0)
        profile = _bounded_text(self.config.get('active_commander_profile'), 160)
        commander = _bounded_text(self.config.get('active_commander_name') or getattr(self.app, 'cmdr_name', ''), 120)
        ship = getattr(self.app, 'cmdr_ship', None)
        ship = ship if isinstance(ship, dict) else {}
        return {'schema': 1, 'generated_at': datetime.now().astimezone().isoformat(timespec='seconds'), 'profile': {'id': profile, 'commander': commander}, 'theme': _theme_payload(), 'reduced_motion': bool(self.config.get('reduced_motion_enabled', False)), 'view_state': self._view_state, 'current': {'system': current_system, 'position': list(current_position) if current_position else None, 'region': {'id': int(region[0]), 'name': str(region[1])} if region else None, 'ship': _bounded_text(ship.get('ship_name') or ship.get('ship_localised') or ship.get('ship'), 100)}, 'summary': {'systems': unique_systems, 'distance_ly': round(total_ly, 1), 'markers': len(markers), 'annotations': len(self._annotations), 'regions': 42, 'journey': journey}, 'session': {'started_epoch': float(getattr(self.app, 'session_start_ts', 0.0) or 0.0)}, 'expedition': {'id': (active or {}).get('id'), 'name': (active or {}).get('name'), 'started': (active or {}).get('started'), 'start_system': (active or {}).get('start_system'), 'systems': active_systems, 'legs': legs, 'start_pos': list(start_pos) if start_pos else None} if active else None, 'route': route, 'planned': planned, 'route_context': {key: planned_context.get(key) for key in ('on_route', 'off_route', 'nearest_system', 'nearest_distance_ly', 'next_system', 'remaining')}, 'markers': markers, 'annotations': self._annotations, 'focus_request': self._focus_request, 'recorder_request': getattr(self.app, '_recorder_request', None),
                # 5.8.8: for the Paper style, the ship you fly (its portrait stands where you are) and your home.
                'ship': ship_on_map(self.app), 'home': self._home()}

    def _home(self):
        home = home_anchor.home(self.config)
        try:
            pos = [round(float(value), 3) for value in home.get('pos')][:3]
        except (TypeError, ValueError):
            pos = [0.0, 0.0, 0.0]
        return {'name': _bounded_text(home.get('name'), 120), 'pos': pos, 'custom': bool(home.get('custom'))}

    def _journey(self, survey_route):
        """The whole journey from the travel history, as the atlas draws it.

        Deep Survey keeps only the latest 5,000 jumps; the travel history
        keeps every one from every journal. Deep Survey's rows lend the FSS
        state and fill in any star class, and cover jumps the history has not
        read yet (it imports in the background at start-up). The totals and
        region visits are counted over the whole journey, before a very long
        one is thinned for drawing. Rebuilt only when either source changes.
        """
        history = getattr(self.app, 'travel_history', None)
        fss_count = sum(1 for row in survey_route if row.get('fss_complete'))
        key = (getattr(history, 'revision', None), len(survey_route),
               str((survey_route[-1] if survey_route else {}).get('timestamp') or ''), fss_count)
        if key == self._journey_cache[0]:
            return self._journey_cache[1], self._journey_cache[2]
        rows = history.route_rows() if history is not None else []
        if rows:
            facts = {str(row.get('system') or '').casefold(): row for row in survey_route}
            latest = rows[-1]['timestamp']
            source = []
            for row in rows:
                fact = facts.get(row['system'].casefold()) or {}
                source.append({**row, 'star_class': row.get('star_class') or fact.get('star_class') or '',
                               'fss_complete': bool(fact.get('fss_complete'))})
            source += [row for row in survey_route if str(row.get('timestamp') or '') > latest]
        else:
            source = list(survey_route)
        systems = set()
        regions = {}
        distance = 0.0
        for row in source:
            name = str(row.get('system') or '')
            position = _position(row.get('pos'))
            distance += float(row.get('jump_dist') or 0.0)
            if not name or position is None:
                continue
            key_name = name.casefold()
            first_here = key_name not in systems
            systems.add(key_name)
            if key_name not in self._region_by_system:
                found = find_region(*position)
                self._region_by_system[key_name] = int(found[0]) if found else 0
            region_id = self._region_by_system[key_name]
            if not region_id:
                continue
            stamp = _bounded_text(row.get('timestamp'), 80)
            entry = regions.setdefault(str(region_id), {'systems': 0, 'first': stamp, 'last': stamp})
            entry['systems'] += int(first_here)
            if stamp and (not entry['first'] or stamp < entry['first']):
                entry['first'] = stamp
            if stamp > entry['last']:
                entry['last'] = stamp
        route = [light for row in _journey_rows(source) if (light := self._light_route_row(row)) is not None]
        journey = {'jumps': len(source), 'systems': len(systems), 'distance_ly': round(distance, 1),
                   'first': _bounded_text((source[0] if source else {}).get('timestamp'), 80),
                   'regions': regions, 'drawn': len(route)}
        self._journey_cache = (key, route, journey)
        return route, journey

    def refresh(self, system_rows=None, value_rows=None):
        if self._disposed:
            return
        soon = getattr(self.app, '_survey_items_soon', None)
        if system_rows is None and callable(soon):
            # The scan cache, parsed off the UI thread (5.7.8); None until it's ready.
            items = soon()
            if items is not None:
                counts = defaultdict(int)
                for item in items:
                    counts[item.get('_system')] += int(item.get('bio_count') or 0)
                system_rows = [{'system': system, 'bio_signals': count} for system, count in counts.items()]
        elif system_rows is None and hasattr(self.app, 'db_lock'):
            if self.app.db_lock.acquire(blocking=False):
                try:
                    counts = defaultdict(int)
                    for system, payload in self.app.conn.execute('SELECT system_name, data_json FROM scan_hud_items'):
                        item = json.loads(payload)
                        counts[system] += int(item.get('bio_count') or 0)
                    system_rows = [{'system': system, 'bio_signals': count} for system, count in counts.items()]
                finally:
                    self.app.db_lock.release()
        if value_rows is None and hasattr(self.app, '_html_ledger_workspace'):
            value_rows = self.app._html_ledger_workspace().get('rows', [])
        if system_rows is not None:
            self._system_rows = list(system_rows or [])
        if value_rows is not None:
            self._value_rows = list(value_rows or [])
        try:
            snapshot = self._build_snapshot()
        except Exception as exc:
            logging.exception('Galactic Atlas snapshot failed')
            return
        self._latest_snapshot = snapshot
        self.server.publish(snapshot)
        current = snapshot.get('current') or {}
        region = current.get('region') or {}
        current_text = current.get('system') or 'POSITION UNKNOWN'
        if region.get('name'):
            current_text += f" // REGION {int(region.get('id') or 0):02d} {region['name'].upper()}"
        pass
        summary = snapshot.get('summary') or {}
        pass

    def focus_system(self, system):
        wanted = str(system or '').strip().casefold()
        if not wanted:
            return False
        snapshot = self._latest_snapshot or {}
        row = next((row for row in snapshot.get('route') or () if str(row.get('system') or '').casefold() == wanted), None)
        if row is None:
            row = next((marker for marker in snapshot.get('markers') or () if str(marker.get('system') or '').casefold() == wanted), None)
        position = _position((row or {}).get('pos') or (row or {}).get('position'))
        if position is None:
            return False
        self._focus_sequence += 1
        self._focus_request = {'id': self._focus_sequence, 'system': _bounded_text(system, 120), 'position': list(position)}
        self.refresh()
        return True

    def _focus_current(self):
        current = self._latest_snapshot.get('current') or {} if self._latest_snapshot else {}
        position = _position(current.get('position'))
        if position is None:
            return
        self._focus_sequence += 1
        self._focus_request = {'id': self._focus_sequence, 'system': current.get('system') or 'Current position', 'position': list(position)}
        self.refresh()

    def prepare_embedded(self, parent_origin):
        """Authorise and expose the atlas inside the HTML command deck."""
        if self._disposed or not self.server.allow_frame_ancestor(parent_origin):
            return ''
        self._embedded_parent_origin = str(parent_origin or '')
        pass
        self.refresh()
        return self.server.url

    @property
    def embedded_url(self):
        if self._disposed or not self._embedded_parent_origin:
            return ''
        return self.server.url

    def on_shown(self):
        if self._disposed:
            return
        self.refresh()

    def has_live_browser(self, grace_seconds=20.0):
        """Return whether an opened browser atlas still consumes snapshots.

        The HTML atlas is independent of the native GALACTIC workspace after
        launch.  Keep publishing while its event stream is connected, with a
        short grace period for Chromium reconnects and background-tab stalls.
        """
        if self._disposed or not hasattr(self, 'server'):
            return False
        if self._embedded_parent_origin:
            return True
        clients, seen = self._server_status_hint
        if clients > 0:
            return True
        return bool(seen and time.monotonic() - float(seen) <= max(0.0, float(grace_seconds)))

    def _recorder_data(self, query):
        provider = getattr(self.app, '_recorder_data', None)
        return provider(query) if callable(provider) else None

    def _queue_browser_command(self, payload):
        if self._disposed or not isinstance(payload, dict):
            return False
        self._browser_commands.put(dict(payload))
        return True

    def _drain_browser_commands(self):
        """Apply browser work only from Tk's owning UI thread."""
        for _index in range(64):
            try:
                payload = self._browser_commands.get_nowait()
            except queue.Empty:
                break
            self._handle_browser_command(payload)

    def _handle_browser_command(self, payload):
        if self._disposed:
            return
        action = str(payload.get('action') or '')
        if action in {'ready', 'heartbeat'}:
            pass
            return
        if action == 'save_view':
            # On top of what's kept: a style saves only what it knows of (5.8.8).
            state = payload.get('state') if isinstance(payload.get('state'), dict) else {}
            self._view_state = self._normalise_view_state({**self._view_state, **state})
            self._persist_view_state()
            return
        if action == 'set_style':
            style = str(payload.get('style') or '')
            if style not in MAP_STYLES:
                return
            changed = style != self._view_state.get('style')
            self._view_state = self._normalise_view_state({**self._view_state, 'style': style})
            self._persist_view_state()
            if changed:
                minimap = getattr(self.app, '_update_galaxy_minimap_safely', None)
                if callable(minimap):
                    minimap()
                feed = getattr(self.app, 'add_event_feed_entry', None)
                if callable(feed):
                    feed('MAP', f"Galactic Atlas: the {style.title()} style", severity='INFO')
            self.refresh()
            return
        if action == 'set_paper':
            self._view_state = self._normalise_view_state({**self._view_state, 'paper': payload.get('paper')})
            self._persist_view_state()
            self.refresh()
            return
        if action == 'annotation_upsert':
            raw = payload.get('annotation')
            if not isinstance(raw, dict):
                return
            position = _position(raw.get('position'))
            if position is None:
                return
            category = _bounded_text(raw.get('category') or 'Note', 40)
            if category not in ANNOTATION_TYPES:
                category = 'Note'
            annotation_id = _bounded_text(raw.get('id'), 100) or f'map-{time.time_ns():x}'
            row = {'id': annotation_id, 'category': category, 'title': _bounded_text(raw.get('title') or category, 120), 'note': _bounded_text(raw.get('note'), 2000), 'system': _bounded_text(raw.get('system'), 120), 'position': list(position), 'created': _bounded_text(raw.get('created'), 80) or datetime.now().astimezone().isoformat()}
            self._annotations = [item for item in self._annotations if item.get('id') != annotation_id] + [row]
            self.config['explore_map_annotations'] = [dict(item) for item in self._annotations]
            self._persist_annotations()
            feed = getattr(self.app, 'add_event_feed_entry', None)
            if callable(feed):
                feed('MAP', f"Annotation saved: {row['title']}", severity='INFO')
            self.refresh()
            return
        if action == 'annotation_delete':
            annotation_id = _bounded_text(payload.get('id'), 100)
            existing = next((row for row in self._annotations if row.get('id') == annotation_id), None)
            if existing is None:
                return
            self._annotations = [row for row in self._annotations if row.get('id') != annotation_id]
            self.config['explore_map_annotations'] = [dict(item) for item in self._annotations]
            self._persist_annotations()
            feed = getattr(self.app, 'add_event_feed_entry', None)
            if callable(feed):
                feed('MAP', f"Annotation deleted: {existing.get('title') or 'Map mark'}", severity='INFO')
            self.refresh()
            return
        if action == 'recorder_music':
            # The Flight Recorder plays the session's music again (5.5.10).
            music = getattr(self.app, '_recorder_music', None)
            if callable(music):
                music(payload)
            return
        if action == 'open_record':
            record = payload.get('record')
            if isinstance(record, dict) and callable(self.open_record_callback):
                self.open_record_callback({key: record.get(key) for key in ('kind', 'system', 'subject', 'detail', 'bookmark_id', 'annotation_id', 'category', 'position')})

    def _server_status_changed(self, clients, seen):
        self._server_status_hint = (int(clients or 0), float(seen or 0.0))

    def _schedule_status_tick(self):
        if self._disposed:
            return
        self._drain_browser_commands()
        pass
        try:
            self._status_job = self.parent.call_later(250, self._schedule_status_tick)
        except RuntimeError:
            self._status_job = None

    def dispose(self):
        self._disposed = True
        if self._status_job is not None:
            try:
                self.parent.cancel(self._status_job)
            except RuntimeError:
                pass
        self._status_job = None
        if hasattr(self, 'server'):
            self.server.stop_async()
