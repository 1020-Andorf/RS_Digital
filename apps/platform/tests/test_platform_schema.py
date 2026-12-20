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

if __name__ == "__main__":
    unittest.main()
