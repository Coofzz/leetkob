-- PA#4 human gate: TA review decisions on queued verdicts and published marks per lab.
ALTER TABLE constraint_verdicts ADD COLUMN reviewed_verdict TEXT CHECK (reviewed_verdict IN ('pass', 'violation'));
ALTER TABLE constraint_verdicts ADD COLUMN reviewed_by INTEGER REFERENCES users(id);
ALTER TABLE constraint_verdicts ADD COLUMN reviewed_at TEXT;
ALTER TABLE constraint_verdicts ADD COLUMN review_note TEXT;

ALTER TABLE labs ADD COLUMN published_at TEXT;
ALTER TABLE labs ADD COLUMN published_by INTEGER REFERENCES users(id);

-- Published marks are created only by POST /labs/{labId}/publish after all queued items are reviewed.
CREATE TABLE published_marks (
  lab_id          INTEGER NOT NULL REFERENCES labs(id),
  student_id      INTEGER NOT NULL REFERENCES users(id),
  submission_id   INTEGER NOT NULL REFERENCES submissions(id),
  judge_status    TEXT    NOT NULL,
  base_mark       INTEGER NOT NULL,
  total_deduction INTEGER NOT NULL,
  mark            INTEGER NOT NULL,
  breakdown_json  TEXT    NOT NULL,
  published_at    TEXT    NOT NULL,
  PRIMARY KEY (lab_id, student_id)
);
