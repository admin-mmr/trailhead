"""
NYRR Event Discovery — Routes for discovering events from public APIs.
Extracted from api_events.py to keep routes modular.
"""

from datetime import datetime, date
from flask import Blueprint, request, jsonify
from auth import login_required, require_role
from db import execute, query

events_discovery_bp = Blueprint('events_discovery', __name__)



@events_discovery_bp.route('/api/discover/reconcile-slugs', methods=['POST'])
@login_required
@require_role('admin')
def api_reconcile_slugs():
    """Bug L: scan past-date rows whose event_code is still slug-form and
    resolve them to canonical NYRR eventCodes via events/search.

    Query params:
      include_upcoming=1  also try slug-coded upcoming rows (default off)
      dry_run=1           report planned changes without writing (default off)
    """
    try:
        from sync_worker_reconcile import reconcile_slug_event_codes
        include_upcoming = request.args.get('include_upcoming', '0') in ('1', 'true', 'yes')
        dry_run          = request.args.get('dry_run', '0') in ('1', 'true', 'yes')
        summary = reconcile_slug_event_codes(
            include_upcoming=include_upcoming,
            dry_run=dry_run,
        )
        return jsonify({'ok': True, **summary})
    except Exception as e:
        import traceback
        print(f'[reconcile-slugs] Error: {e}\n{traceback.format_exc()}', flush=True)
        return jsonify({'ok': False, 'error': str(e)}), 500


def _adopt_slug_row(ev, event_date):
    """If a slug-coded row exists for the same race day + name, rewrite it to
    the canonical code. Returns True when a row was adopted."""
    from nyrr_haku_upcoming import is_haku_slug, same_race
    from sync_worker_reconcile import canonical_results_url
    rows = query(
        "SELECT id, event_code, event_name FROM nyrr_events "
        "WHERE LOCATE('-', event_code) > 0 AND event_date = %s",
        [event_date],
    )
    for row in rows:
        if is_haku_slug(row['event_code']) and same_race(row['event_name'], ev.event_name):
            execute("""
                UPDATE nyrr_events
                   SET event_code = %s, event_url = %s, event_name = %s,
                       is_virtual = %s,
                       notes = CONCAT(IFNULL(notes,''), %s)
                 WHERE id = %s
            """, (ev.event_code, canonical_results_url(ev.event_code),
                  ev.event_name, int(ev.is_virtual),
                  f" [reconciled: slug\u2192canonical {row['event_code']}]",
                  row['id']))
            return True
    return False


def discover_current_events():
    """Scan events/search (rmsprodapi.nyrr.org — no key, no bot-gate) for the
    current + prior year and insert any not yet in nyrr_events.

    This is the only discovery source that actually works unattended (server
    to server): the Haku widget and nyrr.org itself sit behind Queue-it bot
    protection that blocks non-browser requests outright, key or no key.
    Trade-off: events/search only lists a race once NYRR posts it toward the
    results system, so lead time is shorter than a true 12-month lookahead.

    Callable from both the HTTP route and the scheduler. Returns a summary dict.
    """
    from nyrr_api import NyrrApiClient
    client = NyrrApiClient()

    # search_events() returns List[NyrrEvent] (dataclasses) — use attribute access,
    # not .get(). Also supports `year`, not `limit`/`status` (Bug E fix).
    current_year = date.today().year
    years_to_scan = [current_year, current_year - 1]

    inserted = adopted = 0
    for year in years_to_scan:
        try:
            events = client.search_events(year=year)
        except Exception as fetch_err:
            print(f"[discover] Failed to fetch events for {year}: {fetch_err}", flush=True)
            continue

        for ev in events:
            event_code = ev.event_code
            event_name = ev.event_name
            # NyrrEvent stores ISO datetime in start_date_time (e.g. "2026-05-17T07:00:00")
            event_date = ev.start_date_time.split('T')[0] if ev.start_date_time else None
            is_virtual = ev.is_virtual

            if not event_code:
                continue

            # Check if already in DB
            existing = query(
                "SELECT id FROM nyrr_events WHERE event_code = %s",
                [event_code]
            )

            if existing:
                continue  # Skip existing

            # Announced earlier under its Haku slug? Adopt that row instead of
            # inserting a duplicate — keeps its id, so RSVPs survive.
            if event_date and _adopt_slug_row(ev, event_date):
                adopted += 1
                continue

            # Parse event_date to check if upcoming
            upcoming = False
            event_date_obj = None
            try:
                if event_date:
                    event_date_obj = datetime.strptime(event_date, "%Y-%m-%d").date()
                    upcoming = (event_date_obj > date.today()) if event_date_obj else False
            except ValueError:
                pass

            # Extract year
            event_year = event_date_obj.year if event_date_obj else year

            # Insert
            try:
                execute("""
                    INSERT INTO nyrr_events
                    (event_code, event_name, event_date, event_year, is_upcoming, is_virtual, processing_status)
                    VALUES (%s, %s, %s, %s, %s, %s, 'Pending')
                """,
                    (event_code, event_name, event_date, event_year, int(upcoming), int(is_virtual))
                )
                inserted += 1
            except Exception as insert_err:
                print(f"[discover] DB insert error for {event_code}: {insert_err}", flush=True)
                pass

    return {'ok': True, 'discovered': inserted, 'events': inserted, 'adopted': adopted}


@events_discovery_bp.route('/api/discover', methods=['POST'])
@login_required
@require_role('admin')
def api_discover_events():
    """
    Discover upcoming events from NYRR's events/search API and insert into
    nyrr_events. This finds events from the public schedule that aren't yet
    in our DB.
    """
    try:
        return jsonify(discover_current_events())

    except Exception as e:
        import traceback
        print(f'[discover] Error: {e}\n{traceback.format_exc()}', flush=True)
        return jsonify({'ok': False, 'error': str(e)}), 500


@events_discovery_bp.route('/api/discover-upcoming', methods=['POST'])
@login_required
@require_role('admin')
def api_discover_upcoming():
    """Find announced races via NYRR's public Haku event pages
    (see nyrr_haku_upcoming — the old widget endpoint is dead)."""
    try:
        from nyrr_haku_upcoming import discover_haku_upcoming
        body = request.get_json(silent=True) or {}
        slugs = body.get('slugs') or []
        if not isinstance(slugs, list):
            return jsonify({'ok': False, 'error': 'slugs must be a list'}), 400
        result = discover_haku_upcoming(
            dry_run=bool(body.get('dry_run', False)),
            extra_slugs=[str(x) for x in slugs][:50],
        )
        return jsonify(result), (200 if result.get('ok') else 400)
    except Exception as e:
        import traceback
        print(f'[discover-upcoming] Error: {e}\n{traceback.format_exc()}', flush=True)
        return jsonify({'ok': False, 'error': str(e)}), 500
