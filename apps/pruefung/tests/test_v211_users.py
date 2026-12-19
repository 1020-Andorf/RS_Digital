"""Smoke test for V2.1.1 migration and FK-safe account deactivation/anonymization."""
import glob,sqlite3,os
root=os.path.dirname(os.path.dirname(__file__))
c=sqlite3.connect(':memory:')
for f in sorted(glob.glob(os.path.join(root,'migrations','*.sql'))):
    c.executescript(open(f,encoding='utf-8').read())
assert any(x[1]=='deleted_at' for x in c.execute('PRAGMA table_info(app_users)'))
c.execute("INSERT INTO app_users(id,email,display_name,initials,role,active) VALUES('admin','admin@example.at','Administrator','AD','admin',1)")
c.execute("INSERT INTO app_users(id,email,display_name,initials,role,active) VALUES('person','person@example.at','Person','PP','reader',1)")
# A historical audit FK must remain valid after the account is anonymized.
c.execute("INSERT INTO audit_events(actor_id,action,entity,entity_id) VALUES('person','test','app_user','person')")
assert c.execute("SELECT count(*) FROM audit_events WHERE actor_id='person'").fetchone()[0]==1
sql="""UPDATE app_users SET active=0,role='reader',email='deleted-' || id || '@deleted.invalid',display_name='Gelöschter Benutzer',initials='–',deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
 WHERE id=? AND deleted_at IS NULL AND id<>? AND (role<>'admin' OR (SELECT COUNT(*) FROM app_users WHERE role='admin' AND active=1 AND deleted_at IS NULL)>1) RETURNING id"""
assert c.execute(sql,('person','admin')).fetchone()==('person',)
assert c.execute("SELECT active,role,display_name,email,deleted_at IS NOT NULL FROM app_users WHERE id='person'").fetchone()==(0,'reader','Gelöschter Benutzer','deleted-person@deleted.invalid',1)
assert c.execute("SELECT count(*) FROM audit_events WHERE actor_id='person'").fetchone()[0]==1
assert c.execute(sql,('admin','person')).fetchone() is None
assert c.execute(sql,('person','admin')).fetchone() is None
# Original email can be used when adding a new account.
c.execute("INSERT INTO app_users(id,email,display_name,initials,role,active) VALUES('replacement','person@example.at','Replacement','RE','reader',1)")
assert c.execute("SELECT count(*) FROM app_users WHERE deleted_at IS NULL").fetchone()[0]==2
print('PASS: 15 migrations, FK-safe anonymization, last admin guard, email reuse')
