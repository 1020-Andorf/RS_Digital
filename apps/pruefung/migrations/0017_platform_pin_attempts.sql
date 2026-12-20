-- Bounded fixed-window admission budget: no personal data, max two rows.
CREATE TABLE IF NOT EXISTS platform_pin_attempts (
 room TEXT PRIMARY KEY CHECK(room IN ('1','2')),
 window INTEGER NOT NULL,
 attempts INTEGER NOT NULL CHECK(attempts BETWEEN 1 AND 13)
);
