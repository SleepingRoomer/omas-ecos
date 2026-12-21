-- Binômes d'une journée procédure : deux inscrits du même créneau qui veulent être dans le même groupe
CREATE TABLE jp_duos ( id INTEGER PRIMARY KEY AUTOINCREMENT, jp_id INTEGER NOT NULL REFERENCES jp_days(id) ON DELETE CASCADE, participant_id INTEGER NOT NULL REFERENCES jp_participants(id) ON DELETE CASCADE, partner_id INTEGER REFERENCES jp_participants(id) ON DELETE CASCADE, code TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL DEFAULT (datetime('now')), done_at TEXT );
CREATE INDEX idx_jp_duos ON jp_duos(jp_id, status);
