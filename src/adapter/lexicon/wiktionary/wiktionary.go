// Package wiktionary serves Vade's embedded offline English -> Vietnamese
// lexicon (built by scripts/build-en-vi-lexicon.py; sources and licence in
// data/NOTICE.md). Rows stay as raw JSON lines and are decoded per lookup, so
// the resident cost is roughly the uncompressed file (~20 MB).
package wiktionary

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"embed"
	"encoding/json"
	"fmt"
	"io"
	"strings"
	"sync"

	"vade.dev/core/vocab/lexicon"
)

//go:embed data/en-vi.lexicon.jsonl.gz data/en-vi.forms.tsv.gz
var data embed.FS

const (
	lexiconPath = "data/en-vi.lexicon.jsonl.gz"
	formsPath   = "data/en-vi.forms.tsv.gz"
)

type Lexicon struct {
	once  sync.Once
	err   error
	rows  map[string][][]byte
	forms map[string][]string
}

func New() *Lexicon { return &Lexicon{} }

var _ lexicon.Lookup = (*Lexicon)(nil)

// Load decodes the embedded files once. Lookup calls it lazily; calling it at
// startup moves the ~0.3 s cost off the first request.
func (l *Lexicon) Load() error {
	l.once.Do(func() { l.err = l.load() })
	return l.err
}

func (l *Lexicon) load() error {
	rows := make(map[string][][]byte, 110_000)
	if err := readGzipLines(lexiconPath, func(line []byte) error {
		var key struct {
			W string `json:"w"`
		}
		if err := json.Unmarshal(line, &key); err != nil || key.W == "" {
			return fmt.Errorf("invalid lexicon row: %w", err)
		}
		rows[key.W] = append(rows[key.W], append([]byte(nil), line...))
		return nil
	}); err != nil {
		return err
	}
	forms := make(map[string][]string, 42_000)
	if err := readGzipLines(formsPath, func(line []byte) error {
		form, lemmas, ok := strings.Cut(string(line), "\t")
		if !ok || form == "" || lemmas == "" {
			return fmt.Errorf("invalid forms row %q", line)
		}
		forms[form] = strings.Split(lemmas, ",")
		return nil
	}); err != nil {
		return err
	}
	l.rows, l.forms = rows, forms
	return nil
}

func readGzipLines(path string, fn func([]byte) error) error {
	compressed, err := data.ReadFile(path)
	if err != nil {
		return err
	}
	reader, err := gzip.NewReader(bytes.NewReader(compressed))
	if err != nil {
		return err
	}
	defer reader.Close()
	scanner := bufio.NewScanner(reader)
	scanner.Buffer(make([]byte, 0, 64*1024), 1<<20)
	for scanner.Scan() {
		if len(scanner.Bytes()) == 0 {
			continue
		}
		if err := fn(scanner.Bytes()); err != nil {
			return err
		}
	}
	if err := scanner.Err(); err != nil && err != io.EOF {
		return err
	}
	return nil
}

// Lookup returns the entries for term, or for its lemma when term is an
// inflection (irregular forms from the data, then the regular suffix rules).
// For a multiword term the first word is lemmatized ("giving up" -> "give up"),
// then the last one, which is where compound nouns inflect
// ("interest rates" -> "interest rate").
func (l *Lexicon) Lookup(term string) []lexicon.Entry {
	if l.Load() != nil {
		return nil
	}
	key := lexicon.NormalizeTerm(term)
	if key == "" {
		return nil
	}
	if entries := l.decode(key); entries != nil {
		return entries
	}
	first, rest, multiword := strings.Cut(key, " ")
	for _, lemma := range l.lemmas(first) {
		candidate := lemma
		if multiword {
			candidate = lemma + " " + rest
		}
		if entries := l.decode(candidate); entries != nil {
			return entries
		}
	}
	if multiword {
		head, last := key[:strings.LastIndex(key, " ")], key[strings.LastIndex(key, " ")+1:]
		for _, lemma := range l.lemmas(last) {
			if entries := l.decode(head + " " + lemma); entries != nil {
				return entries
			}
		}
	}
	return nil
}

func (l *Lexicon) lemmas(word string) []string {
	out := append([]string(nil), l.forms[word]...)
	return append(out, lexicon.RegularLemmas(word)...)
}

type rawRow struct {
	W string `json:"w"`
	P string `json:"p"`
	S []struct {
		M string `json:"m"`
		G string `json:"g"`
		X []struct {
			EN string `json:"en"`
			VI string `json:"vi"`
		} `json:"x"`
	} `json:"s"`
	TR []struct {
		G string   `json:"g"`
		V []string `json:"v"`
	} `json:"tr"`
}

func (l *Lexicon) decode(key string) []lexicon.Entry {
	lines := l.rows[key]
	if len(lines) == 0 {
		return nil
	}
	entries := make([]lexicon.Entry, 0, len(lines))
	for _, line := range lines {
		var row rawRow
		if json.Unmarshal(line, &row) != nil {
			continue
		}
		entry := lexicon.Entry{Headword: row.W, PartOfSpeech: row.P}
		for _, sense := range row.S {
			out := lexicon.Sense{Meaning: sense.M, Gloss: sense.G}
			for _, example := range sense.X {
				out.Examples = append(out.Examples, lexicon.Example{English: example.EN, Vietnamese: example.VI})
			}
			entry.Senses = append(entry.Senses, out)
		}
		for _, bridge := range row.TR {
			entry.Bridges = append(entry.Bridges, lexicon.Bridge{Gloss: bridge.G, Words: bridge.V})
		}
		entries = append(entries, entry)
	}
	return entries
}
