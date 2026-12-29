"""Every job a sync route launches must exist in the module (Full Sync once raised NameError)."""
import ast
import sys
from pathlib import Path

# sync_runners imports basecamp.python.*, which lives at the repo root.
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import api_sheets_sync_routes as routes  # noqa: E402


def test_launched_jobs_are_defined():
    tree = ast.parse(Path(routes.__file__).read_text(encoding='utf-8'))
    jobs = [
        n.args[0].id for n in ast.walk(tree)
        if isinstance(n, ast.Call) and getattr(n.func, 'id', '') == 'launch_job'
    ]
    assert 'full_sync_all_operations' in jobs
    missing = [name for name in jobs if not callable(getattr(routes, name, None))]
    assert missing == []
