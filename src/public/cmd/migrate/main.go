package main

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"flag"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"
)

var migrationNamePattern = regexp.MustCompile(`^(\d{6})_(.+)\.up\.sql$`)

type migration struct {
	Scope    string
	Version  string
	Name     string
	Path     string
	SQL      string
	Checksum string
}

type options struct {
	DatabaseURL string
	Root        string
	Scopes      []string
	Baseline    bool
}

func main() {
	var root, scopes string
	var baseline bool
	flag.StringVar(&root, "root", "../migrations", "migration root containing scope directories")
	flag.StringVar(&scopes, "scopes", "auth,vocab,reading,reading", "comma-separated migration scopes")
	flag.BoolVar(&baseline, "baseline", false, "record existing migrations without executing them")
	flag.Parse()

	databaseURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if databaseURL == "" {
		log.Fatal("DATABASE_URL is required")
	}
	selectedScopes, err := parseScopes(scopes)
	if err != nil {
		log.Fatal(err)
	}
	if err := run(context.Background(), options{DatabaseURL: databaseURL, Root: root, Scopes: selectedScopes, Baseline: baseline}); err != nil {
		log.Fatal(err)
	}
}

func run(ctx context.Context, opts options) error {
	migrations, err := discoverMigrations(opts.Root, opts.Scopes)
	if err != nil {
		return err
	}
	if len(migrations) == 0 {
		return errors.New("no migrations found")
	}

	db, err := sql.Open("pgx", opts.DatabaseURL)
	if err != nil {
		return fmt.Errorf("open database: %w", err)
	}
	defer db.Close()
	if err := db.PingContext(ctx); err != nil {
		return fmt.Errorf("ping database: %w", err)
	}

	conn, err := db.Conn(ctx)
	if err != nil {
		return fmt.Errorf("reserve migration connection: %w", err)
	}
	defer conn.Close()
	if _, err := conn.ExecContext(ctx, `SELECT pg_advisory_lock(hashtextextended('vade:migrations:' || current_database(), 0))`); err != nil {
		return fmt.Errorf("acquire migration lock: %w", err)
	}
	defer func() {
		_, _ = conn.ExecContext(context.Background(), `SELECT pg_advisory_unlock(hashtextextended('vade:migrations:' || current_database(), 0))`)
	}()

	if err := ensureLedger(ctx, conn); err != nil {
		return err
	}

	mode := "apply"
	if opts.Baseline {
		mode = "baseline"
	}
	log.Printf("migration lock acquired mode=%s count=%d", mode, len(migrations))
	for _, item := range migrations {
		if err := applyOne(ctx, conn, item, opts.Baseline); err != nil {
			return err
		}
	}
	return nil
}

func ensureLedger(ctx context.Context, conn *sql.Conn) error {
	_, err := conn.ExecContext(ctx, `
		CREATE TABLE IF NOT EXISTS public.vade_schema_migrations (
			scope text NOT NULL,
			version varchar(32) NOT NULL,
			name text NOT NULL,
			checksum char(64) NOT NULL,
			applied_at timestamptz NOT NULL DEFAULT now(),
			execution_ms bigint NOT NULL DEFAULT 0,
			PRIMARY KEY (scope, version)
		)`)
	if err != nil {
		return fmt.Errorf("ensure migration ledger: %w", err)
	}
	return nil
}

func applyOne(ctx context.Context, conn *sql.Conn, item migration, baseline bool) error {
	var checksum, name string
	err := conn.QueryRowContext(ctx, `SELECT checksum, name FROM public.vade_schema_migrations WHERE scope=$1 AND version=$2`, item.Scope, item.Version).Scan(&checksum, &name)
	if err == nil {
		if checksum != item.Checksum {
			return fmt.Errorf("migration checksum mismatch %s/%s: ledger=%s file=%s", item.Scope, item.Version, checksum, item.Checksum)
		}
		log.Printf("migration skip scope=%s version=%s name=%s", item.Scope, item.Version, name)
		return nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return fmt.Errorf("read migration ledger %s/%s: %w", item.Scope, item.Version, err)
	}

	started := time.Now()
	tx, err := conn.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin migration %s/%s: %w", item.Scope, item.Version, err)
	}
	defer tx.Rollback()

	// Re-check inside the transaction while the session-level advisory lock is held.
	var txChecksum string
	err = tx.QueryRowContext(ctx, `SELECT checksum FROM public.vade_schema_migrations WHERE scope=$1 AND version=$2`, item.Scope, item.Version).Scan(&txChecksum)
	if err == nil {
		if txChecksum != item.Checksum {
			return fmt.Errorf("migration checksum mismatch %s/%s: ledger=%s file=%s", item.Scope, item.Version, txChecksum, item.Checksum)
		}
		return tx.Commit()
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return fmt.Errorf("recheck migration ledger %s/%s: %w", item.Scope, item.Version, err)
	}

	if !baseline {
		if _, err := tx.ExecContext(ctx, item.SQL); err != nil {
			return fmt.Errorf("execute migration %s/%s %s: %w", item.Scope, item.Version, item.Name, err)
		}
	}
	executionMS := time.Since(started).Milliseconds()
	if _, err := tx.ExecContext(ctx, `INSERT INTO public.vade_schema_migrations(scope,version,name,checksum,execution_ms) VALUES($1,$2,$3,$4,$5)`, item.Scope, item.Version, item.Name, item.Checksum, executionMS); err != nil {
		return fmt.Errorf("record migration %s/%s: %w", item.Scope, item.Version, err)
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit migration %s/%s: %w", item.Scope, item.Version, err)
	}
	log.Printf("migration %s scope=%s version=%s name=%s execution_ms=%d", map[bool]string{true: "baselined", false: "applied"}[baseline], item.Scope, item.Version, item.Name, executionMS)
	return nil
}

func parseScopes(raw string) ([]string, error) {
	seen := map[string]struct{}{}
	var out []string
	for _, part := range strings.Split(raw, ",") {
		scope := strings.TrimSpace(part)
		if scope == "" {
			continue
		}
		if strings.ContainsAny(scope, `/\\.`) {
			return nil, fmt.Errorf("invalid migration scope %q", scope)
		}
		if _, ok := seen[scope]; ok {
			continue
		}
		seen[scope] = struct{}{}
		out = append(out, scope)
	}
	if len(out) == 0 {
		return nil, errors.New("at least one migration scope is required")
	}
	return out, nil
}

func discoverMigrations(root string, scopes []string) ([]migration, error) {
	migrationRoot, err := os.OpenRoot(root)
	if err != nil {
		return nil, fmt.Errorf("open migration root: %w", err)
	}
	defer migrationRoot.Close()
	var out []migration
	for _, scope := range scopes {
		directory, err := migrationRoot.Open(scope)
		if err != nil {
			return nil, fmt.Errorf("open migration scope %s: %w", scope, err)
		}
		entries, err := directory.ReadDir(-1)
		_ = directory.Close()
		if err != nil {
			return nil, fmt.Errorf("read migration scope %s: %w", scope, err)
		}
		versions := map[string]string{}
		for _, entry := range entries {
			if entry.IsDir() {
				continue
			}
			matches := migrationNamePattern.FindStringSubmatch(entry.Name())
			if matches == nil {
				continue
			}
			version, name := matches[1], matches[2]
			if previous, exists := versions[version]; exists {
				return nil, fmt.Errorf("duplicate migration version %s/%s: %s and %s", scope, version, previous, entry.Name())
			}
			versions[version] = entry.Name()
			relativePath := filepath.Join(scope, entry.Name())
			body, err := migrationRoot.ReadFile(relativePath)
			if err != nil {
				return nil, fmt.Errorf("read migration %s: %w", relativePath, err)
			}
			sum := sha256.Sum256(body)
			out = append(out, migration{Scope: scope, Version: version, Name: name, Path: filepath.Join(root, relativePath), SQL: string(body), Checksum: hex.EncodeToString(sum[:])})
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Scope != out[j].Scope {
			return out[i].Scope < out[j].Scope
		}
		return out[i].Version < out[j].Version
	})
	return out, nil
}
