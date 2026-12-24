import sqlite3
from pathlib import Path
import unittest

class PlatformSchema(unittest.TestCase):
    def test_existing_migrations_and_platform_members(self):
        db = sqlite3.connect(":memory:")
        root = Path(__file__).resolve().parents[2] / "pruefung" / "migrations"
        for p in sorted(root.glob("*.sql")):
            db.executescript(p.read_text(encoding="utf-8"))
        self.assertEqual(db.execute("SELECT COUNT(*) FROM platform_members").fetchone()[0], 0)
        db.execute("INSERT INTO platform_members(email,admin) VALUES('admin@example.org',1)")
        self.assertEqual(db.execute("SELECT wissen,vitasim,pruefung FROM platform_members").fetchone(), (0,0,0))
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("INSERT INTO platform_members(email) VALUES('ADMIN@example.org')")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("INSERT INTO platform_members(email,active) VALUES('bad@example.org',2)")
        self.assertEqual(db.execute("SELECT COUNT(*) FROM platform_audit").fetchone()[0],0)

    def test_permissions_migration_preserves_existing_grants(self):
        db = sqlite3.connect(":memory:")
        root = Path(__file__).resolve().parents[2] / "pruefung" / "migrations"
        for p in sorted(root.glob("*.sql")):
            if p.name.startswith("0020"):
                break
            db.executescript(p.read_text(encoding="utf-8"))
        db.executescript("""
        INSERT INTO app_users(id,email,display_name,initials,role,active) VALUES
        ('a','admin@example.org','Admin','A','admin',1),
        ('e','exam@example.org','Exam','E','examiner',1),
        ('d','disabled@example.org','Disabled','D','reader',0);
        INSERT INTO platform_members(email,display_name,active,redaktion) VALUES
        ('ADMIN@example.org','Admin',1,1),
        ('editor@example.org','Redaktion',1,1),
        ('disabled@example.org','Disabled',1,1),
        ('inactive@example.org','Inactive',0,1);
        """)
        db.executescript((root / "0020_platform_permissions.sql").read_text(encoding="utf-8"))
        got = dict((e,(a,p,r)) for e,a,p,r in db.execute("SELECT email,active,pruefung,redaktion FROM app_users"))
        self.assertEqual(got, {"admin@example.org":(1,1,1),"exam@example.org":(1,1,0),"disabled@example.org":(0,1,0),"editor@example.org":(1,0,1)})
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("UPDATE app_users SET redaktion=2 WHERE id='a'")

    def test_bounded_pin_budget(self):
        db = sqlite3.connect(":memory:")
        root = Path(__file__).resolve().parents[2] / "pruefung" / "migrations"
        db.executescript((root / "0017_platform_pin_attempts.sql").read_text(encoding="utf-8"))
        sql = "INSERT INTO platform_pin_attempts(room,window,attempts) VALUES(?,?,1) ON CONFLICT(room) DO UPDATE SET attempts=CASE WHEN window=excluded.window THEN MIN(attempts+1,13) ELSE 1 END,window=excluded.window WHERE window<>excluded.window OR attempts<13 RETURNING attempts"
        for attempt in range(1,14):
            self.assertEqual(db.execute(sql, ("1",1)).fetchone(),(attempt,))
        self.assertIsNone(db.execute(sql,("1",1)).fetchone())
        self.assertEqual(db.execute(sql,("1",2)).fetchone(),(1,))
        self.assertEqual(db.execute(sql,("2",2)).fetchone(),(1,))
        self.assertEqual(db.execute("SELECT COUNT(*) FROM platform_pin_attempts").fetchone(),(2,))
        db.executescript((root / "0019_platform_third_room.sql").read_text(encoding="utf-8"))
        self.assertEqual(db.execute("SELECT COUNT(*) FROM platform_pin_attempts").fetchone(),(2,))
        self.assertEqual(db.execute(sql, ("3",2)).fetchone(),(1,))
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute(sql,("4",2))

if __name__ == "__main__":
    unittest.main()
