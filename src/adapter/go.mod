module vade.dev/adapter

go 1.26

toolchain go1.26.5

replace vade.dev/core => ../core

require (
	github.com/google/uuid v1.6.0
	github.com/open-spaced-repetition/go-fsrs/v4 v4.0.0
	gorm.io/driver/postgres v1.5.11
	gorm.io/gorm v1.25.12
	vade.dev/core v0.0.0-00010101000000-000000000000
)

require (
	github.com/golang-jwt/jwt/v4 v4.5.2
	github.com/jackc/pgpassfile v1.0.0 // indirect
	github.com/jackc/pgservicefile v0.0.0-20240606120523-5a60cdf6a761 // indirect
	github.com/jackc/pgx/v5 v5.9.2 // indirect
	github.com/jackc/puddle/v2 v2.2.2 // indirect
	github.com/jinzhu/inflection v1.0.0 // indirect
	github.com/jinzhu/now v1.1.5 // indirect
	golang.org/x/crypto v0.53.0
	golang.org/x/sync v0.21.0 // indirect
	golang.org/x/text v0.39.0 // indirect
)
