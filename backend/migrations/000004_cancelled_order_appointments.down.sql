-- Data repair is preserved on downgrade: reopening cancelled appointments would
-- reoccupy released slots and may conflict with subsequent bookings.
SELECT 1;
