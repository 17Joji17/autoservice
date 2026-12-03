ALTER TABLE vehicles
    DROP CONSTRAINT vehicles_photo_complete,
    DROP COLUMN photo_object_key,
    DROP COLUMN photo_mime_type,
    DROP COLUMN photo_version;
