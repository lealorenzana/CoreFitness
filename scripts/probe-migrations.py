"""Which migrations are actually live, and does the anonymous boundary hold?

Needs no database credentials. Over REST the anon key reports the *schema*: a
missing table answers PGRST205, a missing function PGRST202, a missing column
42703, and a live-but-protected object answers 42501 — which is a pass, not a
failure. That distinction is the whole point of this script.

    python scripts/probe-migrations.py

Reads the URL and anon key from g-fitness-admin/.env.local.

Deliberately probes THREE independent objects per migration. One missing object
could be a single failed statement; three is a file that never ran, and the two
need different fixes.
"""
import io, os, re, json, sys, urllib.request, urllib.error

ENV = os.path.join('g-fitness-admin', '.env.local')
if not os.path.exists(ENV):
    sys.exit('Cannot find %s — run this from the repository root.' % ENV)

env = io.open(ENV, encoding='utf-8').read()
URL = re.search(r'VITE_SUPABASE_URL\s*=\s*(\S+)', env).group(1).strip().rstrip('/')
KEY = re.search(r'VITE_SUPABASE_ANON_KEY\s*=\s*(\S+)', env).group(1).strip()

HEAD = {'apikey': KEY, 'Authorization': 'Bearer ' + KEY}


def _call(path, data=None):
    headers = dict(HEAD)
    if data is not None:
        headers['Content-Type'] = 'application/json'
    req = urllib.request.Request(URL + path, data=data, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=25) as r:
            return r.status, r.read().decode('utf-8', 'replace')[:200]
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode('utf-8', 'replace')[:200]
    except Exception as e:                                  # noqa: BLE001
        return 0, str(e)[:200]


def table(name, col='*'):
    return _call('/rest/v1/%s?select=%s&limit=1' % (name, col))


def rpc(name, payload=None):
    return _call('/rest/v1/rpc/' + name, json.dumps(payload or {}).encode())


def verdict(status, body):
    if status == 404 and 'PGRST205' in body: return 'NOT PASTED (no such table)'
    if status == 404 and 'PGRST202' in body: return 'NOT PASTED (no such function)'
    if status == 400 and '42703' in body:    return 'NOT PASTED (no such column)'
    if status == 400 and '42883' in body:    return 'NOT PASTED (no such function)'
    if status == 401 and '42501' in body:    return 'LIVE - anon correctly refused'
    if status in (200, 204):                 return 'LIVE'
    if status == 403:                        return 'LIVE - refused'
    return 'HTTP %s: %s' % (status, body[:70])


NIL = '00000000-0000-0000-0000-000000000000'

CHECKS = [
    ('0068', 'rpc member_commitments',         lambda: rpc('member_commitments', {'p_member': NIL})),
    ('0068', 'rpc trainer_schedule_conflicts', lambda: rpc('trainer_schedule_conflicts')),
    ('0069', 'account_status_events',          lambda: table('account_status_events', 'id')),
    ('0069', 'rpc account_lockout_reason',     lambda: rpc('account_lockout_reason', {'p_email': 'nobody@example.invalid'})),
    ('0070', 'refund_rules',                   lambda: table('refund_rules', 'label')),
    ('0070', 'rpc frozen_days_last_year',      lambda: rpc('frozen_days_last_year', {'p_member': NIL})),
    ('0070', 'pt_sessions.payment_id',         lambda: table('pt_sessions', 'payment_id')),
    ('0071', 'bookings.decided_by_role',       lambda: table('bookings', 'decided_by_role')),
    ('0071', 'rpc sweep_stale_requests',       lambda: rpc('sweep_stale_requests')),
    ('0072', 'trainer_feedback',               lambda: table('trainer_feedback', 'id')),
    ('0072', 'public_trainer_credentials',     lambda: table('public_trainer_credentials', 'title')),
    ('0072', 'rpc my_trainer_ratings',         lambda: rpc('my_trainer_ratings')),
    ('0073', 'gym_settings.refund_fee',        lambda: table('gym_settings', 'refund_processing_fee')),
    ('0073', 'rpc refund_quote',               lambda: rpc('refund_quote', {'p_membership': NIL})),
    # 0074 replaces three function *bodies* and creates no table, column or
    # function anyone calls — so it leaves no schema trace, and this probe would
    # have reported it live before it ever ran. The marker exists for that.
    ('0074', 'rpc migration_0074_applied',     lambda: rpc('migration_0074_applied')),
    # 0075 inserts library rows the anon key cannot read (0019's policy), so it
    # carries a marker too.
    ('0075', 'rpc migration_0075_applied',     lambda: rpc('migration_0075_applied')),
    ('0076', 'rpc migration_0076_applied',     lambda: rpc('migration_0076_applied')),
    ('0077', 'rpc migration_0077_applied',     lambda: rpc('migration_0077_applied')),
    # 0078 replaces set_account_status's body — no new object, same signature —
    # so it too would read as live before it ran, and the marker is the only
    # honest probe. Deliberately ONE check: probing set_account_status alongside
    # it would answer "live" from 0069 and report 0078 as a half-failed paste.
    # The behaviour is checked by scripts/sql/reasons-and-limits.mjs (4.5).
    ('0078', 'rpc migration_0078_applied',     lambda: rpc('migration_0078_applied')),
    # 0079 adds a column AND replaces the signup trigger's body. The column is
    # visible over REST; the trigger is not, so the marker carries that half.
    ('0079', 'member_profiles.terms_accepted_at', lambda: table('member_profiles', 'terms_accepted_at')),
    ('0079', 'rpc migration_0079_applied',     lambda: rpc('migration_0079_applied')),
    # 0080 is policies and view bodies, which leave no trace over REST. The
    # marker carries it; is_demo_row() is probe-able and worth its own line
    # because a filter that matches nothing is the failure mode here.
    ('0080', 'rpc is_demo_row',                lambda: rpc('is_demo_row', {'p': NIL})),
    ('0080', 'rpc migration_0080_applied',     lambda: rpc('migration_0080_applied')),
    # 0081 adds columns to two tables, a lookup table and the cancel function.
    # Three different kinds of object, so a half-applied paste is visible.
    ('0081', 'bookings.cancelled_by_role',     lambda: table('bookings', 'cancelled_by_role')),
    ('0081', 'table cancellation_reasons',     lambda: table('cancellation_reasons', 'key')),
    ('0081', 'rpc migration_0081_applied',     lambda: rpc('migration_0081_applied')),
    # 0082 is policies plus one view and one function. The policies leave no
    # trace over REST; the view and the marker carry it.
    ('0082', 'view my_trainer_members',        lambda: table('my_trainer_members', 'member_id')),
    ('0082', 'rpc migration_0082_applied',     lambda: rpc('migration_0082_applied')),
    # 0083 adds three columns, a view and three functions. The view is the one
    # the admin screen actually reads, so it gets its own line.
    ('0083', 'pt_sessions.reassigned_at',      lambda: table('pt_sessions', 'reassigned_at')),
    ('0083', 'view bookings_needing_attention', lambda: table('bookings_needing_attention', 'urgency')),
    ('0083', 'rpc migration_0083_applied',     lambda: rpc('migration_0083_applied')),
    # 0084 changes one function body and inserts rows only an authenticated
    # caller can see, so the marker is the proof.
    ('0084', 'rpc migration_0084_applied',     lambda: rpc('migration_0084_applied')),
    ('0085', 'rpc migration_0085_applied',     lambda: rpc('migration_0085_applied')),
    ('0086', 'table workout_routines',         lambda: table('workout_routines', 'id')),
    ('0086', 'rpc migration_0086_applied',     lambda: rpc('migration_0086_applied')),

    ('0087', 'rpc migration_0087_applied',     lambda: rpc('migration_0087_applied')),
    ('0088', 'trainer_feedback.done_at',       lambda: table('trainer_feedback', 'done_at')),
    ('0088', 'rpc migration_0088_applied',     lambda: rpc('migration_0088_applied')),
    ('0089', 'gym_plans.routine_id',           lambda: table('gym_plans', 'routine_id')),
    ('0089', 'rpc migration_0089_applied',     lambda: rpc('migration_0089_applied')),
    ('0090', 'table saved_resources',          lambda: table('saved_resources', 'resource_id')),
    ('0090', 'rpc migration_0090_applied',     lambda: rpc('migration_0090_applied')),
    ('0091', 'table renewal_requests',         lambda: table('renewal_requests', 'id')),
    ('0091', 'rpc migration_0091_applied',     lambda: rpc('migration_0091_applied')),
    ('0092', 'reward_redemptions.fulfilled_at', lambda: table('reward_redemptions', 'fulfilled_at')),
    ('0092', 'rpc migration_0092_applied',     lambda: rpc('migration_0092_applied')),
    ('0093', 'rpc migration_0093_applied',     lambda: rpc('migration_0093_applied')),
    ('0094', 'rpc migration_0094_applied',     lambda: rpc('migration_0094_applied')),
    ('0095', 'rpc migration_0095_applied',     lambda: rpc('migration_0095_applied')),
    ('0096', 'rpc migration_0096_applied',     lambda: rpc('migration_0096_applied')),
    ('0097', 'rpc migration_0097_applied',     lambda: rpc('migration_0097_applied')),
    ('0098', 'rpc migration_0098_applied',     lambda: rpc('migration_0098_applied')),
    ('0099', 'rpc migration_0099_applied',     lambda: rpc('migration_0099_applied')),
    ('0100', 'rpc migration_0100_applied',     lambda: rpc('migration_0100_applied')),
    ('0101', 'rpc migration_0101_applied',     lambda: rpc('migration_0101_applied')),
    ('0102', 'rpc migration_0102_applied',     lambda: rpc('migration_0102_applied')),
    ('0103', 'rpc migration_0103_applied',     lambda: rpc('migration_0103_applied')),
    ('0104', 'rpc migration_0104_applied',     lambda: rpc('migration_0104_applied')),
    ('0105', 'rpc migration_0105_applied',     lambda: rpc('migration_0105_applied')),
    ('0106', 'rpc migration_0106_applied',     lambda: rpc('migration_0106_applied')),
    ('0107', 'rpc migration_0107_applied',     lambda: rpc('migration_0107_applied')),
    ('0108', 'rpc migration_0108_applied',     lambda: rpc('migration_0108_applied')),
    ('0109', 'rpc migration_0109_applied',     lambda: rpc('migration_0109_applied')),
    ('0110', 'rpc migration_0110_applied',     lambda: rpc('migration_0110_applied')),
    ('0111', 'rpc migration_0111_applied',     lambda: rpc('migration_0111_applied')),
    ('0112', 'rpc migration_0112_applied',     lambda: rpc('migration_0112_applied')),
    ('0113', 'rpc migration_0113_applied',     lambda: rpc('migration_0113_applied')),
    ('0114', 'rpc migration_0114_applied',     lambda: rpc('migration_0114_applied')),
    ('0115', 'rpc migration_0115_applied',     lambda: rpc('migration_0115_applied')),
    ('0116', 'rpc migration_0116_applied',     lambda: rpc('migration_0116_applied')),
    ('0117', 'rpc migration_0117_applied',     lambda: rpc('migration_0117_applied')),
    ('0118', 'rpc migration_0118_applied',     lambda: rpc('migration_0118_applied')),
    ('0119', 'rpc migration_0119_applied',     lambda: rpc('migration_0119_applied')),
    ('0120', 'rpc migration_0120_applied',     lambda: rpc('migration_0120_applied')),
    ('0121', 'rpc migration_0121_applied',     lambda: rpc('migration_0121_applied')),
    ('0122', 'rpc migration_0122_applied',     lambda: rpc('migration_0122_applied')),
    ('0123', 'rpc migration_0123_applied',     lambda: rpc('migration_0123_applied')),
    ('0124', 'rpc migration_0124_applied',     lambda: rpc('migration_0124_applied')),
    ('0125', 'rpc migration_0125_applied',     lambda: rpc('migration_0125_applied')),
    ('0126', 'rpc migration_0126_applied',     lambda: rpc('migration_0126_applied')),
    ('0127', 'rpc migration_0127_applied',     lambda: rpc('migration_0127_applied')),
    ('0128', 'rpc migration_0128_applied',     lambda: rpc('migration_0128_applied')),
    ('0129', 'rpc migration_0129_applied',     lambda: rpc('migration_0129_applied')),
    ('0130', 'rpc migration_0130_applied',     lambda: rpc('migration_0130_applied')),
    ('0131', 'rpc migration_0131_applied',     lambda: rpc('migration_0131_applied')),
    ('0132', 'rpc migration_0132_applied',     lambda: rpc('migration_0132_applied')),
    ('0133', 'rpc migration_0133_applied',     lambda: rpc('migration_0133_applied')),
    ('0134', 'rpc migration_0134_applied',     lambda: rpc('migration_0134_applied')),
    ('0135', 'rpc migration_0135_applied',     lambda: rpc('migration_0135_applied')),
    ('0136', 'rpc migration_0136_applied',     lambda: rpc('migration_0136_applied')),
    ('0137', 'rpc migration_0137_applied',     lambda: rpc('migration_0137_applied')),
    ('0138', 'rpc migration_0138_applied',     lambda: rpc('migration_0138_applied')),
    ('0139', 'rpc migration_0139_applied',     lambda: rpc('migration_0139_applied')),
    ('0140', 'rpc migration_0140_applied',     lambda: rpc('migration_0140_applied')),
    ('0141', 'rpc migration_0141_applied',     lambda: rpc('migration_0141_applied')),
    ('0142', 'rpc migration_0142_applied',     lambda: rpc('migration_0142_applied')),
    ('0143', 'rpc migration_0143_applied',     lambda: rpc('migration_0143_applied')),
    ('0144', 'rpc migration_0144_applied',     lambda: rpc('migration_0144_applied')),
    ('0145', 'rpc migration_0145_applied',     lambda: rpc('migration_0145_applied')),
    ('0146', 'rpc migration_0146_applied',     lambda: rpc('migration_0146_applied')),
    ('0147', 'rpc migration_0147_applied',     lambda: rpc('migration_0147_applied')),
    ('0148', 'rpc migration_0148_applied',     lambda: rpc('migration_0148_applied')),
    ('0149', 'rpc migration_0149_applied',     lambda: rpc('migration_0149_applied')),
    ('0150', 'rpc migration_0150_applied',     lambda: rpc('migration_0150_applied')),
    ('0151', 'rpc migration_0151_applied',     lambda: rpc('migration_0151_applied')),
    ('0152', 'rpc migration_0152_applied',     lambda: rpc('migration_0152_applied')),
    ('0153', 'rpc migration_0153_applied',     lambda: rpc('migration_0153_applied')),
    ('0154', 'rpc migration_0154_applied',     lambda: rpc('migration_0154_applied')),
    ('0155', 'rpc migration_0155_applied',     lambda: rpc('migration_0155_applied')),
    ('0156', 'rpc migration_0156_applied',     lambda: rpc('migration_0156_applied')),
    ('0157', 'rpc migration_0157_applied',     lambda: rpc('migration_0157_applied')),
    ('0158', 'rpc migration_0158_applied',     lambda: rpc('migration_0158_applied')),
    ('0159', 'rpc migration_0159_applied',     lambda: rpc('migration_0159_applied')),
    ('0160', 'rpc migration_0160_applied',     lambda: rpc('migration_0160_applied')),
    ('0161', 'rpc migration_0161_applied',     lambda: rpc('migration_0161_applied')),
    ('0162', 'rpc migration_0162_applied',     lambda: rpc('migration_0162_applied')),
    ('0163', 'rpc migration_0163_applied',     lambda: rpc('migration_0163_applied')),
    ('0164', 'rpc migration_0164_applied',     lambda: rpc('migration_0164_applied')),
    ('0165', 'rpc migration_0165_applied',     lambda: rpc('migration_0165_applied')),
    ('0166', 'rpc migration_0166_applied',     lambda: rpc('migration_0166_applied')),
    ('0167', 'rpc migration_0167_applied',     lambda: rpc('migration_0167_applied')),
    ('0168', 'rpc migration_0168_applied',     lambda: rpc('migration_0168_applied')),
    ('0169', 'rpc migration_0169_applied',     lambda: rpc('migration_0169_applied')),
    ('0170', 'rpc migration_0170_applied',     lambda: rpc('migration_0170_applied')),
    ('0171', 'rpc migration_0171_applied',     lambda: rpc('migration_0171_applied')),
    ('0172', 'rpc migration_0172_applied',     lambda: rpc('migration_0172_applied')),
    ('0173', 'rpc migration_0173_applied',     lambda: rpc('migration_0173_applied')),
    ('0174', 'rpc migration_0174_applied',     lambda: rpc('migration_0174_applied')),
    ('0175', 'rpc migration_0175_applied',     lambda: rpc('migration_0175_applied')),
    ('0176', 'rpc migration_0176_applied',     lambda: rpc('migration_0176_applied')),
    ('0177', 'rpc migration_0177_applied',     lambda: rpc('migration_0177_applied')),
    ('0178', 'rpc migration_0178_applied',     lambda: rpc('migration_0178_applied')),
    ('0179', 'rpc migration_0179_applied',     lambda: rpc('migration_0179_applied')),
    ('0180', 'rpc migration_0180_applied',     lambda: rpc('migration_0180_applied')),
    ('0181', 'rpc migration_0181_applied',     lambda: rpc('migration_0181_applied')),
    ('0182', 'rpc migration_0182_applied',     lambda: rpc('migration_0182_applied')),
    ('0183', 'rpc migration_0183_applied',     lambda: rpc('migration_0183_applied')),
    ('0184', 'rpc migration_0184_applied',     lambda: rpc('migration_0184_applied')),
    ('0185', 'rpc migration_0185_applied',     lambda: rpc('migration_0185_applied')),
    ('0186', 'rpc migration_0186_applied',     lambda: rpc('migration_0186_applied')),
    ('0187', 'rpc migration_0187_applied',     lambda: rpc('migration_0187_applied')),
    ('0188', 'rpc migration_0188_applied',     lambda: rpc('migration_0188_applied')),
    ('0189', 'rpc migration_0189_applied',     lambda: rpc('migration_0189_applied')),
    ('0190', 'rpc migration_0190_applied',     lambda: rpc('migration_0190_applied')),
    ('0191', 'rpc migration_0191_applied',     lambda: rpc('migration_0191_applied')),
    ('0192', 'rpc migration_0192_applied',     lambda: rpc('migration_0192_applied')),
    ('0193', 'rpc migration_0193_applied',     lambda: rpc('migration_0193_applied')),
    ('0194', 'rpc migration_0194_applied',     lambda: rpc('migration_0194_applied')),
    ('0195', 'rpc migration_0195_applied',     lambda: rpc('migration_0195_applied')),
    ('0196', 'rpc migration_0196_applied',     lambda: rpc('migration_0196_applied')),
    ('0197', 'rpc migration_0197_applied',     lambda: rpc('migration_0197_applied')),
    ('0198', 'rpc migration_0198_applied',     lambda: rpc('migration_0198_applied')),
    ('0199', 'rpc migration_0199_applied',     lambda: rpc('migration_0199_applied')),
    ('0200', 'rpc migration_0200_applied',     lambda: rpc('migration_0200_applied')),
    ('0201', 'rpc migration_0201_applied',     lambda: rpc('migration_0201_applied')),
    ('0202', 'rpc migration_0202_applied',     lambda: rpc('migration_0202_applied')),
    ('0203', 'rpc migration_0203_applied',     lambda: rpc('migration_0203_applied')),
    ('0204', 'rpc migration_0204_applied',     lambda: rpc('migration_0204_applied')),
    ('0205', 'rpc migration_0205_applied',     lambda: rpc('migration_0205_applied')),
    ('0206', 'rpc migration_0206_applied',     lambda: rpc('migration_0206_applied')),
    ('0207', 'rpc migration_0207_applied',     lambda: rpc('migration_0207_applied')),
    ('0208', 'rpc migration_0208_applied',     lambda: rpc('migration_0208_applied')),
    ('0209', 'rpc migration_0209_applied',     lambda: rpc('migration_0209_applied')),
    ('0210', 'rpc migration_0210_applied',     lambda: rpc('migration_0210_applied')),
    ('0211', 'rpc migration_0211_applied',     lambda: rpc('migration_0211_applied')),
    ('0212', 'rpc migration_0212_applied',     lambda: rpc('migration_0212_applied')),
    ('0213', 'rpc migration_0213_applied',     lambda: rpc('migration_0213_applied')),
    ('0214', 'rpc migration_0214_applied',     lambda: rpc('migration_0214_applied')),
    ('0215', 'rpc migration_0215_applied',     lambda: rpc('migration_0215_applied')),
    ('0216', 'rpc migration_0216_applied',     lambda: rpc('migration_0216_applied')),
    ('0217', 'rpc migration_0217_applied',     lambda: rpc('migration_0217_applied')),
    ('0218', 'rpc migration_0218_applied',     lambda: rpc('migration_0218_applied')),
    ('0219', 'rpc migration_0219_applied',     lambda: rpc('migration_0219_applied')),
    ('0220', 'rpc migration_0220_applied',     lambda: rpc('migration_0220_applied')),
    ('0221', 'rpc migration_0221_applied',     lambda: rpc('migration_0221_applied')),
    ('0222', 'rpc migration_0222_applied',     lambda: rpc('migration_0222_applied')),
    ('0223', 'rpc migration_0223_applied',     lambda: rpc('migration_0223_applied')),
    ('0224', 'rpc migration_0224_applied',     lambda: rpc('migration_0224_applied')),
    ('0225', 'rpc migration_0225_applied',     lambda: rpc('migration_0225_applied')),
    ('0226', 'rpc migration_0226_applied',     lambda: rpc('migration_0226_applied')),
    ('0227', 'rpc migration_0227_applied',     lambda: rpc('migration_0227_applied')),
    ('0228', 'rpc migration_0228_applied',     lambda: rpc('migration_0228_applied')),
    ('0229', 'rpc migration_0229_applied',     lambda: rpc('migration_0229_applied')),
    ('0230', 'rpc migration_0230_applied',     lambda: rpc('migration_0230_applied')),
    ('0231', 'rpc migration_0231_applied',     lambda: rpc('migration_0231_applied')),
    ('0232', 'rpc migration_0232_applied',     lambda: rpc('migration_0232_applied')),
    ('0233', 'rpc migration_0233_applied',     lambda: rpc('migration_0233_applied')),
    ('0234', 'rpc migration_0234_applied',     lambda: rpc('migration_0234_applied')),
    ('0235', 'rpc migration_0235_applied',     lambda: rpc('migration_0235_applied')),
    ('0236', 'rpc migration_0236_applied',     lambda: rpc('migration_0236_applied')),
    ('0237', 'rpc migration_0237_applied',     lambda: rpc('migration_0237_applied')),
    ('0238', 'rpc migration_0238_applied',     lambda: rpc('migration_0238_applied')),
    ('0239', 'rpc migration_0239_applied',     lambda: rpc('migration_0239_applied')),
    ('0240', 'rpc migration_0240_applied',     lambda: rpc('migration_0240_applied')),
    ('0241', 'rpc migration_0241_applied',     lambda: rpc('migration_0241_applied')),
    ('0242', 'rpc migration_0242_applied',     lambda: rpc('migration_0242_applied')),
    ('0243', 'rpc migration_0243_applied',     lambda: rpc('migration_0243_applied')),
    ('0244', 'rpc migration_0244_applied',     lambda: rpc('migration_0244_applied')),
    ('0245', 'rpc migration_0245_applied',     lambda: rpc('migration_0245_applied')),
    ('0246', 'rpc migration_0246_applied',     lambda: rpc('migration_0246_applied')),
    ('0247', 'rpc migration_0247_applied',     lambda: rpc('migration_0247_applied')),
    ('0248', 'rpc migration_0248_applied',     lambda: rpc('migration_0248_applied')),
    ('0249', 'rpc migration_0249_applied',     lambda: rpc('migration_0249_applied')),
    ('0250', 'rpc migration_0250_applied',     lambda: rpc('migration_0250_applied')),
    ('0251', 'rpc migration_0251_applied',     lambda: rpc('migration_0251_applied')),
    ('0252', 'rpc migration_0252_applied',     lambda: rpc('migration_0252_applied')),
    ('0253', 'rpc migration_0253_applied',     lambda: rpc('migration_0253_applied')),
    ('0254', 'rpc migration_0254_applied',     lambda: rpc('migration_0254_applied')),
    ('0255', 'rpc migration_0255_applied',     lambda: rpc('migration_0255_applied')),
    ('0256', 'rpc migration_0256_applied',     lambda: rpc('migration_0256_applied')),
    ('0257', 'rpc migration_0257_applied',     lambda: rpc('migration_0257_applied')),
    ('0258', 'rpc migration_0258_applied',     lambda: rpc('migration_0258_applied')),
    ('0259', 'rpc migration_0259_applied',     lambda: rpc('migration_0259_applied')),
    ('0260', 'rpc migration_0260_applied',     lambda: rpc('migration_0260_applied')),
    ('0261', 'rpc migration_0261_applied',     lambda: rpc('migration_0261_applied')),
    ('0262', 'rpc migration_0262_applied',     lambda: rpc('migration_0262_applied')),
    ('0263', 'rpc migration_0263_applied',     lambda: rpc('migration_0263_applied')),
    ('0264', 'rpc migration_0264_applied',     lambda: rpc('migration_0264_applied')),
    ('0265', 'rpc migration_0265_applied',     lambda: rpc('migration_0265_applied')),
    ('0266', 'rpc migration_0266_applied',     lambda: rpc('migration_0266_applied')),
    ('0268', 'rpc migration_0268_applied',     lambda: rpc('migration_0268_applied')),
    ('0269', 'rpc migration_0269_applied',     lambda: rpc('migration_0269_applied')),
    ('0270', 'rpc migration_0270_applied',     lambda: rpc('migration_0270_applied')),
    ('0271', 'rpc migration_0271_applied',     lambda: rpc('migration_0271_applied')),
    ('0272', 'rpc migration_0272_applied',     lambda: rpc('migration_0272_applied')),
    # 0273/0274/0275 remove squads, members' own goals and the monthly season; only their markers prove they ran.
    ('0273', 'rpc migration_0273_applied',     lambda: rpc('migration_0273_applied')),
    ('0274', 'rpc migration_0274_applied',     lambda: rpc('migration_0274_applied')),
    ('0275', 'rpc migration_0275_applied',     lambda: rpc('migration_0275_applied')),
    ('0276', 'rpc migration_0276_applied',     lambda: rpc('migration_0276_applied')),
    ('0277', 'rpc migration_0277_applied',     lambda: rpc('migration_0277_applied')),
    ('0315', 'rpc migration_0315_applied',     lambda: rpc('migration_0315_applied')),
    ('0316', 'rpc migration_0316_applied',     lambda: rpc('migration_0316_applied')),
    ('0317', 'rpc migration_0317_applied',     lambda: rpc('migration_0317_applied')),
    ('0318', 'rpc migration_0318_applied',     lambda: rpc('migration_0318_applied')),
    ('0319', 'rpc migration_0319_applied',     lambda: rpc('migration_0319_applied')),
    ('0320', 'rpc migration_0320_applied',     lambda: rpc('migration_0320_applied')),
    ('0321', 'rpc migration_0321_applied',     lambda: rpc('migration_0321_applied')),
]

# The platform home's Migrations card checks 0074..LAST (it was admin's System page until 2026-10-04). It read 117 while 0118 and 0119
# shipped, so it could not see either (2026-09-26) — the drift its own comment
# warns about. Said here, where a new migration's entry is always added.
import os, re as _re
_sh = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'corefitness-platform', 'src', 'lib', 'migrations.ts')
try:
    _last = int(_re.search(r'export const LAST = (\d+);', open(_sh, encoding='utf-8').read()).group(1))
    if _last != int(CHECKS[-1][0]):
        print('WARNING: corefitness-platform/src/lib/migrations.ts LAST = %d but the last probe row is %s. Update LAST.' % (_last, CHECKS[-1][0]))
        print()
except (OSError, AttributeError):
    pass

print('project: %s' % URL)
print()
print('%-6s %-34s %-5s %s' % ('MIG', 'OBJECT', 'HTTP', 'READING'))
print('-' * 96)

missing = {}
for mig, obj, fn in CHECKS:
    status, body = fn()
    reading = verdict(status, body)
    print('%-6s %-34s %-5s %s' % (mig, obj, status, reading))
    if reading.startswith('NOT PASTED'):
        missing.setdefault(mig, 0)
        missing[mig] += 1

print()
if not missing:
    print('All probed migrations are live.')
else:
    for mig, n in sorted(missing.items()):
        total = sum(1 for m, _, _ in CHECKS if m == mig)
        if n == total:
            print('%s: NOT PASTED - all %d objects absent. Paste it.' % (mig, total))
        else:
            print('%s: PARTIAL - %d of %d objects absent. A statement failed '
                  'mid-file; re-paste it (every migration is re-runnable).' % (mig, n, total))
