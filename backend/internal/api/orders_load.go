package api

import (
	"autoservice/backend/internal/core"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
)

const orderSelect = `SELECT o.id,o.appointment_id,a.client_id,u.name,u.email,u.phone,a.vehicle_id,
	v.brand||' '||v.model,v.license_plate,a.service_name,a.problem_description,a.starts_at,o.status,o.created_at
	FROM orders o JOIN appointments a ON a.id=o.appointment_id JOIN users u ON u.id=a.client_id
	JOIN vehicles v ON v.id=a.vehicle_id`

func scanOrder(row pgx.Row) (orderRecord, error) {
	var out orderRecord
	err := row.Scan(&out.ID, &out.AppointmentID, &out.ClientID, &out.ClientName, &out.ClientEmail, &out.ClientPhone,
		&out.VehicleID, &out.VehicleName, &out.LicensePlate, &out.ServiceName, &out.ProblemDescription,
		&out.AppointmentAt, &out.Status, &out.CreatedAt)
	out.Works = []workRecord{}
	out.Parts = []partRecord{}
	out.Attachments = []attachmentRecord{}
	return out, err
}

// Fetch each kind of child in one query for the entire page, rather than per order.
func (s *Server) loadOrderLines(c *gin.Context, items []orderRecord) error {
	if len(items) == 0 {
		return nil
	}
	ids := make([]int64, len(items))
	byID := make(map[int64]*orderRecord, len(items))
	for i := range items {
		ids[i] = items[i].ID
		byID[items[i].ID] = &items[i]
	}
	ctx := c.Request.Context()
	rows, err := s.DB.Query(ctx, `SELECT order_id,id,name,quantity,unit_price_cents,mechanic_id,status,is_base_service
		FROM order_jobs WHERE order_id=ANY($1::bigint[]) ORDER BY order_id,id`, ids)
	if err != nil {
		return err
	}
	for rows.Next() {
		var orderID, cents int64
		var w workRecord
		if err = rows.Scan(&orderID, &w.ID, &w.Name, &w.Quantity, &cents, &w.MechanicID, &w.Status, &w.IsBaseService); err != nil {
			break
		}
		w.UnitPrice = core.Money(cents)
		out := byID[orderID]
		out.Works = append(out.Works, w)
		out.WorksTotal += core.Money(int64(w.Quantity) * cents)
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		return err
	}
	rows, err = s.DB.Query(ctx, `SELECT order_id,id,name,quantity,unit_price_cents,inventory_part_id
		FROM order_parts WHERE order_id=ANY($1::bigint[]) ORDER BY order_id,id`, ids)
	if err != nil {
		return err
	}
	for rows.Next() {
		var orderID, cents int64
		var p partRecord
		if err = rows.Scan(&orderID, &p.ID, &p.Name, &p.Quantity, &cents, &p.InventoryPartID); err != nil {
			break
		}
		p.UnitPrice = core.Money(cents)
		out := byID[orderID]
		out.Parts = append(out.Parts, p)
		out.PartsTotal += core.Money(int64(p.Quantity) * cents)
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		return err
	}
	rows, err = s.DB.Query(ctx, `SELECT order_id,id,name,mime_type,size_bytes,uploaded_at
		FROM order_attachments WHERE order_id=ANY($1::bigint[]) ORDER BY order_id,id`, ids)
	if err != nil {
		return err
	}
	for rows.Next() {
		var orderID int64
		var a attachmentRecord
		if err = rows.Scan(&orderID, &a.ID, &a.Name, &a.MimeType, &a.Size, &a.UploadedAt); err != nil {
			break
		}
		out := byID[orderID]
		out.Attachments = append(out.Attachments, a)
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		return err
	}
	for i := range items {
		items[i].PreliminaryTotal = items[i].WorksTotal
		items[i].ActualTotal = items[i].WorksTotal + items[i].PartsTotal
	}
	return nil
}
