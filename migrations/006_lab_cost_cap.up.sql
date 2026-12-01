-- PA#4: track accumulated reference model cost per lab and an optional per-lab cap (USD).
ALTER TABLE labs ADD COLUMN spent_usd REAL NOT NULL DEFAULT 0;
ALTER TABLE labs ADD COLUMN cost_cap_usd REAL;
