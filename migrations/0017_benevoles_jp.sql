-- Bénévoles des journées procédure : postes nommés librement par les organisateurs (avec le nombre voulu par demi-journée), inscription par un lien public, placement par créneau
CREATE TABLE jp_benevoles ( id INTEGER PRIMARY KEY AUTOINCREMENT, jp_id INTEGER NOT NULL REFERENCES jp_days(id) ON DELETE CASCADE, email TEXT NOT NULL, first_name TEXT NOT NULL, last_name TEXT NOT NULL, phone TEXT, year TEXT, slots TEXT NOT NULL DEFAULT '[]', posts TEXT NOT NULL DEFAULT '[]', assign TEXT NOT NULL DEFAULT '{}', note TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (jp_id, email) );
CREATE INDEX idx_jp_benevoles ON jp_benevoles(jp_id);
ALTER TABLE jp_days ADD COLUMN benevoles_open INTEGER NOT NULL DEFAULT 0;
ALTER TABLE jp_days ADD COLUMN benevole_posts TEXT NOT NULL DEFAULT '[]';
