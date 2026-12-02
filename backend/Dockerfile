FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -o /autoservice ./cmd/api

FROM alpine:3.21
RUN apk add --no-cache ca-certificates tzdata
WORKDIR /app
COPY --from=build /autoservice /usr/local/bin/autoservice
COPY migrations /app/migrations
EXPOSE 8080
CMD ["autoservice"]
