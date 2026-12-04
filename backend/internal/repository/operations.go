package repository

import (
	"autoservice/backend/internal/core"
	"context"
	"errors"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"time"
)

var ErrConflict = errors.New("operation conflicts with current state")

type Store struct{ DB *pgxpool.Pool }
type Part struct {
	ID        int64      `json:"id"`
	Name      string     `json:"name"`
	SKU       string     `json:"sku"`
	Quantity  int        `json:"quantity"`
	UnitPrice core.Money `json:"unitPrice"`
}
type Movement struct {
	ID        int64     `json:"id"`
	Quantity  int       `json:"quantity"`
	Note      string    `json:"note"`
	OrderID   *int64    `json:"orderId"`
	CreatedAt time.Time `json:"createdAt"`
}

func (s Store) Parts(ctx context.Context) ([]Part, error) {
	rows, err := s.DB.Query(ctx, "SELECT id,name,sku,quantity,unit_price_cents FROM inventory_parts ORDER BY name,id")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Part{}
	for rows.Next() {
		var p Part
		if err = rows.Scan(&p.ID, &p.Name, &p.SKU, &p.Quantity, &p.UnitPrice); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}
func (s Store) CreatePart(ctx context.Context, p Part) (Part, error) {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return p, err
	}
	defer tx.Rollback(ctx)
	err = tx.QueryRow(ctx, "INSERT INTO inventory_parts(name,sku,quantity,unit_price_cents) VALUES($1,$2,$3,$4) RETURNING id", p.Name, p.SKU, p.Quantity, p.UnitPrice.Cents()).Scan(&p.ID)
	if err != nil {
		return p, err
	}
	if p.Quantity > 0 {
		_, err = tx.Exec(ctx, "INSERT INTO inventory_movements(part_id,quantity,note) VALUES($1,$2,'Начальный остаток')", p.ID, p.Quantity)
		if err != nil {
			return p, err
		}
	}
	return p, tx.Commit(ctx)
}
func (s Store) AdjustPart(ctx context.Context, id int64, delta int, note string) (Part, error) {
	var p Part
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return p, err
	}
	defer tx.Rollback(ctx)
	err = tx.QueryRow(ctx, "SELECT id,name,sku,quantity,unit_price_cents FROM inventory_parts WHERE id=$1 FOR UPDATE", id).Scan(&p.ID, &p.Name, &p.SKU, &p.Quantity, &p.UnitPrice)
	if err != nil {
		return p, err
	}
	if p.Quantity+delta < 0 || p.Quantity+delta > 1000000000 {
		return p, ErrConflict
	}
	p.Quantity += delta
	if _, err = tx.Exec(ctx, "UPDATE inventory_parts SET quantity=$2 WHERE id=$1", id, p.Quantity); err != nil {
		return p, err
	}
	if _, err = tx.Exec(ctx, "INSERT INTO inventory_movements(part_id,quantity,note) VALUES($1,$2,$3)", id, delta, note); err != nil {
		return p, err
	}
	return p, tx.Commit(ctx)
}
func (s Store) Movements(ctx context.Context, id int64, limit, offset int) ([]Movement, error) {
	var exists bool
	if err := s.DB.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM inventory_parts WHERE id=$1)", id).Scan(&exists); err != nil {
		return nil, err
	}
	if !exists {
		return nil, pgx.ErrNoRows
	}
	rows, err := s.DB.Query(ctx, "SELECT id,quantity,note,order_id,created_at FROM inventory_movements WHERE part_id=$1 ORDER BY id DESC LIMIT $2 OFFSET $3", id, limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Movement{}
	for rows.Next() {
		var m Movement
		if err = rows.Scan(&m.ID, &m.Quantity, &m.Note, &m.OrderID, &m.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

type Notification struct {
	ID            int64      `json:"id"`
	AppointmentID int64      `json:"appointmentId"`
	OrderID       *int64     `json:"orderId"`
	Message       string     `json:"message"`
	CreatedAt     time.Time  `json:"createdAt"`
	ReadAt        *time.Time `json:"readAt"`
}

func (s Store) Notifications(ctx context.Context, user int64, limit, offset int) ([]Notification, error) {
	rows, err := s.DB.Query(ctx, "SELECT id,appointment_id,order_id,message,created_at,read_at FROM notifications WHERE user_id=$1 ORDER BY id DESC LIMIT $2 OFFSET $3", user, limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Notification{}
	for rows.Next() {
		var n Notification
		if err = rows.Scan(&n.ID, &n.AppointmentID, &n.OrderID, &n.Message, &n.CreatedAt, &n.ReadAt); err != nil {
			return nil, err
		}
		out = append(out, n)
	}
	return out, rows.Err()
}
func (s Store) ReadNotification(ctx context.Context, user, id int64) error {
	result, err := s.DB.Exec(ctx, "UPDATE notifications SET read_at=COALESCE(read_at,now()) WHERE id=$1 AND user_id=$2", id, user)
	if err == nil && result.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return err
}

type PopularService struct {
	ServiceID int64  `json:"serviceId"`
	Name      string `json:"name"`
	Orders    int    `json:"orders"`
}
type EmployeeLoad struct {
	ID         int64  `json:"id"`
	Name       string `json:"name"`
	Pending    int    `json:"pending"`
	InProgress int    `json:"inProgress"`
	Completed  int    `json:"completed"`
}
type Report struct {
	Appointments    int              `json:"appointments"`
	Orders          int              `json:"orders"`
	CompletedOrders int              `json:"completedOrders"`
	Revenue         core.Money       `json:"revenue"`
	PopularServices []PopularService `json:"popularServices"`
	Employees       []EmployeeLoad   `json:"employees"`
}

func (s Store) Report(ctx context.Context, from, to time.Time) (Report, error) {
	out := Report{PopularServices: []PopularService{}, Employees: []EmployeeLoad{}}
	// A single repeatable-read snapshot keeps all report sections consistent.
	tx, err := s.DB.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return out, err
	}
	defer tx.Rollback(ctx)
	err = tx.QueryRow(ctx, `SELECT (SELECT count(*) FROM appointments WHERE starts_at >= $1 AND starts_at < $2),
 (SELECT count(*) FROM orders WHERE created_at >= $1 AND created_at < $2),
 (SELECT count(*) FROM orders WHERE status='completed' AND completed_at >= $1 AND completed_at < $2),
 COALESCE((SELECT sum(amount) FROM (
 SELECT sum(j.quantity::bigint*j.unit_price_cents) amount FROM order_jobs j JOIN orders o ON o.id=j.order_id WHERE o.status='completed' AND o.completed_at >= $1 AND o.completed_at < $2
 UNION ALL SELECT sum(p.quantity::bigint*p.unit_price_cents) FROM order_parts p JOIN orders o ON o.id=p.order_id WHERE o.status='completed' AND o.completed_at >= $1 AND o.completed_at < $2) totals),0)::bigint`, from, to).Scan(&out.Appointments, &out.Orders, &out.CompletedOrders, &out.Revenue)
	if err != nil {
		return out, err
	}
	rows, err := tx.Query(ctx, `SELECT a.service_id,s.name,count(*) FROM orders o JOIN appointments a ON a.id=o.appointment_id JOIN services s ON s.id=a.service_id
 WHERE o.status<>'cancelled' AND o.created_at >= $1 AND o.created_at < $2 GROUP BY a.service_id,s.name ORDER BY count(*) DESC,a.service_id LIMIT 20`, from, to)
	if err != nil {
		return out, err
	}
	for rows.Next() {
		var p PopularService
		if err = rows.Scan(&p.ServiceID, &p.Name, &p.Orders); err != nil {
			break
		}
		out.PopularServices = append(out.PopularServices, p)
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		return out, err
	}
	rows, err = tx.Query(ctx, `SELECT u.id,u.name,count(j.id) FILTER(WHERE j.status='pending'),count(j.id) FILTER(WHERE j.status='in_progress'),count(j.id) FILTER(WHERE j.status='completed')
 FROM users u LEFT JOIN (order_jobs j JOIN orders o ON o.id=j.order_id AND o.status<>'cancelled' AND o.created_at >= $1 AND o.created_at < $2) ON j.mechanic_id=u.id
 WHERE u.role='mechanic' GROUP BY u.id,u.name ORDER BY u.name,u.id`, from, to)
	if err != nil {
		return out, err
	}
	for rows.Next() {
		var e EmployeeLoad
		if err = rows.Scan(&e.ID, &e.Name, &e.Pending, &e.InProgress, &e.Completed); err != nil {
			break
		}
		out.Employees = append(out.Employees, e)
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		return out, err
	}
	return out, tx.Commit(ctx)
}
