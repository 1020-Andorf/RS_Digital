"""Pure SQLite regression test; needs Python 3, no network or secrets."""
import glob
import sqlite3
from pathlib import Path

root = Path(__file__).resolve().parents[1]
conn = sqlite3.connect(':memory:')
conn.execute('PRAGMA foreign_keys=ON')
for path in sorted(glob.glob(str(root / 'migrations' / '*.sql'))):
    conn.executescript(Path(path).read_text())
conn.executescript("""
INSERT INTO app_users(id,email,display_name,initials,role,active) VALUES('admin','admin@example.at','Admin','AD','admin',1);
INSERT INTO app_users(id,email,display_name,initials,role,active) VALUES('p','p@example.at','Prüfer','PP','examiner',1);
INSERT INTO exam_sessions(id,title,exam_date,venue,status) VALUES('s','Prüfung','2027-01-01','Linz','active');
INSERT INTO candidates(id,first_name,last_name,birth_date) VALUES('c','Max','Test','2000-01-01');
INSERT INTO exam_attempts(id,session_id,candidate_id,exam_number) VALUES('a','s','c','RS-001');
INSERT INTO station_results(id,attempt_id,station,role,scenario,variant,points,negative,ko_criterion,status,identity_checked,confirmed_by,version)
VALUES('r1','a',1,'patient','Fall','Erwachsene',181,0,0,'confirmed',1,'p',1);
INSERT INTO station_results(id,attempt_id,station,role,scenario,variant,points,negative,ko_criterion,status,identity_checked,confirmed_by,version)
VALUES('r2','a',2,'equipment','Fall','Erwachsene',175,0,0,'confirmed',1,'p',1);
INSERT INTO station_result_corrections(id,result_id,revision,role,scenario,variant,points,ko_criterion,negative,reason,prior_json,approved_by)
VALUES('rev1','r1',1,'patient','Fall','Erwachsene',140,0,1,'Anwendungsfehler im Bewertungsbogen','{}','admin');
INSERT INTO negative_reports(id,result_id,correction_revision,description,authored_by)
VALUES('n1','r1',1,'Schriftlicher Negativgrund für diesen aktuellen Bewertungsstand','p');
""")
assert conn.execute("SELECT points FROM station_results WHERE id='r1'").fetchone()[0] == 181
assert conn.execute("SELECT points,negative FROM effective_station_results WHERE id='r1'").fetchone() == (140, 1)
assert conn.execute("SELECT COUNT(*) FROM negative_reports WHERE result_id='r1' AND correction_revision=1").fetchone()[0] == 1
assert conn.execute("SELECT COUNT(*) FROM effective_station_results WHERE attempt_id='a' AND status='confirmed' AND legacy_scale IS NULL").fetchone()[0] == 2
try:
    conn.execute("UPDATE station_results SET points=130 WHERE id='r1'")
    raise AssertionError('Confirmed evaluation was edited silently')
except sqlite3.IntegrityError:
    pass
# preserve first report and have a new revision treated separately
conn.execute("""INSERT INTO station_result_corrections(id,result_id,revision,role,scenario,variant,points,ko_criterion,negative,reason,prior_json,approved_by)
VALUES('rev2','r1',2,'patient','Fall','Erwachsene',140,1,1,'Nachträglich korrigiertes K.O.-Kriterium','{}','admin')""")
assert conn.execute("SELECT COUNT(*) FROM negative_reports WHERE result_id='r1' AND correction_revision=2").fetchone()[0] == 0
assert conn.execute("SELECT COUNT(*) FROM negative_reports WHERE result_id='r1'").fetchone()[0] == 1
print('PASS: all migrations, backfill schema, immutable source, correction view, versioned negative report')
