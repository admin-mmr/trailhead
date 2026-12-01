"""Haku upcoming-race discovery (nyrr_haku_upcoming) + slug-duplicate merge."""

from datetime import date, timedelta
from unittest.mock import patch

import nyrr_haku_upcoming as hu

PAGE = """<html><script type="application/ld+json">
  { "@context": "http://schema.org", "@type": "Event",
    "name": "NYRR Midnight Run",
    "location": {"@type": "Place", "name": "Central Park"},
    "startDate": "2027-01-01T04:59:00Z" }
</script></html>"""


# --- pure helpers ----------------------------------------------------------

def test_slugify_matches_haku_style():
    assert hu.slugify("NYRR Ted Corbitt 15K") == "nyrr-ted-corbitt-15k"
    assert hu.slugify("NYRR Grete&#39;s Great Gallop 10K") == "nyrr-grete-s-great-gallop-10k"


def test_candidates_strip_year_tail_and_distance():
    c = hu.candidate_slugs(["2026 NYRR Gridiron 5K  presented by The FLAG Art Foundation"])
    assert c[0] == "nyrr-gridiron-5k-presented-by-the-flag-art-foundation"
    assert "nyrr-gridiron-5k" in c and "nyrr-gridiron" in c
    assert "gridiron-5k" in c  # un-prefixed variant


def test_candidates_add_nyrr_prefix_for_sponsor_named_races():
    c = hu.candidate_slugs(["2026 United Airlines NYC Half"])
    assert "united-airlines-nyc-half" in c


def test_candidates_skip_volunteer_youth_virtual():
    assert hu.candidate_slugs([
        "2026 Virtual NYRR Run for Thanks 5K",
        "Rising NYRR at the NYRR Frosty 5K - Stage 3",
        "NYRR Midnight Run - Volunteers",
    ]) == []


def test_parse_jsonld_returns_event():
    ev = hu.parse_event_jsonld(PAGE)
    assert ev == {"name": "NYRR Midnight Run", "start": "2027-01-01T04:59:00Z",
                  "location": "Central Park"}


def test_parse_jsonld_none_for_haku_error_page():
    # Haku serves an unknown slug as a 200 "We encountered a problem..." page.
    assert hu.parse_event_jsonld("<title>We encountered a problem...</title>") is None
    assert hu.parse_event_jsonld('<script type="application/ld+json">{bad</script>') is None


def test_ny_local_date_handles_midnight_run():
    # 04:59Z on Jan 1 is 23:59 on Dec 31 in New York (EST).
    assert hu.ny_local_date("2027-01-01T04:59:00Z") == date(2026, 12, 31)
    assert hu.ny_local_date("2026-12-05T13:00:00Z") == date(2026, 12, 5)
    assert hu.ny_local_date("garbage") is None


def test_same_race_ignores_year_and_nyrr():
    assert hu.same_race("2026 NYRR Midnight Run", "NYRR Midnight Run")
    assert hu.same_race("NYRR Grete's Great Gallop 10K", "2026 NYRR Grete's Great Gallop 10K")
    assert not hu.same_race("NYRR Frosty 5K", "NYRR Al Gordon 5K")


def test_slugs_from_notes_recovers_reconciled_slug():
    notes = [" Promoted. [reconciled: slug→canonical nyrr-midnight-run]", None]
    assert hu.slugs_from_notes(notes) == ["nyrr-midnight-run"]


# --- discovery flow (DB + network faked) -----------------------------------

def _run(pages, existing_codes=None, same_day=None, dry_run=False):
    """Run discovery with a fake fetcher; return (summary, executed SQL)."""
    executed = []
    existing_codes = existing_codes or {}

    def fake_query(sql, params=None):
        if sql.lstrip().startswith("SELECT event_code, event_name, notes"):
            return [{"event_code": "25MID", "event_name": "2025 NYRR Midnight Run",
                     "notes": None}]
        if "WHERE event_code = %s" in sql:
            return existing_codes.get(params[0], [])
        if "WHERE event_date = %s" in sql:
            return same_day or []
        return []

    with patch("db.query", side_effect=fake_query), \
         patch("db.execute", side_effect=lambda sql, p=None: executed.append((sql, p))), \
         patch.dict("os.environ", {"NYRR_HAKU_EXTRA_SLUGS": ""}):
        s = hu.discover_haku_upcoming(fetch=lambda slug: pages.get(slug),
                                      sleep=lambda _: None, dry_run=dry_run)
    return s, executed


def _page(name, days_ahead):
    start = (date.today() + timedelta(days=days_ahead)).isoformat() + "T15:00:00Z"
    return {"name": name, "start": start, "location": "Central Park"}


def test_inserts_future_race_from_history_slug():
    s, ex = _run({"nyrr-midnight-run": _page("NYRR Midnight Run", 30)})
    assert s["inserted"] == 1 and s["found"] == 1
    sql, params = ex[0]
    assert "INSERT INTO nyrr_events" in sql
    assert params[0] == "nyrr-midnight-run"
    assert params[2] == "https://events.nyrr.org/nyrr-midnight-run"


def test_dry_run_writes_nothing():
    s, ex = _run({"nyrr-midnight-run": _page("NYRR Midnight Run", 30)}, dry_run=True)
    assert s["inserted"] == 1 and ex == []


def test_past_and_volunteer_pages_filtered():
    s, ex = _run({
        "nyrr-midnight-run": _page("NYRR Midnight Run", -200),
        "nyrr-manhattan-10k": _page("NYRR Manhattan 10K - Volunteers", 20),
    })
    assert s["inserted"] == 0 and s["filtered"] == 2 and ex == []


def test_existing_slug_row_rolled_to_next_edition():
    s, ex = _run({"nyrr-midnight-run": _page("NYRR Midnight Run", 30)},
                 existing_codes={"nyrr-midnight-run": [{"id": 7, "event_date": "2025-12-31"}]})
    assert s["updated"] == 1 and s["inserted"] == 0
    assert "UPDATE nyrr_events" in ex[0][0] and ex[0][1][-1] == 7


def test_skips_race_already_known_under_canonical_code():
    s, ex = _run({"nyrr-midnight-run": _page("NYRR Midnight Run", 30)},
                 same_day=[{"event_name": "2026 NYRR Midnight Run"}])
    assert s["skipped_existing"] == 1 and ex == []


def test_two_slugs_for_one_race_counted_once():
    page = _page("NYRR Gridiron 4M", 60)
    s, _ = _run({"nyrr-gridiron-4m": page, "nyrr-midnight-run": page})
    assert s["found"] == 1


# --- reconcile: duplicate merge --------------------------------------------

def test_merge_moves_rsvps_and_deletes_slug_row():
    import sync_worker_reconcile as swr
    executed = []
    with patch.object(swr, "query", return_value=[]), \
         patch.object(swr, "execute", side_effect=lambda sql, p=None: executed.append((sql, p))):
        assert swr.merge_slug_duplicate(11, 22, "nyrr-frosty-5k") is True
    sqls = [s for s, _ in executed]
    assert "INSERT IGNORE INTO nyrr_event_rsvps" in sqls[0]
    assert executed[0][1] == [22, 11]
    assert "slug→canonical nyrr-frosty-5k" in executed[1][1][0]
    assert sqls[2].startswith("DELETE FROM nyrr_events") and executed[2][1] == [11]


def test_merge_refuses_when_slug_row_has_runners():
    import sync_worker_reconcile as swr
    executed = []
    with patch.object(swr, "query", return_value=[{"1": 1}]), \
         patch.object(swr, "execute", side_effect=lambda sql, p=None: executed.append(sql)):
        assert swr.merge_slug_duplicate(11, 22, "x-y") is False
    assert executed == []


def test_is_haku_slug_rejects_legacy_hyphenated_canonical_codes():
    assert hu.is_haku_slug("nyrr-midnight-run")
    assert not hu.is_haku_slug("MINI-2018")
    assert not hu.is_haku_slug("25RWH-3")
    assert not hu.is_haku_slug("M2026")
