-- Preserve all existing PIN budgets while allowing a third room.
CREATE TABLE platform_pin_attempts_v3 (
 room TEXT PRIMARY KEY CHECK(room IN ('1','2','3')),
 window INTEGER NOT NULL,
 attempts INTEGER NOT NULL CHECK(attempts BETWEEN 1 AND 13)
);
INSERT INTO platform_pin_attempts_v3(room,window,attempts)
 SELECT room,window,attempts FROM platform_pin_attempts;
DROP TABLE platform_pin_attempts;
ALTER TABLE platform_pin_attempts_v3 RENAME TO platform_pin_attempts;
