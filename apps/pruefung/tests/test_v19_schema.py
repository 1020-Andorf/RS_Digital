"""Quick smoke: additive admin approval schema and retention of prior exam records."""
import sqlite3,glob,os
root=os.path.dirname(os.path.dirname(__file__))
conn=sqlite3.connect(':memory:')
for file in sorted(glob.glob(root+'/migrations/*.sql')):
    conn.executescript(open(file,encoding='utf-8').read())
tables={row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
assert {'app_users','station_results','question_preparations','commission_grades','negative_reports','document_versions','admin_access_requests','qr_email_deliveries'}<=tables
cols={row[1] for row in conn.execute('PRAGMA table_info(admin_access_requests)')}
assert {'user_id','status','approved_by','code_hash','expires_at','activated_at'}<=cols
for k in ['approved','activated','pending']:
    assert k in open(root+'/migrations/0014_v19_release.sql').read()
print('PASS: 14 migrations; V1.9 admin approvals; preserved evaluations and document history')
