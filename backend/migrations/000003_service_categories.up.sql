CREATE TABLE service_categories (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
    description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 500)
);
CREATE UNIQUE INDEX service_categories_name_unique ON service_categories(lower(name));
INSERT INTO service_categories(name) VALUES
    ('Диагностика'), ('Техническое обслуживание'), ('Ремонт'), ('Шиномонтаж'), ('Электрика');
ALTER TABLE services ADD COLUMN category_id BIGINT REFERENCES service_categories(id);
CREATE INDEX services_category_idx ON services(category_id);
