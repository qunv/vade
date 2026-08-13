-include .env.local

# .env.local stays dotenv-style; export runtime settings from Make to child processes.
export DATABASE_URL
export VADE_SSO_EXTENSION_IDS VADE_SSO_ATTEMPT_TTL_MINUTES VADE_SSO_EXCHANGE_TTL_MINUTES
export VADE_GOOGLE_CLIENT_ID VADE_GOOGLE_CLIENT_SECRET VADE_GOOGLE_CALLBACK_URL
export VADE_GOOGLE_AUTHORIZATION_URL VADE_GOOGLE_TOKEN_URL VADE_GOOGLE_JWKS_URL
export VADE_APPLE_CLIENT_ID VADE_APPLE_TEAM_ID VADE_APPLE_KEY_ID VADE_APPLE_PRIVATE_KEY VADE_APPLE_CALLBACK_URL
export VADE_APPLE_AUTHORIZATION_URL VADE_APPLE_TOKEN_URL VADE_APPLE_JWKS_URL

DATABASE_URL ?= postgresql://vade:12345678@127.0.0.1:55432/vade?sslmode=disable

tidy:
	cd src/core && go mod tidy
	cd src/adapter && go mod tidy
	cd src/public && go mod tidy

run-public:
	@cd src/public && DATABASE_URL="$(DATABASE_URL)" go run ./cmd/api

db-up:
	docker compose up -d postgres

db-down:
	docker compose down

db-init:
	@cd src/public && DATABASE_URL="$(DATABASE_URL)" go run ./cmd/migrate -root ../migrations -scopes auth,vocab

migrate-up:
	@cd src/public && DATABASE_URL="$(DATABASE_URL)" go run ./cmd/migrate -root ../migrations -scopes auth,vocab

migrate-baseline:
	@cd src/public && DATABASE_URL="$(DATABASE_URL)" go run ./cmd/migrate -root ../migrations -scopes auth,vocab -baseline

migrate-down:
	@echo "migrate-down is intentionally disabled: production migrations are forward-only; use disposable DB tests for down scripts" >&2
	@exit 1

test-core:
	cd src/core && go test ./vocab/... && go vet ./vocab/...

test-adapter:
	cd src/adapter && go test ./enrich/free ./pg/vocab ./srs/fsrs && go vet ./enrich/free ./pg/vocab ./srs/fsrs

test-public:
	cd src/public && go test ./... && go vet ./...

test-extension:
	bash scripts/test-chrome-extension.sh

test-security:
	bash scripts/test-security-static.sh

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
	bash scripts/test-vocab-mvp-e2e.sh
	bash scripts/test-vocab-pgmodeler.sh
	bash scripts/test-vocab-backup-restore.sh

test-release-resilience:
	VADE_CHROME_RUNTIME_SCRIPT=test:resilience bash scripts/test-release-runtime.sh

test-release-package:
	bash scripts/test-release-package.sh

test-container:
	bash scripts/test-container-artifact.sh

test-release:
	$(MAKE) test
	$(MAKE) test-security
	$(MAKE) test-db
	$(MAKE) test-release-runtime
	$(MAKE) test-release-resilience
	$(MAKE) test-release-package
	$(MAKE) test-container

release:
	@test -n "$(VADE_RELEASE_API_URL)" || { echo "VADE_RELEASE_API_URL=https://api.example.com is required" >&2; exit 1; }
	python3 scripts/build-release.py --api-url "$(VADE_RELEASE_API_URL)" $(if $(VADE_RELEASE_VERSION),--version "$(VADE_RELEASE_VERSION)",)
