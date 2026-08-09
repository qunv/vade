DATABASE_URL ?= postgresql://vade:12345678@127.0.0.1:55432/vade?sslmode=disable

tidy:
	cd src/core && go mod tidy
	cd src/adapter && go mod tidy
	cd src/public && go mod tidy

run-public:
	cd src/public && go run .

db-up:
	docker compose up -d postgres

db-down:
	docker compose down

db-init:
	psql -X -v ON_ERROR_STOP=1 "$(DATABASE_URL)" -f src/migrations/auth/000001_init.up.sql
	psql -X -v ON_ERROR_STOP=1 "$(DATABASE_URL)" -f src/migrations/vocab/000001_init.up.sql

migrate-up:
	psql -X -v ON_ERROR_STOP=1 "$(DATABASE_URL)" -f src/migrations/vocab/000001_init.up.sql

migrate-down:
	psql -X -v ON_ERROR_STOP=1 "$(DATABASE_URL)" -f src/migrations/vocab/000001_init.down.sql

test-core:
	cd src/core && go test ./vocab/... && go vet ./vocab/...

test-adapter:
	cd src/adapter && go test ./pg/vocab ./srs/fsrs && go vet ./pg/vocab ./srs/fsrs

test-public:
	cd src/public && go test ./... && go vet ./...

test-extension:
	bash scripts/test-chrome-extension.sh

test:
	$(MAKE) test-core
	$(MAKE) test-adapter
	$(MAKE) test-public
	$(MAKE) test-extension

test-release-runtime:
	bash scripts/test-release-runtime.sh

test-db:
	bash scripts/test-vocab-migrations.sh
	bash scripts/test-vocab-capture.sh
	bash scripts/test-vocab-review.sh
	bash scripts/test-vocab-reminders.sh
	bash scripts/test-vocab-pgmodeler.sh

test-release-resilience:
	VADE_CHROME_RUNTIME_SCRIPT=test:resilience bash scripts/test-release-runtime.sh
