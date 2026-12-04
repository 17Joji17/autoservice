ALTER TABLE vehicles
    ADD COLUMN photo_object_key TEXT UNIQUE,
    ADD COLUMN photo_mime_type TEXT CHECK (photo_mime_type IN ('image/jpeg', 'image/png')),
    ADD COLUMN photo_version TEXT,
    ADD CONSTRAINT vehicles_photo_complete CHECK (
        num_nonnulls(photo_object_key, photo_mime_type, photo_version) IN (0, 3)
    );
