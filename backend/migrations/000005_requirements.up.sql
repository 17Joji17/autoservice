ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('client','master','mechanic','admin','manager'));
ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE orders ADD COLUMN completed_at TIMESTAMPTZ;
UPDATE orders SET completed_at=updated_at WHERE status='completed';

CREATE TABLE inventory_parts (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 150),
    sku TEXT NOT NULL CHECK (char_length(btrim(sku)) BETWEEN 1 AND 80),
    quantity BIGINT NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    unit_price_cents BIGINT NOT NULL CHECK (unit_price_cents BETWEEN 1 AND 1000000000)
);
CREATE UNIQUE INDEX inventory_parts_sku_unique ON inventory_parts(lower(sku));
ALTER TABLE order_parts ADD COLUMN inventory_part_id BIGINT REFERENCES inventory_parts(id);
CREATE TABLE inventory_movements (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    part_id BIGINT NOT NULL REFERENCES inventory_parts(id),
    quantity BIGINT NOT NULL CHECK (quantity<>0),
    note TEXT NOT NULL,
    order_id BIGINT REFERENCES orders(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX inventory_movements_part_idx ON inventory_movements(part_id,id DESC);

CREATE FUNCTION consume_inventory_part() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.inventory_part_id IS NOT NULL THEN
        UPDATE inventory_parts SET quantity=quantity-NEW.quantity
        WHERE id=NEW.inventory_part_id AND quantity>=NEW.quantity
        RETURNING name,unit_price_cents INTO NEW.name,NEW.unit_price_cents;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Insufficient inventory' USING ERRCODE='P0001',CONSTRAINT='insufficient_stock';
        END IF;
        INSERT INTO inventory_movements(part_id,quantity,note,order_id)
        VALUES(NEW.inventory_part_id,-NEW.quantity,'Расход по заказу',NEW.order_id);
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER consume_inventory BEFORE INSERT ON order_parts FOR EACH ROW EXECUTE FUNCTION consume_inventory_part();

CREATE TABLE notifications (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id),
    appointment_id BIGINT NOT NULL REFERENCES appointments(id),
    order_id BIGINT REFERENCES orders(id),
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    read_at TIMESTAMPTZ
);
CREATE INDEX notifications_user_idx ON notifications(user_id,id DESC);
CREATE FUNCTION notify_appointment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE text_value TEXT;
BEGIN
    IF TG_OP='INSERT' THEN text_value='Запись создана';
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
        text_value=CASE NEW.status WHEN 'confirmed' THEN 'Запись подтверждена' WHEN 'cancelled' THEN 'Запись отменена' ELSE 'Статус записи изменён' END;
    ELSIF NEW.starts_at IS DISTINCT FROM OLD.starts_at OR NEW.service_bay_id IS DISTINCT FROM OLD.service_bay_id THEN text_value='Запись перенесена';
    ELSE RETURN NEW;
    END IF;
    INSERT INTO notifications(user_id,appointment_id,message) VALUES(NEW.client_id,NEW.id,text_value||' №'||NEW.id);
    RETURN NEW;
END $$;
CREATE TRIGGER notify_booking AFTER INSERT OR UPDATE ON appointments FOR EACH ROW EXECUTE FUNCTION notify_appointment();

CREATE FUNCTION order_side_effects() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE line RECORD;
BEGIN
    IF TG_OP='UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
    IF NEW.status='completed' THEN NEW.completed_at=now(); END IF;
    IF TG_OP='UPDATE' AND NEW.status='cancelled' THEN
        -- Lock stock rows in a fixed order, including when several orders are cancelled concurrently.
        FOR line IN SELECT inventory_part_id AS id,sum(quantity)::bigint AS qty FROM order_parts
            WHERE order_id=NEW.id AND inventory_part_id IS NOT NULL GROUP BY inventory_part_id ORDER BY inventory_part_id LOOP
            UPDATE inventory_parts SET quantity=quantity+line.qty WHERE id=line.id;
            INSERT INTO inventory_movements(part_id,quantity,note,order_id) VALUES(line.id,line.qty,'Возврат при отмене заказа',NEW.id);
        END LOOP;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER order_effects BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION order_side_effects();
CREATE FUNCTION notify_order() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
        INSERT INTO notifications(user_id,appointment_id,order_id,message)
        SELECT client_id,NEW.appointment_id,NEW.id,
            CASE NEW.status WHEN 'created' THEN 'Заказ создан' WHEN 'in_progress' THEN 'Заказ принят в работу'
                WHEN 'completed' THEN 'Заказ завершён' WHEN 'cancelled' THEN 'Заказ отменён' END||' №'||NEW.id
        FROM appointments WHERE id=NEW.appointment_id;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER notify_orders AFTER INSERT OR UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION notify_order();
