package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"autoservice/backend/internal/api"
	"autoservice/backend/internal/core"
	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/golang-migrate/migrate/v4"
	_ "github.com/golang-migrate/migrate/v4/database/postgres"
	_ "github.com/golang-migrate/migrate/v4/source/file"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
)

func required(name string) string {
	value := os.Getenv(name)
	if value == "" {
		log.Fatalf("%s is required", name)
	}
	return value
}

func main() {
	ctx := context.Background()
	databaseURL := required("DATABASE_URL")
	secret := required("JWT_SECRET")
	if len(secret) < 32 {
		log.Fatal("JWT_SECRET must be at least 32 characters")
	}
	migrationsPath := os.Getenv("MIGRATIONS_PATH")
	if migrationsPath == "" {
		migrationsPath = "./migrations"
	}
	m, err := migrate.New("file://"+migrationsPath, databaseURL)
	if err != nil {
		log.Fatal("migration setup: ", err)
	}
	if err = m.Up(); err != nil && !errors.Is(err, migrate.ErrNoChange) {
		log.Fatal("migrations: ", err)
	}
	_, _ = m.Close()
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		log.Fatal("postgres pool: ", err)
	}
	defer pool.Close()
	if err = pool.Ping(ctx); err != nil {
		log.Fatal("postgres connection: ", err)
	}
	if email := strings.TrimSpace(os.Getenv("BOOTSTRAP_ADMIN_EMAIL")); email != "" {
		password := required("BOOTSTRAP_ADMIN_PASSWORD")
		if !core.ValidPassword(password) {
			log.Fatal("BOOTSTRAP_ADMIN_PASSWORD must contain at least 8 Unicode characters and at most 72 UTF-8 bytes")
		}
		hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
		if err != nil {
			log.Fatal(err)
		}
		result, err := pool.Exec(ctx, "INSERT INTO users(name,email,phone,password_hash,role) VALUES('Administrator',$1,'',$2,'admin') ON CONFLICT DO NOTHING", email, string(hash))
		if err != nil {
			log.Fatal("bootstrap admin: ", err)
		}
		if result.RowsAffected() == 0 {
			var existingRole string
			if err := pool.QueryRow(ctx, "SELECT role FROM users WHERE lower(email)=lower($1)", email).Scan(&existingRole); err != nil {
				log.Fatal("bootstrap admin lookup: ", err)
			}
			if existingRole != "admin" {
				log.Fatal("BOOTSTRAP_ADMIN_EMAIL already belongs to a non-admin account")
			}
		}
	}
	var store *s3.Client
	bucket := os.Getenv("S3_BUCKET")
	if bucket != "" {
		region := os.Getenv("S3_REGION")
		if region == "" {
			region = "us-east-1"
		}
		options := []func(*config.LoadOptions) error{config.WithRegion(region)}
		if access, secretKey := os.Getenv("S3_ACCESS_KEY"), os.Getenv("S3_SECRET_KEY"); access != "" && secretKey != "" {
			options = append(options, config.WithCredentialsProvider(credentials.NewStaticCredentialsProvider(access, secretKey, "")))
		}
		cfg, err := config.LoadDefaultConfig(ctx, options...)
		if err != nil {
			log.Fatal("S3 config: ", err)
		}
		store = s3.NewFromConfig(cfg, func(o *s3.Options) {
			if endpoint := os.Getenv("S3_ENDPOINT"); endpoint != "" {
				o.BaseEndpoint = aws.String(endpoint)
				o.UsePathStyle = true
			}
		})
		// Local object stores may need a few seconds after container startup.
		for attempt := 0; attempt < 20; attempt++ {
			_, err = store.HeadBucket(ctx, &s3.HeadBucketInput{Bucket: aws.String(bucket)})
			if err == nil {
				break
			}
			_, err = store.CreateBucket(ctx, &s3.CreateBucketInput{Bucket: aws.String(bucket)})
			if err == nil {
				break
			}
			time.Sleep(time.Second)
		}
		if err != nil {
			log.Fatal("S3 bucket: ", err)
		}
	}
	location, err := time.LoadLocation("Europe/Moscow")
	if err != nil {
		log.Fatal(err)
	}
	server := &api.Server{DB: pool, S3: store, Bucket: bucket, JWTSecret: []byte(secret), Location: location, AllowedOrigin: os.Getenv("CORS_ORIGIN")}
	addr := os.Getenv("HTTP_ADDR")
	if addr == "" {
		addr = ":8080"
	}
	httpServer := &http.Server{Addr: addr, Handler: server.Router(), ReadHeaderTimeout: 10 * time.Second, ReadTimeout: 30 * time.Second, WriteTimeout: 60 * time.Second, IdleTimeout: 60 * time.Second}
	log.Printf("autoservice API listening on %s", addr)
	log.Fatal(httpServer.ListenAndServe())
}
