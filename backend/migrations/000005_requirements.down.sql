-- Refuse rollback while managers exist rather than silently granting them another role.
DO $$ BEGIN IF EXISTS(SELECT 1 FROM users WHERE role='manager') THEN RAISE EXCEPTION 'Reassign manager roles before rollback'; END IF; END $$;
DROP TRIGGER notify_orders ON orders;
DROP FUNCTION notify_order();
DROP TRIGGER order_effects ON orders;
DROP FUNCTION order_side_effects();
DROP TRIGGER notify_booking ON appointments;
DROP FUNCTION notify_appointment();
DROP TABLE notifications;
DROP TRIGGER consume_inventory ON order_parts;
DROP FUNCTION consume_inventory_part();
DROP TABLE inventory_movements;
ALTER TABLE order_parts DROP COLUMN inventory_part_id;
DROP TABLE inventory_parts;
ALTER TABLE orders DROP COLUMN completed_at;
ALTER TABLE users DROP COLUMN is_active;
ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('client','master','mechanic','admin'));
