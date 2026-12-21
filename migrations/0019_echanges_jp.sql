-- Échanges de créneau entre inscrits d'une journée procédure (une demande ouverte au plus par inscrit)
CREATE TABLE jp_swaps ( id INTEGER PRIMARY KEY AUTOINCREMENT, jp_id INTEGER NOT NULL REFERENCES jp_days(id) ON DELETE CASCADE, participant_id INTEGER NOT NULL REFERENCES jp_participants(id) ON DELETE CASCADE, wanted TEXT NOT NULL DEFAULT '[]', code TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'open', partner_id INTEGER, from_slot INTEGER, to_slot INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now')), done_at TEXT );
CREATE INDEX idx_jp_swaps ON jp_swaps(jp_id, status);
