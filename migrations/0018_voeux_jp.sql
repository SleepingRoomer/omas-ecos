-- Vœux de créneau des inscrits aux journées procédure : { <id du créneau>: 2 idéal, 1 possible, 0 impossible }
ALTER TABLE jp_participants ADD COLUMN wishes TEXT;
ALTER TABLE jp_participants ADD COLUMN wishes_at TEXT;
