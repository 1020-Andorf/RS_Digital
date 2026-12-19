-- NUR FIKTIVE TESTDATEN. EMAIL unbedingt durch die eigene Cloudflare-Access-Loginadresse ersetzen.
-- Nur einmal je Testdatenbank ausführen.
INSERT INTO app_users(id,email,display_name,initials,role) VALUES
('u-admin','DEINE-EMAIL@BEISPIEL.AT','Testleitung','TL','admin');
INSERT INTO exam_sessions(id,title,exam_date,venue) VALUES ('s-01','RS Testprüfung','2027-01-20','Testort');
INSERT INTO candidates(id,first_name,last_name,birth_date,personnel_no) VALUES
('c-01','Max','Mustermann','2003-03-14','TEST-10482'),
('c-02','Anna','Beispiel','2001-07-08','TEST-10931'),
('c-03','Lukas','Muster','2004-11-21','TEST-11572'),
('c-04','Sarah','Test','2002-05-03','TEST-11730');
INSERT INTO exam_attempts(id,session_id,candidate_id,exam_number) VALUES
('a-01','s-01','c-01','RS-2027-0042'),('a-02','s-01','c-02','RS-2027-0043'),
('a-03','s-01','c-03','RS-2027-0044'),('a-04','s-01','c-04','RS-2027-0045');
INSERT INTO practice_teams(id,session_id,station,label) VALUES
('t-11','s-01',1,'Team A'),('t-12','s-01',1,'Team B'),
('t-21','s-01',2,'Team A'),('t-22','s-01',2,'Team B');
INSERT INTO team_members(team_id,attempt_id) VALUES
('t-11','a-01'),('t-11','a-02'),('t-12','a-03'),('t-12','a-04'),
('t-21','a-01'),('t-21','a-02'),('t-22','a-03'),('t-22','a-04');
INSERT INTO station_results(id,attempt_id,station) VALUES
('r-011','a-01',1),('r-012','a-01',2),('r-021','a-02',1),('r-022','a-02',2),
('r-031','a-03',1),('r-032','a-03',2),('r-041','a-04',1),('r-042','a-04',2);
INSERT INTO commission_questions(attempt_id,slot,category) VALUES
('a-01',1,'Gerätelehre und Sanitätstechnik'),('a-01',2,'Gerätelehre und Sanitätstechnik'),('a-01',3,'Sanitätshilfe'),('a-01',4,'Sanitätshilfe'),('a-01',5,'Rettungswesen'),
('a-02',1,'Gerätelehre und Sanitätstechnik'),('a-02',2,'Gerätelehre und Sanitätstechnik'),('a-02',3,'Sanitätshilfe'),('a-02',4,'Sanitätshilfe'),('a-02',5,'Rettungswesen'),
('a-03',1,'Gerätelehre und Sanitätstechnik'),('a-03',2,'Gerätelehre und Sanitätstechnik'),('a-03',3,'Sanitätshilfe'),('a-03',4,'Sanitätshilfe'),('a-03',5,'Rettungswesen'),
('a-04',1,'Gerätelehre und Sanitätstechnik'),('a-04',2,'Gerätelehre und Sanitätstechnik'),('a-04',3,'Sanitätshilfe'),('a-04',4,'Sanitätshilfe'),('a-04',5,'Rettungswesen');
