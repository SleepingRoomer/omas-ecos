-- Après une journée procédure : absences (accès suspendu ou excusé, justification) et retours des présents.
-- jp_retours ne garde pas qui a répondu : jp_suivi dit seulement qu'un retour a été envoyé.
CREATE TABLE jp_suivi ( participant_id INTEGER PRIMARY KEY REFERENCES jp_participants(id) ON DELETE CASCADE, jp_id INTEGER NOT NULL REFERENCES jp_days(id) ON DELETE CASCADE, absence TEXT, justification TEXT, justified_at TEXT, retour INTEGER NOT NULL DEFAULT 0, projet INTEGER NOT NULL DEFAULT 0 );
CREATE TABLE jp_retours ( id INTEGER PRIMARY KEY AUTOINCREMENT, jp_id INTEGER NOT NULL REFERENCES jp_days(id) ON DELETE CASCADE, slot_id INTEGER, answers TEXT NOT NULL );
CREATE INDEX idx_jp_suivi ON jp_suivi(jp_id);
CREATE INDEX idx_jp_retours ON jp_retours(jp_id);
