package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestParseScopesNormalizesAndDeduplicates(t *testing.T) {
	got, err := parseScopes(" vocab,auth,vocab ")
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || got[0] != "vocab" || got[1] != "auth" {
		t.Fatalf("scopes=%v", got)
	}
}

func TestDiscoverMigrationsOrdersVersionsAndHashesContent(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, "vocab")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "000002_second.up.sql"), []byte("SELECT 2;\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "000001_first.up.sql"), []byte("SELECT 1;\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "000001_first.down.sql"), []byte("SELECT -1;\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	got, err := discoverMigrations(root, []string{"vocab"})
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || got[0].Version != "000001" || got[1].Version != "000002" {
		t.Fatalf("migrations=%+v", got)
	}
	if got[0].Checksum == "" || got[0].Checksum == got[1].Checksum {
		t.Fatalf("unexpected checksums: %+v", got)
	}
}

func TestDiscoverMigrationsRejectsDuplicateVersion(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, "vocab")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"000001_first.up.sql", "000001_other.up.sql"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("SELECT 1;"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := discoverMigrations(root, []string{"vocab"}); err == nil {
		t.Fatal("expected duplicate migration version error")
	}
}
