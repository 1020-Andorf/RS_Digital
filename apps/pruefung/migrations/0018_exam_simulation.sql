-- A room is reserved until both results are released or the session is cancelled.
CREATE TABLE exam_simulations (
 id TEXT PRIMARY KEY,
 session_id TEXT NOT NULL REFERENCES exam_sessions(id),
 station INTEGER NOT NULL CHECK(station IN (1,2)),
 owner_id TEXT NOT NULL REFERENCES app_users(id),
 po_result TEXT NOT NULL REFERENCES station_results(id),
 go_result TEXT NOT NULL REFERENCES station_results(id),
 po_version INTEGER NOT NULL,
 go_version INTEGER NOT NULL,
 case_id TEXT NOT NULL, case_revision INTEGER NOT NULL, case_name TEXT NOT NULL,
 variant_index INTEGER, variant_name TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','review','released','cancelled')),
 run_id TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 CHECK(po_result<>go_result)
);
CREATE UNIQUE INDEX exam_simulation_room_active ON exam_simulations(station) WHERE status IN ('active','review');
CREATE TABLE exam_simulation_protocols (
 simulation_id TEXT NOT NULL REFERENCES exam_simulations(id),
 result_id TEXT NOT NULL REFERENCES station_results(id),
 points INTEGER NOT NULL CHECK(points BETWEEN 0 AND 200),
 report_json TEXT NOT NULL,
 pdf_base64 TEXT,
 PRIMARY KEY(simulation_id,result_id)
);
-- Reserve only active, verified candidates actually selected at this station.
CREATE TRIGGER exam_simulation_reserve BEFORE INSERT ON exam_simulations BEGIN
 SELECT CASE WHEN (SELECT count(*) FROM station_results r
 JOIN exam_attempts a ON a.id=r.attempt_id JOIN exam_sessions s ON s.id=a.session_id
 JOIN station_active_slots sl ON sl.attempt_id=a.id AND sl.session_id=s.id AND sl.station=r.station
 JOIN identity_verifications iv ON iv.result_id=r.id AND iv.examiner_id=NEW.owner_id
 WHERE r.id IN (NEW.po_result,NEW.go_result) AND r.station=NEW.station
 AND a.session_id=NEW.session_id AND a.status='active' AND a.archived_at IS NULL
 AND s.status='active' AND s.archived_at IS NULL AND r.status='draft'
 AND r.version=CASE WHEN r.id=NEW.po_result THEN NEW.po_version ELSE NEW.go_version END
 AND julianday(iv.verified_at)>=julianday('now','-30 minutes'))<>2
 THEN RAISE(ABORT,'Identität oder Stationsauswahl nicht mehr gültig') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM station_results r
 JOIN effective_station_results o ON o.attempt_id=r.attempt_id AND o.station<>r.station
 WHERE r.id IN (NEW.po_result,NEW.go_result) AND o.legacy_scale IS NULL
 AND o.role=CASE WHEN r.id=NEW.po_result THEN 'patient' ELSE 'equipment' END)
 THEN RAISE(ABORT,'Rollenwechsel erforderlich') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM exam_simulations e JOIN station_results r ON r.id IN(e.po_result,e.go_result)
 WHERE e.status IN('active','review') AND r.attempt_id IN (SELECT attempt_id FROM station_results WHERE id IN(NEW.po_result,NEW.go_result)))
 THEN RAISE(ABORT,'Prüfling ist bereits in einer laufenden Prüfung') END;
END;
-- All other write paths (including old clients) are blocked while a result belongs to a run.
CREATE TRIGGER exam_simulation_lock_result BEFORE UPDATE ON station_results WHEN EXISTS(
 SELECT 1 FROM exam_simulations e WHERE e.status IN('active','review') AND OLD.id IN(e.po_result,e.go_result))
 BEGIN SELECT RAISE(ABORT,'Bewertung ist durch VitaSim reserviert'); END;
CREATE TRIGGER exam_simulation_lock_slot BEFORE DELETE ON station_active_slots WHEN EXISTS(
 SELECT 1 FROM exam_simulations e JOIN station_results r ON r.id IN(e.po_result,e.go_result)
 WHERE e.status IN('active','review') AND e.session_id=OLD.session_id AND e.station=OLD.station AND r.attempt_id=OLD.attempt_id)
 BEGIN SELECT RAISE(ABORT,'Prüfungsgruppe ist durch VitaSim reserviert'); END;
CREATE TRIGGER exam_simulation_release_guard BEFORE UPDATE OF status ON exam_simulations
 WHEN NEW.status='released' AND OLD.status<>'released' BEGIN
 SELECT CASE WHEN OLD.status<>'review' OR (SELECT count(*) FROM exam_simulation_protocols p WHERE p.simulation_id=OLD.id
 AND p.result_id IN(OLD.po_result,OLD.go_result) AND p.pdf_base64 IS NOT NULL)<>2
 OR (SELECT count(*) FROM station_results r JOIN exam_attempts a ON a.id=r.attempt_id JOIN exam_sessions s ON s.id=a.session_id
 WHERE r.id IN(OLD.po_result,OLD.go_result) AND r.status='draft' AND r.version=CASE WHEN r.id=OLD.po_result THEN OLD.po_version ELSE OLD.go_version END
 AND a.status='active' AND a.archived_at IS NULL AND s.status='active' AND s.archived_at IS NULL)<>2
 OR EXISTS(SELECT 1 FROM station_results r JOIN effective_station_results o ON o.attempt_id=r.attempt_id AND o.station<>r.station
 WHERE r.id IN(OLD.po_result,OLD.go_result) AND o.legacy_scale IS NULL AND o.role=CASE WHEN r.id=OLD.po_result THEN 'patient' ELSE 'equipment' END)
 THEN RAISE(ABORT,'Prüfungsbewertung oder Rollenwechsel nicht mehr gültig') END;
END;
