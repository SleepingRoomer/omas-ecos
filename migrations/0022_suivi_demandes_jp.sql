-- Suivi des échanges et des binômes : quand et pourquoi une demande a été retirée ou un binôme annulé
CREATE TABLE jp_request_log ( kind TEXT NOT NULL, ref_id INTEGER NOT NULL, jp_id INTEGER NOT NULL REFERENCES jp_days(id) ON DELETE CASCADE, why TEXT NOT NULL, by_id INTEGER, at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (kind, ref_id) );
