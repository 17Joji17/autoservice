package api

import (
	"errors"
	"net/http"
	"net/mail"
	"regexp"
	"strconv"
	"strings"
	"time"

	"autoservice/backend/internal/core"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"
)

var phonePattern = regexp.MustCompile(`^[+0-9()\s-]+$`)

type userRecord struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	Email    string `json:"email"`
	Phone    string `json:"phone"`
	Role     string `json:"role"`
	IsActive bool   `json:"isActive"`
}
type accountInput struct {
	Name     string `json:"name"`
	Email    string `json:"email"`
	Phone    string `json:"phone"`
	Password string `json:"password"`
	Role     string `json:"role"`
}

func validAccount(in accountInput) bool {
	in.Name = strings.TrimSpace(in.Name)
	in.Email = strings.TrimSpace(in.Email)
	address, err := mail.ParseAddress(in.Email)
	digits := regexp.MustCompile(`\D`).ReplaceAllString(in.Phone, "")
	return len([]rune(in.Name)) >= 2 && len([]rune(in.Name)) <= 100 && err == nil && address.Address == in.Email && len(in.Email) <= 254 && core.ValidPassword(in.Password) && phonePattern.MatchString(in.Phone) && len(digits) >= 10 && len(digits) <= 15
}

func (s *Server) createUser(c *gin.Context, in accountInput, assignedRole string) {
	if !validAccount(in) {
		fail(c, 422, "validation_error", "Invalid name, email, phone or password")
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(in.Password), bcrypt.DefaultCost)
	if err != nil {
		dbFail(c, err)
		return
	}
	var u userRecord
	err = s.DB.QueryRow(c.Request.Context(), `INSERT INTO users(name,email,phone,password_hash,role)
		VALUES($1,$2,$3,$4,$5) RETURNING id,name,email,phone,role,is_active`, strings.TrimSpace(in.Name), strings.ToLower(strings.TrimSpace(in.Email)), strings.TrimSpace(in.Phone), string(hash), assignedRole).
		Scan(&u.ID, &u.Name, &u.Email, &u.Phone, &u.Role, &u.IsActive)
	if err != nil {
		dbFail(c, err)
		return
	}
	c.JSON(http.StatusCreated, u)
}

func (s *Server) register(c *gin.Context) {
	var in accountInput
	if err := c.ShouldBindJSON(&in); err != nil {
		badJSON(c, err)
		return
	}
	s.createUser(c, in, "client")
}

func (s *Server) login(c *gin.Context) {
	var in struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		badJSON(c, err)
		return
	}
	var u userRecord
	var hash string
	err := s.DB.QueryRow(c.Request.Context(), "SELECT id,name,email,phone,role,is_active,password_hash FROM users WHERE lower(email)=lower($1) AND is_active", strings.TrimSpace(in.Email)).
		Scan(&u.ID, &u.Name, &u.Email, &u.Phone, &u.Role, &u.IsActive, &hash)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		dbFail(c, err)
		return
	}
	if err != nil || bcrypt.CompareHashAndPassword([]byte(hash), []byte(in.Password)) != nil {
		fail(c, 401, "invalid_credentials", "Invalid credentials")
		return
	}
	claims := jwt.RegisteredClaims{Subject: strconv.FormatInt(u.ID, 10), ExpiresAt: jwt.NewNumericDate(time.Now().Add(8 * time.Hour)), IssuedAt: jwt.NewNumericDate(time.Now()), Issuer: "autoservice"}
	token, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(s.JWTSecret)
	if err != nil {
		dbFail(c, err)
		return
	}
	c.JSON(200, gin.H{"accessToken": token, "tokenType": "Bearer", "user": u})
}

func (s *Server) me(c *gin.Context) {
	var u userRecord
	err := s.DB.QueryRow(c.Request.Context(), "SELECT id,name,email,phone,role,is_active FROM users WHERE id=$1", userID(c)).Scan(&u.ID, &u.Name, &u.Email, &u.Phone, &u.Role, &u.IsActive)
	if err != nil {
		dbFail(c, err)
		return
	}
	c.JSON(200, u)
}

func (s *Server) updateMe(c *gin.Context) {
	var in struct {
		Name  string `json:"name"`
		Email string `json:"email"`
		Phone string `json:"phone"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		badJSON(c, err)
		return
	}
	if !validAccount(accountInput{Name: in.Name, Email: in.Email, Phone: in.Phone, Password: "12345678"}) {
		fail(c, 422, "validation_error", "Invalid profile data")
		return
	}
	var u userRecord
	err := s.DB.QueryRow(c.Request.Context(), "UPDATE users SET name=$2,email=$3,phone=$4 WHERE id=$1 RETURNING id,name,email,phone,role,is_active", userID(c), strings.TrimSpace(in.Name), strings.ToLower(strings.TrimSpace(in.Email)), strings.TrimSpace(in.Phone)).Scan(&u.ID, &u.Name, &u.Email, &u.Phone, &u.Role, &u.IsActive)
	if err != nil {
		dbFail(c, err)
		return
	}
	c.JSON(200, u)
}

func (s *Server) staff(c *gin.Context) {
	if !require(c, "master", "admin") {
		return
	}
	requestedRole := c.Query("role")
	if requestedRole != "" && requestedRole != "mechanic" && requestedRole != "master" && requestedRole != "admin" && requestedRole != "manager" {
		fail(c, 400, "invalid_role", "Invalid staff role")
		return
	}
	rows, err := s.DB.Query(c.Request.Context(), "SELECT id,name,email,phone,role,is_active FROM users WHERE role <> 'client' AND ($1='' OR (role=$1 AND is_active)) ORDER BY name", requestedRole)
	if err != nil {
		dbFail(c, err)
		return
	}
	defer rows.Close()
	staff := []userRecord{}
	for rows.Next() {
		var u userRecord
		if err := rows.Scan(&u.ID, &u.Name, &u.Email, &u.Phone, &u.Role, &u.IsActive); err != nil {
			dbFail(c, err)
			return
		}
		staff = append(staff, u)
	}
	if rows.Err() != nil {
		dbFail(c, rows.Err())
		return
	}
	c.JSON(200, staff)
}

func (s *Server) createStaff(c *gin.Context) {
	if !require(c, "admin") {
		return
	}
	var in accountInput
	if err := c.ShouldBindJSON(&in); err != nil {
		badJSON(c, err)
		return
	}
	if in.Role != "master" && in.Role != "mechanic" && in.Role != "admin" && in.Role != "manager" {
		fail(c, 422, "invalid_role", "Staff role required")
		return
	}
	s.createUser(c, in, in.Role)
}
