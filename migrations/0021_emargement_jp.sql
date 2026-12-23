-- Émargement des journées procédure : jeton du QR code de la convocation, et heure d'arrivée
ALTER TABLE jp_participants ADD COLUMN checkin TEXT;
ALTER TABLE jp_participants ADD COLUMN checked_in_at TEXT;
CREATE UNIQUE INDEX idx_jpp_checkin ON jp_participants(checkin);
