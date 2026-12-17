-- Neck and hip (whole cm) for the U.S. Navy body fat method, and which method
-- computed fat_percentage: 'navy' or 'bmi' (Deurenberg). NULL on older rows.
ALTER TABLE weights ADD COLUMN neck_in_cm INTEGER;
ALTER TABLE weights ADD COLUMN hip_in_cm INTEGER;
ALTER TABLE weights ADD COLUMN fat_method TEXT;
