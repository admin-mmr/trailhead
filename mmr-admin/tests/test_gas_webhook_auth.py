"""
Every Flask call to the Apps Script webhook must carry the shared secret, never
log it, and report a refusal instead of hiding it.
"""
import logging
import re
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

import api_sheets_gas
import gas_webhook_auth
import sync_runners
import webhook_client
from gas_webhook_auth import GasUnauthorizedError, with_webhook_secret

SECRET = 'test-webhook-secret'
URL = 'https://script.example/exec'
ADMIN = Path(__file__).resolve().parents[1]
WEBHOOK_AUTH_TS = ADMIN.parent / 'web-apps/gas/membership/src/webhook_auth.ts'


def _resp(body):
    return MagicMock(status_code=200, text='{...}', json=MagicMock(return_value=body))


@pytest.fixture
def post(monkeypatch):
    monkeypatch.setenv('GAS_WEBHOOK_SECRET', f' {SECRET}\n')
    monkeypatch.setenv('GAS_WEBHOOK_URL', URL)
    monkeypatch.setattr('config_cache.get_config', lambda *a, **k: URL)
    monkeypatch.setattr(api_sheets_gas, 'get_config', lambda *a, **k: URL)
    with patch('requests.post', return_value=_resp({'ok': True, 'data': [1]})) as m:
        yield m


def _send_email():
    return webhook_client.send_email_webhook('a@example.com', 'subject', '<p>h</p>')


CALLERS = {
    'sync_runners': lambda: sync_runners._call_gas_webhook({'action': 'read_range'}),
    'api_sheets_gas': lambda: api_sheets_gas._call_gas_webhook({'action': 'get_members'}),
    'webhook_client': _send_email,
}


@pytest.mark.parametrize('name', CALLERS)
def test_caller_sends_the_trimmed_secret(post, name):
    CALLERS[name]()
    assert post.call_args.kwargs['json']['secret'] == SECRET


@pytest.mark.parametrize('name', CALLERS)
def test_caller_never_logs_the_secret(post, name, caplog):
    with caplog.at_level(logging.DEBUG):
        CALLERS[name]()
    assert SECRET not in caplog.text


@pytest.mark.parametrize('name', CALLERS)
def test_caller_still_works_before_the_secret_is_set(post, name, monkeypatch):
    monkeypatch.delenv('GAS_WEBHOOK_SECRET')
    CALLERS[name]()
    assert 'secret' not in post.call_args.kwargs['json']


@pytest.mark.parametrize('name', ['sync_runners', 'api_sheets_gas'])
def test_refusal_raises_without_retrying(post, name):
    post.return_value = _resp({'ok': False, 'error': 'unauthorized'})
    with pytest.raises(GasUnauthorizedError):
        CALLERS[name]()
    assert post.call_count == 1


def test_refused_email_is_reported_as_failed(post):
    post.return_value = _resp({'ok': False, 'error': 'unauthorized'})
    result = _send_email()
    assert result['success'] is False
    assert result['error'] == 'unauthorized'


def test_refused_import_is_an_error_not_no_new_rows(post):
    """{} from the webhook reads as "No new rows" with status success."""
    post.return_value = _resp({'ok': False, 'error': 'unauthorized'})
    result = sync_runners.generic_sync_runner(
        job_id='j', config_key='import_transactions',
        db_query=MagicMock(return_value=[]), db_execute=MagicMock(),
        gas_webhook=sync_runners._call_gas_webhook, update_job=MagicMock(),
        direction='sheet_to_mysql',
    )
    assert result['status'] == 'error'
    assert 'secret' in result['message']


def test_input_payload_is_not_modified(post):
    payload = {'action': 'get_members'}
    with_webhook_secret(payload)
    assert payload == {'action': 'get_members'}


def test_refusal_string_matches_the_apps_script():
    ts = WEBHOOK_AUTH_TS.read_text()
    assert re.search(r"WEBHOOK_UNAUTHORIZED = '(\w+)'", ts).group(1) == gas_webhook_auth.UNAUTHORIZED


def test_no_webhook_post_skips_the_secret():
    """A new requests.post to the webhook must use with_webhook_secret."""
    posts = [
        (f.name, line.strip())
        for f in ADMIN.glob('*.py')
        for line in re.findall(r'requests\.post\([^)]*webhook_url[^)]*\)?', f.read_text())
    ]
    assert len(posts) == 3
    assert [p for p in posts if 'with_webhook_secret(' not in p[1]] == []
