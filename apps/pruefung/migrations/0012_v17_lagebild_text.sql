-- V1.7: sixth question is a text prompt in Rettungswesen, not a separate grade.
ALTER TABLE question_preparations ADD COLUMN lagebild_text TEXT NOT NULL DEFAULT '';
