"""
Upcoming-race discovery from NYRR's public Haku registration pages.

Why this exists (11-29): every other pre-race source stopped working.
  - events/search (rmsprodapi) only lists a race once results are posted,
    i.e. 2-10 days AFTER race day — useless for a calendar.
  - The Haku "Upcoming Events" widget (widget.hakuapp.com/v2/event_lists)
    returns HTTP 500 for every parameter set since nyrr.org stopped embedding
    it (the Astro rebuild, ~Aug 2026). That is why slug-coded rows stopped
    arriving after August.
  - www.nyrr.org (the new calendar) sits behind Queue-it, and the CMS API
    behind it requires auth. Neither is a legitimate unattended source.

What still works server-to-server: each race's public registration page,
https://events.nyrr.org/<slug>, which embeds a schema.org `Event` JSON-LD
block (name, startDate, location). robots.txt allows crawling. NYRR reuses the
same slug every year (`nyrr-midnight-run` now shows 2027-01-01), so slugs
derived from last year's race names find this year's edition.

Haku answers an unknown slug with its error page and HTTP 200, so "found" means
"page contains an Event JSON-LD block", never "status == 200".

Pure helpers (candidate_slugs, parse_event_jsonld, ny_local_date, ...) take no
DB or network so they are unit-tested directly; discover_haku_upcoming() is the
I/O shell.
"""

from __future__ import annotations

import html as _html
import json
import logging
import re
import time
from datetime import date, datetime, timedelta
from typing import Callable, Dict, Iterable, List, Optional

try:
    from zoneinfo import ZoneInfo
    _NY = ZoneInfo("America/New_York")
except Exception:  # pragma: no cover — tzdata missing; fall back to fixed EST
    from datetime import timezone
    _NY = timezone(timedelta(hours=-5))

logger = logging.getLogger(__name__)

HAKU_BASE = "https://events.nyrr.org/"
HAKU_HEADERS = {
    "accept": "text/html",
    "user-agent": ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                   "AppleWebKit/537.36 (KHTML, like Gecko) "
                   "Chrome/149.0.0.0 Safari/537.36"),
}
REQUEST_GAP_SECONDS = 0.5     # polite: ~2 req/s, one weekly sweep of ~200 pages
HISTORY_DAYS = 400            # last year's edition of every race + slack
DEFAULT_HORIZON_DAYS = 365

# Slugs that can't be derived from our own history (new races, or editions
# whose distance changed — Gridiron 5K → 4M in 2027). Verified live 11-29.
# Admins can add more without a deploy via NYRR_HAKU_EXTRA_SLUGS (comma list)
# or the `slugs` body of POST /api/discover-upcoming. The slug is the last
# path segment of the race's nyrr.org / events.nyrr.org URL.
SEED_SLUGS = ("nyrr-manhattan-10k", "nyrr-gridiron-4m")
_RECONCILED_NOTE = re.compile(r"slug\u2192canonical ([a-z0-9-]+)")

# Names we never want on the member race calendar.
_EXCLUDE_NAME = re.compile(
    r"volunteer|rising nyrr|kids|stage \d|youth|striders|virtual|open run|"
    r"group training|training session",
    re.I,
)
_YEAR_PREFIX = re.compile(r"^\s*(19|20)\d{2}\s+")
_TAIL = re.compile(r"\s+(presented by|to benefit|benefiting|powered by)\b.*$", re.I)
_DISTANCE = re.compile(
    r"\b(\d+(\.\d+)?\s?(k|m|mi|mile|miles)|half(-|\s)?marathon|half|marathon)\b", re.I)


# ---------------------------------------------------------------------------
# Pure helpers
# ---------------------------------------------------------------------------

def slugs_from_notes(notes: Iterable[str]) -> List[str]:
    """Recover the Haku slug of a row reconcile already rewrote to its
    canonical code — reconcile appends '[reconciled: slug→canonical <slug>]'.
    Without this, a race found once would be forgotten after results post."""
    out: List[str] = []
    for n in notes:
        out.extend(_RECONCILED_NOTE.findall(n or ""))
    return out


def slugify(text: str) -> str:
    """'NYRR Ted Corbitt 15K' → 'nyrr-ted-corbitt-15k' (Haku's slug style:
    apostrophes become hyphens, e.g. "Grete's" → 'grete-s')."""
    s = _html.unescape(text or "").lower()
    s = re.sub(r"[^a-z0-9]+", "-", s)
    return s.strip("-")


def is_haku_slug(code: str) -> bool:
    """Haku slugs are lowercase-with-hyphens. Some legacy CANONICAL codes also
    contain hyphens ('MINI-2018', '25RWH-3'), so '-' alone is not enough."""
    return bool(code) and "-" in code and code == code.lower() \
        and bool(re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)+", code))


def is_excluded_name(name: str) -> bool:
    return bool(_EXCLUDE_NAME.search(name or ""))


def candidate_slugs(names: Iterable[str]) -> List[str]:
    """Derive likely Haku slugs from past event names, most-specific first.

    For '2026 NYRR Gridiron 5K presented by The FLAG Art Foundation' yields
    the full slug, the slug without the sponsor tail, and the distance-free
    base — NYRR changes distances/sponsors between editions (Gridiron went
    5K → 4M), and the bare base ('nyrr-gridiron') is a cheap extra probe.
    Each variant is tried with and without the 'nyrr-' prefix.
    """
    out: List[str] = []
    seen = set()

    def add(s: str) -> None:
        s = s.strip("-")
        if s and s not in seen and len(s) >= 6:
            seen.add(s)
            out.append(s)

    for raw in names:
        if not raw or is_excluded_name(raw):
            continue
        name = _YEAR_PREFIX.sub("", _html.unescape(raw)).strip()
        no_tail = _TAIL.sub("", name).strip()
        no_dist = re.sub(r"\s{2,}", " ", _DISTANCE.sub("", no_tail)).strip()
        for variant in (name, no_tail, no_dist):
            base = slugify(variant)
            if not base:
                continue
            add(base)
            if base.startswith("nyrr-"):
                add(base[len("nyrr-"):])
            else:
                add("nyrr-" + base)
    return out


def parse_event_jsonld(page_html: str) -> Optional[Dict[str, str]]:
    """Return {name, start, location} from the page's schema.org Event block,
    or None if the page has none (Haku's 200-status error page)."""
    for m in re.finditer(
            r'<script[^>]+application/ld\+json[^>]*>(.*?)</script>',
            page_html or "", re.S | re.I):
        try:
            data = json.loads(m.group(1))
        except (ValueError, TypeError):
            continue
        for item in (data if isinstance(data, list) else [data]):
            if isinstance(item, dict) and item.get("@type") == "Event" \
                    and item.get("startDate") and item.get("name"):
                loc = item.get("location") or {}
                return {
                    "name": _html.unescape(str(item["name"])).strip(),
                    "start": str(item["startDate"]),
                    "location": (loc.get("name") if isinstance(loc, dict) else None),
                }
    return None


def ny_local_date(iso_start: str) -> Optional[date]:
    """Race-day date in New York. Haku publishes UTC: the Midnight Run is
    '2027-01-01T04:59:00Z', which is Dec 31 locally — the date NYRR's results
    system (and our historical rows) use."""
    try:
        dt = datetime.fromisoformat(iso_start.replace("Z", "+00:00"))
    except (ValueError, AttributeError):
        return None
    if dt.tzinfo is None:
        return dt.date()
    return dt.astimezone(_NY).date()


def _name_key(name: str) -> set:
    name = _YEAR_PREFIX.sub("", (name or "").lower())
    stop = {"nyrr", "the", "at", "and", "of", "presented", "by", "to", "benefit",
            "half", "marathon", "mile", "miles"}
    words = set(re.findall(r"[a-z0-9]+", name)) - stop
    # Distance tokens ('5k', '4m', '10') are shared by unrelated races.
    named = {w for w in words if not re.fullmatch(r"\d+[a-z]{0,2}", w)}
    return named or words


def same_race(name_a: str, name_b: str) -> bool:
    """Loose name match used ONLY together with an equal race date, so the bar
    can be low: half the smaller name's distinctive words must overlap."""
    a, b = _name_key(name_a), _name_key(name_b)
    if not a or not b:
        return False
    return len(a & b) / min(len(a), len(b)) >= 0.5


# ---------------------------------------------------------------------------
# I/O
# ---------------------------------------------------------------------------

def fetch_haku_event(slug: str, session=None) -> Optional[Dict[str, str]]:
    import requests
    getter = session or requests
    try:
        r = getter.get(HAKU_BASE + slug, headers=HAKU_HEADERS, timeout=20,
                       allow_redirects=True)
    except Exception as e:
        logger.warning("[haku] %s fetch failed: %s", slug, e)
        return None
    if r.status_code != 200:
        return None
    return parse_event_jsonld(r.text)


def discover_haku_upcoming(
    *,
    horizon_days: int = DEFAULT_HORIZON_DAYS,
    dry_run: bool = False,
    extra_slugs: Iterable[str] = (),
    fetch: Optional[Callable[[str], Optional[Dict[str, str]]]] = None,
    sleep: Callable[[float], None] = time.sleep,
) -> Dict[str, object]:
    """Probe candidate Haku slugs and upsert future races into nyrr_events.

    Rows are keyed by slug (event_code = slug, same as the old widget path),
    so sync_worker_reconcile / discover_current_events can adopt them under
    the canonical results code once NYRR posts results.
    """
    from db import execute, query

    today = date.today()
    horizon = today + timedelta(days=horizon_days)

    import os
    hist = query(
        "SELECT event_code, event_name, notes FROM nyrr_events "
        "WHERE event_date >= %s AND is_virtual = 0",
        [today - timedelta(days=HISTORY_DAYS)],
    )
    known_slugs = [r["event_code"] for r in hist if is_haku_slug(r["event_code"])]
    env_slugs = [x.strip() for x in os.environ.get("NYRR_HAKU_EXTRA_SLUGS", "").split(",")]
    slugs = [s for s in dict.fromkeys(
        [slugify(x) for x in list(extra_slugs) + env_slugs] + list(SEED_SLUGS)
        + known_slugs + slugs_from_notes(r["notes"] for r in hist)
        + candidate_slugs(r["event_name"] for r in hist)) if s]

    if fetch is None:
        import requests
        session = requests.Session()
        fetch = lambda s: fetch_haku_event(s, session)  # noqa: E731

    summary = {"ok": True, "probed": 0, "found": 0, "inserted": 0,
               "updated": 0, "skipped_existing": 0, "filtered": 0,
               "dry_run": dry_run, "races": []}
    seen_dates_names: List[tuple] = []

    for slug in slugs:
        ev = fetch(slug)
        summary["probed"] += 1
        sleep(REQUEST_GAP_SECONDS)
        if not ev:
            continue
        race_day = ny_local_date(ev["start"])
        if race_day is None or not (today <= race_day <= horizon) \
                or is_excluded_name(ev["name"]):
            summary["filtered"] += 1
            continue
        # Two candidate slugs can resolve to the same race (e.g. a redirect).
        if any(d == race_day and same_race(n, ev["name"]) for d, n in seen_dates_names):
            continue
        seen_dates_names.append((race_day, ev["name"]))
        summary["found"] += 1
        summary["races"].append({"slug": slug, "date": race_day.isoformat(),
                                 "name": ev["name"]})

        existing = query("SELECT id, event_date FROM nyrr_events WHERE event_code = %s", [slug])
        if existing:
            # Slug reused from last year → refresh to this year's edition.
            if str(existing[0]["event_date"]) != race_day.isoformat() and not dry_run:
                execute("""
                    UPDATE nyrr_events
                       SET event_name = %s, event_date = %s, event_year = %s,
                           location = COALESCE(%s, location), is_upcoming = 1,
                           processing_status = 'Pending'
                     WHERE id = %s
                """, (ev["name"], race_day, race_day.year, ev["location"],
                      existing[0]["id"]))
                summary["updated"] += 1
            else:
                summary["skipped_existing"] += 1
            continue

        # Already known under its canonical code (e.g. results posted early)?
        same_day = query(
            "SELECT event_name FROM nyrr_events WHERE event_date = %s", [race_day])
        if any(same_race(r["event_name"], ev["name"]) for r in same_day):
            summary["skipped_existing"] += 1
            continue

        if not dry_run:
            execute("""
                INSERT INTO nyrr_events
                    (event_code, event_name, event_url, location, event_date,
                     event_year, is_upcoming, is_virtual, processing_status)
                VALUES (%s, %s, %s, %s, %s, %s, 1, 0, 'Pending')
            """, (slug, ev["name"], HAKU_BASE + slug, ev["location"],
                  race_day, race_day.year))
        summary["inserted"] += 1

    logger.info("[haku] probed=%s found=%s inserted=%s updated=%s",
                summary["probed"], summary["found"], summary["inserted"],
                summary["updated"])
    return summary
