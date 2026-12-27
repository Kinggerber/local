-- Живой город по странам: свои жители живут в городе своей страны; вера — для пятничного намаза или воскресной службы.
ALTER TABLE city_residents ADD COLUMN country TEXT NOT NULL DEFAULT 'mix';
ALTER TABLE city_residents ADD COLUMN faith TEXT;
CREATE INDEX city_residents_country ON city_residents (country, created_at DESC);
