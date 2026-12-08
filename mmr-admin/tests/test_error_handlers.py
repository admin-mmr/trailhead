"""
Global error handlers (helpers.register_error_handlers): Flask's HTTP errors
keep their status code; only genuine crashes become 500.

Run:
    cd mmr-admin
    python3 -m pytest tests/test_error_handlers.py -v
"""
from flask import abort


def test_unknown_url_is_404_not_500(client):
    r = client.get('/no-such-page-xyz')
    assert r.status_code == 404
    assert r.json == {'ok': False, 'error': '404 Not Found'}


def test_unknown_api_url_is_404(client):
    assert client.get('/api/does-not-exist').status_code == 404


def test_wrong_method_is_405(client):
    # /district/<name> is GET-only
    assert client.post('/district/Brooklyn').status_code == 405


def _bare_app():
    """Fresh app with only the global handlers — the shared fixture app has
    already served requests, so routes can't be added to it."""
    from flask import Flask
    from helpers import register_error_handlers
    a = Flask('error_handler_test')
    register_error_handlers(a)

    @a.route('/abort-403')
    def _abort_403():
        abort(403)

    @a.route('/crash')
    def _crash():
        raise RuntimeError('boom')
    return a.test_client()


def test_abort_keeps_its_code():
    r = _bare_app().get('/abort-403')
    assert r.status_code == 403
    assert r.json['error'] == '403 Forbidden'


def test_real_crash_is_still_500():
    r = _bare_app().get('/crash')
    assert r.status_code == 500
    assert r.json == {'ok': False, 'error': 'boom'}
