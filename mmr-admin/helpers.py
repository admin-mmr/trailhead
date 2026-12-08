"""
Shared helpers for mmr-admin: JSON encoding, response builder, error handlers,
and the @handle_api_errors route decorator.

This is a leaf module — it does NOT import from any other mmr-admin module.
"""

from __future__ import annotations

import functools
import json
import logging
from datetime import date, datetime

from flask import Flask


class DateEncoder(json.JSONEncoder):
    """JSON encoder that handles datetime, date, and bytes."""
    def default(self, obj):
        if isinstance(obj, (datetime, date)):
            return obj.isoformat()
        if isinstance(obj, bytes):
            return obj.decode('utf-8', errors='replace')
        return super().default(obj)


def json_response(data, status=200):
    """Build a Flask JSON response using DateEncoder."""
    from flask import current_app
    return current_app.response_class(
        json.dumps(data, cls=DateEncoder, default=str),
        status=status,
        mimetype='application/json',
    )


def handle_api_errors(fn):
    """
    Route decorator that wraps a Flask view in a try/except and returns
    a JSON error response instead of an HTML 500 page.

    Usage:
        @payments_bp.route('/api/payments/...')
        @login_required
        @require_role('admin')
        @handle_api_errors
        def my_route():
            # raises → clean JSON error
            ...

    DB errors (MySQLError) get status 503; all others get 500.
    """
    _log = logging.getLogger(fn.__module__ or __name__)

    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except Exception as e:
            # Import here to avoid circular imports (db → helpers would be a cycle)
            try:
                from db import MySQLError
                if isinstance(e, MySQLError):
                    _log.error(f'[handle_api_errors] DB error in {fn.__name__}: {e}', exc_info=True)
                    return json_response({'ok': False, 'error': str(e)[:300], 'db_error': True}, 503)
            except ImportError:
                pass
            _log.error(f'[handle_api_errors] Error in {fn.__name__}: {e}', exc_info=True)
            return json_response({'ok': False, 'error': str(e)[:300]}, 500)
    return wrapper


def get_pagination(default_limit: int = 50, max_limit: int = 500) -> tuple[int, int]:
    """Parse ?skip= and ?limit= from the current request.

    Returns (skip, limit) with limit clamped to max_limit.
    Call inside a Flask request context.
    """
    from flask import request as _req
    skip  = max(0, int(_req.args.get('skip',  0)))
    limit = min(max_limit, max(1, int(_req.args.get('limit', default_limit))))
    return skip, limit


def register_error_handlers(app: Flask) -> None:
    """Register global error handlers on the Flask app."""
    from db import MySQLError

    @app.errorhandler(MySQLError)
    def handle_db_error(e):
        """Return a clean JSON error instead of a 500 HTML page."""
        msg = str(e)
        if "Can't connect" in msg or '2003' in msg:
            return json_response({
                'ok': False,
                'error': 'Not connected to database',
                'detail': 'Go to Settings to configure your database connection.',
                'db_error': True,
            }, 503)
        return json_response({'ok': False, 'error': msg[:300], 'db_error': True}, 500)

    @app.errorhandler(Exception)
    def handle_generic_error(e):
        """Catch-all so the API never returns HTML error pages.

        Flask's own HTTP errors (404 unknown URL, 405 wrong method, abort(4xx))
        are Exceptions too, so they land here — keep their status code instead
        of reporting every one as a 500."""
        from werkzeug.exceptions import HTTPException
        if isinstance(e, HTTPException):
            return json_response({'ok': False, 'error': f'{e.code} {e.name}'}, e.code or 500)
        logging.getLogger(__name__).exception('Unhandled error on %s', _request_path())
        return json_response({'ok': False, 'error': str(e)[:300]}, 500)

    @app.after_request
    def add_cors(resp):
        resp.headers['Content-Type'] = resp.headers.get('Content-Type', 'application/json')
        return resp


def _request_path() -> str:
    from flask import request, has_request_context
    return request.path if has_request_context() else '?'
