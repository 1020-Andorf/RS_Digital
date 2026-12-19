-- V1.6 - Lagebild as separate non-catalog sixth item.
-- This does not change the five grade slots or 300-question catalog.
ALTER TABLE question_preparations ADD COLUMN lagebild_included INTEGER NOT NULL DEFAULT 0 CHECK(lagebild_included IN (0,1));
ALTER TABLE commission_grades ADD COLUMN lagebild_correct INTEGER NOT NULL DEFAULT 0 CHECK(lagebild_correct IN (0,1));
