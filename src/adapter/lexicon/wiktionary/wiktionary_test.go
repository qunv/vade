package wiktionary

import (
	"strings"
	"testing"

	"vade.dev/core/vocab/lexicon"
)

func headwords(entries []lexicon.Entry) map[string]bool {
	out := map[string]bool{}
	for _, entry := range entries {
		out[entry.Headword+"/"+entry.PartOfSpeech] = true
	}
	return out
}

func TestEmbeddedLexiconResolvesTermsAndInflections(t *testing.T) {
	l := New()
	if err := l.Load(); err != nil {
		t.Fatal(err)
	}
	for term, want := range map[string]string{
		"bank":           "bank/noun",
		"Content":        "content/noun",  // case-insensitive
		"went":           "go/verb",       // irregular, from the forms file
		"creatures":      "creature/noun", // regular suffix rule
		"giving up":      "give up/verb",  // multiword: first word lemmatized
		"turned out":     "turn out/verb",
		"interest rates": "interest rate/noun", // multiword: last word lemmatized
		"supply chains":  "supply chain/noun",
		"outlook":        "outlook/noun",
		"potentially":    "potential/noun", // only senses were "Xem potential": redirected by the builder
	} {
		if got := headwords(l.Lookup(term)); !got[want] {
			t.Errorf("Lookup(%q) = %v, want %s", term, got, want)
		}
	}
	for _, entry := range l.Lookup("ceasefire") {
		for _, sense := range entry.Senses {
			if strings.HasPrefix(sense.Meaning, "xem ") {
				t.Errorf("cross-reference kept as a meaning: %+v", sense)
			}
		}
	}
	if got := l.Lookup("zzqxv-not-a-word"); got != nil {
		t.Errorf("unknown term = %v", got)
	}
}

func TestEmbeddedLexiconCarriesSensesAndBridges(t *testing.T) {
	var bank lexicon.Entry
	for _, entry := range New().Lookup("bank") {
		if entry.PartOfSpeech == "noun" {
			bank = entry
		}
	}
	if len(bank.Senses) == 0 || len(bank.Bridges) == 0 {
		t.Fatalf("bank/noun has %d senses and %d bridges", len(bank.Senses), len(bank.Bridges))
	}
	aligned, ok := lexicon.NewAligner([]lexicon.Entry{bank}).Align("An institution where one can place and borrow money and take care of financial affairs.", "noun")
	if !ok || aligned.Meaning != "nhà ngân hàng" {
		t.Fatalf("bank institution sense = %+v ok=%v", aligned, ok)
	}
}
