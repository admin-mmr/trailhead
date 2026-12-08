"""
Bookmarkable member-count page for one district.

Blueprint: district_count_bp

Routes:
  GET /district/<district>?status=active|inactive  — server-rendered count page,
      with a district dropdown and a table of the members in the selected status
  GET /district[?name=<district>&status=…]  — dropdown target: redirects to the
      bookmarkable /district/<district> URL; with no name, shows just the dropdown

e.g. https://admin.mmrunners.org/district/Brooklyn — the toggle is a plain link
(?status=inactive), so every view is itself a shareable URL and needs no JS.
"""
from __future__ import annotations

from html import escape
from urllib.parse import quote

from flask import Blueprint, redirect, request

from auth import login_required, require_role
from db import query

district_count_bp = Blueprint('district_count', __name__)

# Pills shown on the page. Values match members.Status exactly — no grouping,
# so 'lifetime'/'expired' are NOT folded into active/inactive (they appear in
# the breakdown line instead).
TOGGLE_STATUSES = ('active', 'inactive')


def get_all_district_counts() -> dict[str, dict[str, int]]:
    """{District: {Status: count}} for every non-blank district, in one query —
    feeds both the dropdown and the selected district's numbers. No
    normalisation ('Great Neck' and 'Great Neck Long Island' are distinct)."""
    rows = query("""
        SELECT District, Status, COUNT(*) AS n
        FROM members
        WHERE District IS NOT NULL AND District <> ''
        GROUP BY District, Status
    """)
    out: dict[str, dict[str, int]] = {}
    for r in rows:
        out.setdefault(r['District'], {})[r['Status']] = int(r['n'])
    return out


def _find_district(all_counts: dict, name: str) -> str | None:
    """Canonical district name for a URL segment. Case-insensitive, like the
    column's utf8mb4_unicode_ci collation, so /district/brooklyn still works."""
    if name in all_counts:
        return name
    folded = name.strip().casefold()
    return next((d for d in all_counts if d.casefold() == folded), None)


def get_district_members(district: str, status: str) -> list[dict]:
    """Members of one district with one exact Status, for the roster table."""
    return query("""
        SELECT MemberID, FirstName, LastName, Type, Expiration,
               Email, PhoneNumber, WeChatID
        FROM members
        WHERE District = %s AND Status = %s
        ORDER BY LastName, FirstName, MemberID
    """, (district, status))


def _district_url(district: str, status: str) -> str:
    return f'/district/{quote(district, safe="")}?status={status}'


@district_count_bp.route('/district')
@login_required
@require_role('admin')
def district_picker():
    """GET target of the dropdown form; redirects to the path-style URL so the
    address bar always shows the bookmarkable form."""
    status = request.args.get('status', 'active').strip()
    if status not in TOGGLE_STATUSES:
        status = 'active'
    name = request.args.get('name', '').strip()
    if name:
        return redirect(_district_url(name, status))
    picker = _district_select(get_all_district_counts(), None, status)
    return _html(f'{picker}<p class="sub">Pick a district.</p>', None)


@district_count_bp.route('/district/<district>')
@login_required
@require_role('admin')
def district_count_page(district: str):
    status = request.args.get('status', 'active').strip()
    if status not in TOGGLE_STATUSES:
        return _html(f'<p class="err">Unknown status "{escape(status)}". '
                     f'Use one of: {", ".join(TOGGLE_STATUSES)}.</p>', district), 400

    all_counts = get_all_district_counts()
    canonical = _find_district(all_counts, district)
    if canonical is None:
        picker = _district_select(all_counts, None, status)
        return _html(f'{picker}<p class="err">No members found in district '
                     f'"{escape(district)}".</p>', district), 404
    district, counts = canonical, all_counts[canonical]

    pills = ''.join(
        f'<a class="pill{" on" if s == status else ""}" '
        f'href="{_district_url(district, s)}">{s} · {counts.get(s, 0)}</a>'
        for s in TOGGLE_STATUSES
    )
    breakdown = ' · '.join(f'{escape(s)} {n}' for s, n in sorted(counts.items()))
    members = get_district_members(district, status) if counts.get(status) else []
    body = f"""
      {_district_select(all_counts, district, status)}
      <div class="num">{counts.get(status, 0)}</div>
      <div class="lbl">{escape(status)} members</div>
      <nav>{pills}</nav>
      <p class="sub">All statuses ({sum(counts.values())}): {breakdown}</p>
      {_member_table(members, status)}"""
    return _html(body, district)


def _district_select(all_counts: dict, current: str | None, status: str) -> str:
    """Dropdown of every district (biggest first, by the shown status). Plain
    GET form → /district?name=…; onchange submits, the button covers no-JS."""
    names = sorted(all_counts, key=lambda d: (-all_counts[d].get(status, 0), d.casefold()))
    opts = ''.join(
        f'<option value="{escape(d)}"{" selected" if d == current else ""}>'
        f'{escape(d)} ({all_counts[d].get(status, 0)})</option>'
        for d in names
    )
    placeholder = '' if current else '<option value="" selected disabled>Choose a district…</option>'
    return (f'<form class="pick" method="get" action="/district">'
            f'<select name="name" aria-label="District" onchange="this.form.submit()">'
            f'{placeholder}{opts}</select>'
            f'<input type="hidden" name="status" value="{escape(status)}">'
            f'<noscript><button type="submit">Go</button></noscript></form>')


_COLUMNS = ('#', 'Member ID', 'Name', 'Type', 'Expiration', 'Email', 'Phone', 'WeChat')


def _cell(value) -> str:
    return escape(str(value)) if value not in (None, '') else '<span class="na">—</span>'


def _member_table(members: list[dict], status: str) -> str:
    if not members:
        return f'<p class="sub">No {escape(status)} members.</p>'
    head = ''.join(f'<th>{c}</th>' for c in _COLUMNS)
    rows = []
    for i, m in enumerate(members, 1):
        name = ' '.join(p for p in (m.get('FirstName'), m.get('LastName')) if p)
        email = m.get('Email') or ''
        email_cell = (f'<a href="mailto:{escape(email)}">{escape(email)}</a>'
                      if email else _cell(None))
        rows.append(
            f'<tr><td class="n">{i}</td><td>{_cell(m.get("MemberID"))}</td>'
            f'<td>{_cell(name)}</td><td>{_cell(m.get("Type"))}</td>'
            f'<td>{_cell(m.get("Expiration"))}</td><td>{email_cell}</td>'
            f'<td>{_cell(m.get("PhoneNumber"))}</td><td>{_cell(m.get("WeChatID"))}</td></tr>'
        )
    return (f'<div class="tbl"><table><thead><tr>{head}</tr></thead>'
            f'<tbody>{"".join(rows)}</tbody></table></div>')


def _html(body: str, district: str | None) -> str:
    heading = f'District: {escape(district)}' if district else 'Districts'
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(district or "District")} members · MMR Admin</title>
<style>
  body {{ font-family: system-ui, sans-serif; background: #f6f7f9; color: #1f2937;
         margin: 0; padding: 32px 16px; }}
  main {{ background: #fff; border-radius: 12px; padding: 32px 40px; text-align: center;
         box-shadow: 0 1px 3px rgba(0,0,0,.08); max-width: 1100px; margin: 0 auto; }}
  h1 {{ font-size: 18px; margin: 0 0 16px; }}
  .pick {{ margin: 0 0 20px; }}
  .pick select {{ font: inherit; font-size: 14px; padding: 6px 10px; border-radius: 8px;
                 border: 1px solid #d1d5db; background: #fff; max-width: 100%; }}
  .num {{ font-size: 64px; font-weight: 700; line-height: 1; }}
  .lbl {{ color: #6b7280; margin: 6px 0 20px; }}
  nav {{ display: flex; gap: 8px; justify-content: center; }}
  .pill {{ padding: 6px 14px; border-radius: 999px; border: 1px solid #d1d5db;
          color: #374151; text-decoration: none; font-size: 14px; }}
  .pill.on {{ background: #2563eb; border-color: #2563eb; color: #fff; }}
  .sub {{ color: #9ca3af; font-size: 12px; margin: 20px 0 0; }}
  .err {{ color: #b91c1c; }}
  .tbl {{ overflow-x: auto; margin-top: 24px; text-align: left; }}
  table {{ border-collapse: collapse; width: 100%; font-size: 13px; }}
  th, td {{ padding: 6px 10px; border-bottom: 1px solid #e5e7eb; white-space: nowrap; }}
  th {{ background: #f9fafb; color: #6b7280; font-weight: 600; position: sticky; top: 0; }}
  tbody tr:hover {{ background: #f3f4f6; }}
  td.n {{ color: #9ca3af; text-align: right; }}
  td a {{ color: #2563eb; text-decoration: none; }}
  .na {{ color: #d1d5db; }}
  .home {{ display: block; margin-top: 16px; font-size: 12px; color: #6b7280; }}
</style></head>
<body><main>
  <h1>{heading}</h1>{body}
  <a class="home" href="/">← MMR Admin</a>
</main></body></html>"""
