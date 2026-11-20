package lexicon

import (
	"reflect"
	"slices"
	"testing"
)

// The same vectors are in scripts/test_build_en_vi_lexicon.py: the builder
// omits every form these rules derive, so the two sides must agree.
func TestRegularLemmasMatchBuilderContract(t *testing.T) {
	for form, lemma := range map[string]string{
		"creatures": "creature", "boxes": "box", "studies": "study", "studied": "study",
		"declined": "decline", "stopped": "stop", "walked": "walk", "making": "make",
		"running": "run", "bigger": "big", "happiest": "happy",
	} {
		if !slices.Contains(RegularLemmas(form), lemma) {
			t.Errorf("%s: %v does not contain %s", form, RegularLemmas(form), lemma)
		}
	}
	for form, lemma := range map[string]string{"went": "go", "children": "child", "mice": "mouse", "bought": "buy"} {
		if slices.Contains(RegularLemmas(form), lemma) {
			t.Errorf("%s: irregular lemma %s must come from the forms file", form, lemma)
		}
	}
}

func bankEntries() []Entry {
	return []Entry{{
		Headword: "bank", PartOfSpeech: "noun",
		Senses: []Sense{
			{Meaning: "đê", Gloss: "Đê, gờ, ụ (đất, đá)."},
			{Meaning: "bờ", Gloss: "Bờ (sông, hồ, kênh, lạch, ruộng... )."},
			{Meaning: "bờm", Gloss: "Bờm ngựa."},
			{Meaning: "nhà ngân hàng", Gloss: "Nhà ngân hàng.", Examples: []Example{{English: "to break the bank", Vietnamese: "đánh cho nhà cái hết vốn"}}},
		},
		Bridges: []Bridge{
			{Gloss: "institution", Words: []string{"ngân hàng", "nhà băng"}},
			{Gloss: "edge of river or lake", Words: []string{"bờ"}},
		},
	}}
}

func TestAlignUsesBridgeToPickTheModernSense(t *testing.T) {
	aligner := NewAligner(bankEntries())
	got, ok := aligner.Align("An institution where one can place and borrow money and take care of financial affairs.", "noun")
	if !ok || got.Meaning != "nhà ngân hàng" || got.Definition != "Nhà ngân hàng." || got.Example == nil || got.Bridge != "institution" {
		t.Fatalf("institution sense = %+v ok=%v", got, ok)
	}
	got, ok = aligner.Align("The edge of a river, lake, or other watercourse.", "noun")
	if !ok || got.Meaning != "bờ" {
		t.Fatalf("river sense = %+v ok=%v", got, ok)
	}
	if _, ok := aligner.Align("A row or tier of objects, such as oars or keys.", "noun"); ok {
		t.Fatal("an unrelated definition must not align")
	}
	if _, ok := aligner.Align("An institution where one can place money.", "verb"); ok {
		t.Fatal("a different part of speech must not align")
	}
}

func TestAlignUsesBridgeWordWhenItMatchesInsideAGloss(t *testing.T) {
	entries := []Entry{{
		Headword: "resilience", PartOfSpeech: "noun",
		Senses:  []Sense{{Meaning: "tính bật nảy", Gloss: "Tính bật nảy; tính co giãn, tính đàn hồi, tính chống chịu."}},
		Bridges: []Bridge{{Gloss: "ability of a system or company to recover", Words: []string{"tính chống chịu"}}},
	}}
	aligner := NewAligner(entries)
	got, ok := aligner.Align("The ability of a system to recover quickly from difficulties.", "noun")
	if !ok || got.Meaning != "tính chống chịu" || got.Definition != entries[0].Senses[0].Gloss {
		t.Fatalf("in-gloss match = %+v ok=%v", got, ok)
	}
	if again, ok := aligner.Align("The ability of a company to recover from setbacks.", "noun"); ok {
		t.Fatalf("a second sense must not reuse the same meaning: %+v", again)
	}
}

func TestAlignFallsBackToBridgeWordAndUsesEachSenseOnce(t *testing.T) {
	entries := []Entry{{
		Headword: "give up", PartOfSpeech: "verb",
		Bridges: []Bridge{{Gloss: "stop, quit, desist", Words: []string{"bỏ cuộc"}}},
	}}
	got, ok := NewAligner(entries).Align("To stop or quit doing something.", "verb")
	if !ok || got.Meaning != "bỏ cuộc" || got.Definition != "" {
		t.Fatalf("bridge-word fallback = %+v ok=%v", got, ok)
	}

	aligner := NewAligner(bankEntries())
	first, _ := aligner.Align("An institution for money.", "noun")
	second, ok := aligner.Align("A financial institution.", "noun")
	if first.Meaning != "nhà ngân hàng" || !ok || second.Meaning != "ngân hàng" {
		t.Fatalf("a used sense must not be reused: first=%+v second=%+v", first, second)
	}
}

func TestAlignUsesTheOnlySenseWhenUnambiguous(t *testing.T) {
	entries := []Entry{
		{Headword: "outlook", PartOfSpeech: "noun", Senses: []Sense{{Meaning: "triển vọng", Gloss: "Triển vọng."}}},
		{Headword: "run", PartOfSpeech: "verb", Senses: []Sense{{Meaning: "chạy", Gloss: "Chạy."}, {Meaning: "điều hành", Gloss: "Điều hành."}}},
	}
	aligner := NewAligner(entries)
	if got, ok := aligner.Align("The expected future.", "noun"); !ok || got.Meaning != "triển vọng" {
		t.Fatalf("single sense = %+v ok=%v", got, ok)
	}
	if _, ok := aligner.Align("To move swiftly.", "verb"); ok {
		t.Fatal("several senses without bridges are ambiguous")
	}
}

func TestOrderedSensesPutsBridgedSensesFirst(t *testing.T) {
	var meanings []string
	for _, alignment := range OrderedSenses(bankEntries()[0]) {
		meanings = append(meanings, alignment.Meaning)
	}
	want := []string{"nhà ngân hàng", "bờ", "đê", "bờm"}
	if !reflect.DeepEqual(meanings, want) {
		t.Fatalf("ordered = %v, want %v", meanings, want)
	}
}

func TestMeaningsPrefersPartOfSpeechAndInterleavesEntries(t *testing.T) {
	entries := []Entry{
		{Headword: "content", PartOfSpeech: "noun", Senses: []Sense{{Meaning: "nội dung", Gloss: "Nội dung."}, {Meaning: "sức chứa", Gloss: "Sức chứa."}, {Meaning: "lượng", Gloss: "Lượng."}}},
		{Headword: "content", PartOfSpeech: "adjective", Senses: []Sense{{Meaning: "bằng lòng", Gloss: "Bằng lòng."}}},
	}
	var got []string
	for _, choice := range Meanings(entries, "adjective", 3) {
		got = append(got, choice.PartOfSpeech+":"+choice.Meaning)
	}
	want := []string{"adjective:bằng lòng", "noun:nội dung", "noun:sức chứa"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("meanings = %v, want %v", got, want)
	}
	meanings := EnrichedMeanings(Meanings(entries, "", 2))
	if len(meanings) != 2 || meanings[0].MeaningText != "nội dung" || meanings[0].Position != 1 || meanings[1].Position != 2 ||
		meanings[0].SourceName == nil || *meanings[0].SourceName != SourceName || meanings[0].DefinitionText == nil {
		t.Fatalf("enriched = %+v", meanings)
	}
}

func TestContainsPhraseRespectsVietnameseWordBoundaries(t *testing.T) {
	cases := []struct {
		haystack, needle string
		want             bool
	}{
		{"bờ (sông, hồ)", "bờ", true},
		{"bờm ngựa", "bờ", false},
		{"nhà ngân hàng.", "ngân hàng", true},
		{"cái ngânhàng", "ngân hàng", false},
	}
	for _, c := range cases {
		if got := containsPhrase(c.haystack, c.needle); got != c.want {
			t.Errorf("containsPhrase(%q, %q) = %v", c.haystack, c.needle, got)
		}
	}
}
