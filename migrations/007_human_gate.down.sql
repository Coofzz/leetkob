DROP TABLE published_marks;
ALTER TABLE labs DROP COLUMN published_by;
ALTER TABLE labs DROP COLUMN published_at;
ALTER TABLE constraint_verdicts DROP COLUMN review_note;
ALTER TABLE constraint_verdicts DROP COLUMN reviewed_at;
ALTER TABLE constraint_verdicts DROP COLUMN reviewed_by;
ALTER TABLE constraint_verdicts DROP COLUMN reviewed_verdict;
