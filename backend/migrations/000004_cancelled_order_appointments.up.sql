-- Repair appointments left active by the old order cancellation handler.
UPDATE appointments a
SET status = 'cancelled'
WHERE a.status <> 'cancelled'
  AND EXISTS (SELECT 1 FROM orders o WHERE o.appointment_id = a.id AND o.status = 'cancelled');
