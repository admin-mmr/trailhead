"""
Tests for the bookmarkable district count page (api_district_count.py) and the
post-login return-to-page redirect it relies on (auth.py).

Run:
    cd mmr-admin
    python3 -m pytest tests/test_district_count.py -v
"""
from unittest.mock import patch

_BROOKLYN = [
    {'District': 'Brooklyn', 'Status': 'active', 'n': 31},
    {'District': 'Brooklyn', 'Status': 'inactive', 'n': 3},
    {'District': 'Brooklyn', 'Status': 'lifetime', 'n': 1},
    {'District': 'Queens', 'Status': 'active', 'n': 78},
    {'District': 'Queens', 'Status': 'inactive', 'n': 20},
]


# ---------------------------------------------------------------------------
# Count page
# ---------------------------------------------------------------------------

class TestDistrictCountPage:
    def test_defaults_to_active(self, client, mock_query):
        mock_query.return_value = _BROOKLYN
        r = client.get('/district/Brooklyn')
        assert r.status_code == 200
        html = r.get_data(as_text=True)
        assert '<div class="num">31</div>' in html
        assert 'active members' in html

    def test_toggle_to_inactive(self, client, mock_query):
        mock_query.return_value = _BROOKLYN
        html = client.get('/district/Brooklyn?status=inactive').get_data(as_text=True)
        assert '<div class="num">3</div>' in html
        assert 'class="pill on" href="/district/Brooklyn?status=inactive"' in html

    def test_lifetime_not_folded_into_active(self, client, mock_query):
        """Exact Status values, matching the District panel — lifetime only
        shows up in the breakdown line, never in the active number."""
        mock_query.return_value = _BROOKLYN
        html = client.get('/district/Brooklyn').get_data(as_text=True)
        assert '<div class="num">31</div>' in html
        assert 'All statuses (35)' in html
        assert 'lifetime 1' in html

    def test_district_is_bound_param_not_interpolated(self, client, mock_query):
        evil = "Brooklyn' OR '1'='1"
        mock_query.side_effect = [[{'District': evil, 'Status': 'active', 'n': 1}], []]
        client.get(f"/district/{evil}")
        count_call, list_call = mock_query.call_args_list
        assert 'Brooklyn' not in count_call[0][0] and 'Brooklyn' not in list_call[0][0]
        assert list_call[0][1] == (evil, 'active')

    def test_district_is_html_escaped(self, client, mock_query):
        mock_query.return_value = [{'District': '<img src=x onerror=alert(1)>', 'Status': 'active', 'n': 1}]
        html = client.get('/district/<img src=x onerror=alert(1)>').get_data(as_text=True)
        assert '<img' not in html
        assert '&lt;img src=x onerror=alert(1)&gt;' in html

    def test_toggle_links_url_encode_district(self, client, mock_query):
        mock_query.return_value = [{'District': 'New Jersey (excl. JC)', 'Status': 'active', 'n': 29}]
        html = client.get('/district/New Jersey (excl. JC)').get_data(as_text=True)
        assert 'href="/district/New%20Jersey%20%28excl.%20JC%29?status=inactive"' in html

    def test_missing_status_shows_zero(self, client, mock_query):
        mock_query.return_value = [{'District': 'Nassau', 'Status': 'active', 'n': 2}]
        html = client.get('/district/Nassau?status=inactive').get_data(as_text=True)
        assert '<div class="num">0</div>' in html

    def test_unknown_status_is_400(self, client, mock_query):
        mock_query.return_value = _BROOKLYN
        r = client.get('/district/Brooklyn?status=<b>bogus</b>')
        assert r.status_code == 400
        assert '<b>bogus</b>' not in r.get_data(as_text=True)

    def test_unknown_district_is_404(self, client, mock_query):
        mock_query.return_value = []
        assert client.get('/district/Atlantis').status_code == 404


# ---------------------------------------------------------------------------
# District dropdown
# ---------------------------------------------------------------------------

class TestDistrictSelector:
    def test_dropdown_lists_every_district_with_current_selected(self, client, mock_query):
        mock_query.side_effect = [_BROOKLYN, []]
        html = client.get('/district/Brooklyn').get_data(as_text=True)
        assert '<option value="Brooklyn" selected>Brooklyn (31)</option>' in html
        assert '<option value="Queens">Queens (78)</option>' in html
        # biggest first, by the status being shown
        assert html.index('Queens (78)') < html.index('Brooklyn (31)')
        assert '<input type="hidden" name="status" value="active">' in html

    def test_dropdown_counts_follow_status(self, client, mock_query):
        mock_query.side_effect = [_BROOKLYN, []]
        html = client.get('/district/Brooklyn?status=inactive').get_data(as_text=True)
        assert 'Brooklyn (3)' in html and 'Queens (20)' in html
        assert 'name="status" value="inactive"' in html

    def test_picker_redirects_to_path_url(self, client, mock_query):
        r = client.get('/district?name=New Jersey (excl. JC)&status=inactive')
        assert r.status_code == 302
        assert r.headers['Location'].endswith(
            '/district/New%20Jersey%20%28excl.%20JC%29?status=inactive')
        mock_query.assert_not_called()

    def test_picker_bad_status_falls_back_to_active(self, client, mock_query):
        r = client.get('/district?name=Queens&status=<x>')
        assert r.headers['Location'].endswith('/district/Queens?status=active')

    def test_picker_without_name_shows_dropdown(self, client, mock_query):
        mock_query.return_value = _BROOKLYN
        r = client.get('/district')
        assert r.status_code == 200
        html = r.get_data(as_text=True)
        assert 'Choose a district' in html and 'Queens (78)' in html

    def test_lookup_is_case_insensitive(self, client, mock_query):
        mock_query.side_effect = [_BROOKLYN, []]
        html = client.get('/district/brooklyn').get_data(as_text=True)
        assert '<div class="num">31</div>' in html
        assert 'District: Brooklyn' in html

    def test_unknown_district_404_still_offers_dropdown(self, client, mock_query):
        mock_query.return_value = _BROOKLYN
        r = client.get('/district/Atlantis')
        assert r.status_code == 404
        assert 'Queens (78)' in r.get_data(as_text=True)


# ---------------------------------------------------------------------------
# Member roster table under the count
# ---------------------------------------------------------------------------

_ROSTER = [
    {'MemberID': 'A0101', 'FirstName': 'Ann', 'LastName': 'Lee', 'Type': 'Individual',
     'Expiration': '2027-03-31', 'Email': 'ann@example.com',
     'PhoneNumber': '555-0101', 'WeChatID': None},
    {'MemberID': 'A0102', 'FirstName': 'Bo', 'LastName': 'Wu', 'Type': 'Family',
     'Expiration': '2027-03-31', 'Email': '', 'PhoneNumber': None, 'WeChatID': 'bowu'},
]


class TestDistrictRoster:
    def test_active_lists_active_members(self, client, mock_query):
        mock_query.side_effect = [_BROOKLYN, _ROSTER]
        html = client.get('/district/Brooklyn').get_data(as_text=True)
        assert '<table>' in html
        assert 'A0101' in html and 'Ann Lee' in html and 'A0102' in html
        assert 'href="mailto:ann@example.com"' in html
        assert mock_query.call_args_list[1][0][1] == ('Brooklyn', 'active')

    def test_inactive_queries_inactive(self, client, mock_query):
        mock_query.side_effect = [_BROOKLYN, _ROSTER[:1]]
        client.get('/district/Brooklyn?status=inactive')
        assert mock_query.call_args_list[1][0][1] == ('Brooklyn', 'inactive')

    def test_zero_count_skips_roster_query(self, client, mock_query):
        mock_query.side_effect = [[{'District': 'Nassau', 'Status': 'active', 'n': 2}]]
        html = client.get('/district/Nassau?status=inactive').get_data(as_text=True)
        assert mock_query.call_count == 1
        assert 'No inactive members.' in html
        assert '<table>' not in html

    def test_missing_fields_render_dash_not_none(self, client, mock_query):
        mock_query.side_effect = [_BROOKLYN, _ROSTER]
        html = client.get('/district/Brooklyn').get_data(as_text=True)
        assert 'None' not in html
        assert 'mailto:"' not in html

    def test_member_fields_are_html_escaped(self, client, mock_query):
        evil = dict(_ROSTER[0], FirstName='<script>x</script>', Email='"><b>e')
        mock_query.side_effect = [_BROOKLYN, [evil]]
        html = client.get('/district/Brooklyn').get_data(as_text=True)
        assert '<script>x' not in html and '"><b>' not in html


# ---------------------------------------------------------------------------
# Post-login redirect back to the bookmarked page
# ---------------------------------------------------------------------------

class TestLoginNext:
    def test_logged_out_visit_remembers_page(self, client):
        with patch('auth.DEV_BYPASS_AUTH', False):
            r = client.get('/district/Brooklyn?status=inactive')
        assert r.status_code == 302
        assert r.headers['Location'].endswith('/login')
        with client.session_transaction() as s:
            assert s['login_next'] == '/district/Brooklyn?status=inactive'

    def test_no_query_string_has_no_trailing_question_mark(self, client):
        with patch('auth.DEV_BYPASS_AUTH', False):
            client.get('/district/Brooklyn')
        with client.session_transaction() as s:
            assert s['login_next'] == '/district/Brooklyn'

    def test_api_401_does_not_overwrite_destination(self, client):
        with client.session_transaction() as s:
            s['login_next'] = '/district/Brooklyn'
        with patch('auth.DEV_BYPASS_AUTH', False):
            assert client.get('/api/district/districts').status_code == 401
        with client.session_transaction() as s:
            assert s['login_next'] == '/district/Brooklyn'

    def test_oauth_finish_redirects_to_saved_page(self, app):
        import auth
        with app.test_request_context():
            from flask import session
            session['login_next'] = '/district/Brooklyn?status=inactive'
            with patch('auth.get_user_role', return_value='admin'):
                r = auth._finish_oauth('someone@mmrunners.org')
            assert r.headers['Location'] == '/district/Brooklyn?status=inactive'
            assert 'login_next' not in session

    def test_oauth_finish_defaults_to_dashboard(self, app):
        import auth
        with app.test_request_context():
            with patch('auth.get_user_role', return_value='admin'):
                assert auth._finish_oauth('x@mmrunners.org').headers['Location'] == '/'

    def test_offsite_destinations_are_rejected(self, app):
        import auth
        from flask import session
        for bad in ('//evil.com', '/\\evil.com', 'https://evil.com', 'evil.com'):
            with app.test_request_context():
                session['login_next'] = bad
                assert auth._pop_login_next() == '/', bad

    def test_password_login_returns_next(self, client):
        with client.session_transaction() as s:
            s['login_next'] = '/district/Brooklyn'
        with patch('auth.query', return_value=[{'password_hash': 'h'}]), \
             patch('auth.bcrypt.checkpw', return_value=True), \
             patch('auth.get_user_role', return_value='admin'):
            r = client.post('/auth/password', json={'email': 'a@b.org', 'password': 'pw'})
        assert r.json['ok'] is True
        assert r.json['next'] == '/district/Brooklyn'
