#!/usr/bin/env python3
"""Unit tests for scripts/build-en-vi-lexicon.py (stdlib unittest, no downloads)."""

from __future__ import annotations

import gzip
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

SPEC = importlib.util.spec_from_file_location("build_en_vi_lexicon", Path(__file__).with_name("build-en-vi-lexicon.py"))
lexicon = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(lexicon)


class ShortMeaningTest(unittest.TestCase):
    def test_takes_first_clause_without_labels_or_period(self):
        cases = {
            "Sức chứa, sức đựng, dung tích.": "sức chứa",
            "(nghĩa bóng) Sự bằng lòng; sự vừa lòng.": "sự bằng lòng",
            "Ý muốn, ý định.": "ý muốn",
            "NATO, khối Bắc Đại Tây Dương.": "NATO",
            "Câu chào khi gặp nhau. Mang hàm ý chúc bình an": "câu chào khi gặp nhau",
        }
        for gloss, want in cases.items():
            self.assertEqual(lexicon.short_meaning(gloss), want, gloss)

    def test_repairs_unbalanced_source_markup(self):
        cases = {
            "(ngoại động từ) Từ bỏ quyền lợi); từ chối.": "từ bỏ quyền lợi",
            "+ with) thích hợp, phù hợp.": "thích hợp",
            "Lòng trung thành (nghĩa đen) & (nghĩa bóng)).": "lòng trung thành",
            "Sự mòn vẹt (chữ in.": "sự mòn vẹt",
            "[[của[aviation|Của[aviation]] gas], dầu xăng.": "",
        }
        for gloss, want in cases.items():
            self.assertEqual(lexicon.short_meaning(gloss), want, gloss)


class CrossReferenceTest(unittest.TestCase):
    def test_detects_pointer_glosses(self):
        cases = {
            "Xem abdicate": "abdicate",
            "Như All Saints' Day.": "all saints' day",
            "Cũng anergy.": "anergy",
            "Giống như ether.": "ether",
            "Như một tính từ.": "",
            "Giống cây keo.": "",
            "Cũng, cũng vầy.": "",
        }
        for gloss, want in cases.items():
            self.assertEqual(lexicon.cross_reference(gloss), want, gloss)


class GluedExampleTest(unittest.TestCase):
    def test_moves_english_sentence_out_of_gloss(self):
        gloss, examples = lexicon.split_glued_example("chống đối. The government is facing an angry backlash.")
        self.assertEqual(gloss, "chống đối.")
        self.assertEqual(examples, ["The government is facing an angry backlash."])

    def test_keeps_vietnamese_sentences(self):
        gloss, examples = lexicon.split_glued_example("Câu chào. Mang hàm ý chúc bình an.")
        self.assertEqual(gloss, "Câu chào. Mang hàm ý chúc bình an.")
        self.assertEqual(examples, [])


class RegularLemmaTest(unittest.TestCase):
    # These vectors are the contract the Go adapter's suffix rules must reproduce.
    def test_regular_inflections_are_derivable(self):
        for form, lemma in {
            "creatures": "creature", "boxes": "box", "studies": "study", "studied": "study",
            "declined": "decline", "stopped": "stop", "walked": "walk", "making": "make",
            "running": "run", "bigger": "big", "happiest": "happy",
        }.items():
            self.assertIn(lemma, lexicon.regular_lemmas(form), form)

    def test_irregular_inflections_are_not(self):
        for form, lemma in {"went": "go", "children": "child", "mice": "mouse", "bought": "buy"}.items():
            self.assertNotIn(lemma, lexicon.regular_lemmas(form), form)


def jsonl(path: Path, rows: list[dict]) -> Path:
    path.write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows), encoding="utf-8")
    return path


class BuildTest(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.vi = jsonl(self.dir / "vi.jsonl", [
            {"word": "Bank", "lang_code": "en", "pos": "noun", "senses": [
                {"glosses": ["Đê, gờ, ụ (đất, đá)."]},
                {"glosses": ["Nhà ngân hàng."], "examples": [{"text": "to break the bank", "translation": "đánh cho nhà cái hết vốn"}]},
                {"glosses": ["Nhà ngân hàng."]},
                {"glosses": ["Số nhiều."]},
            ]},
            {"word": "banks", "lang_code": "en", "pos": "noun", "senses": [{"glosses": ["Số nhiều của bank"], "form_of": [{"word": "bank"}]}]},
            {"word": "Hanoi", "lang_code": "en", "pos": "name", "senses": [{"glosses": ["Hà Nội."]}]},
            {"word": "chat", "lang_code": "fr", "pos": "noun", "senses": [{"glosses": ["Con mèo."]}]},
            {"word": "bankhouse", "lang_code": "en", "pos": "noun", "senses": [{"glosses": ["Xem bank"]}]},
            {"word": "bankable", "lang_code": "en", "pos": "adj", "senses": [{"glosses": ["Xem bank"]}, {"glosses": ["Có thể sinh lời."]}]},
        ])
        self.en = jsonl(self.dir / "en.jsonl", [
            {"word": "bank", "lang_code": "en", "pos": "noun", "translations": [
                {"lang_code": "vi", "word": "ngân hàng", "sense": "institution"},
                {"lang_code": "vi", "word": "nhà băng", "sense": "institution"},
                {"lang_code": "fr", "word": "banque", "sense": "institution"},
            ], "senses": [{"glosses": ["institution"]}]},
            {"word": "go", "lang_code": "en", "pos": "verb", "senses": [
                {"glosses": ["to move"], "translations": [{"code": "vi", "word": "đi"}]},
            ]},
            {"word": "went", "lang_code": "en", "pos": "verb", "senses": [{"glosses": ["past of go"], "form_of": [{"word": "go"}]}]},
            {"word": "walked", "lang_code": "en", "pos": "verb", "senses": [{"glosses": ["past of walk"], "form_of": [{"word": "walk"}]}]},
        ])

    def rows(self, data: bytes) -> list[dict]:
        return [json.loads(line) for line in gzip.decompress(data).decode("utf-8").splitlines()]

    def test_merges_editions_and_filters_noise(self):
        lexicon_bytes, forms_bytes, stats = lexicon.build(self.vi, self.en)
        rows = {(r["w"], r["p"]): r for r in self.rows(lexicon_bytes)}
        self.assertEqual(sorted(rows), [("bank", "noun"), ("bankable", "adjective"), ("go", "verb")])
        # A cross-reference is never stored as a meaning.
        self.assertEqual([s["m"] for s in rows[("bankable", "adjective")]["s"]], ["có thể sinh lời"])
        bank = rows[("bank", "noun")]
        self.assertEqual([s["m"] for s in bank["s"]], ["đê", "nhà ngân hàng"])
        self.assertEqual(bank["s"][1]["x"], [{"en": "to break the bank", "vi": "đánh cho nhà cái hết vốn"}])
        self.assertEqual(bank["tr"], [{"g": "institution", "v": ["ngân hàng", "nhà băng"]}])
        self.assertEqual(rows[("go", "verb")]["tr"], [{"g": "to move", "v": ["đi"]}])
        self.assertNotIn("s", rows[("go", "verb")])
        # banks/walked are regular (and walk is not a headword); went is irregular;
        # bankhouse had only a cross-reference, so it redirects to bank. bankable keeps its own row.
        self.assertEqual(gzip.decompress(forms_bytes).decode("utf-8"), "bankhouse\tbank\nwent\tgo\n")
        self.assertEqual(stats["rows"], 3)
        self.assertEqual(stats["cross_reference_redirects"], 1)

    def test_output_is_deterministic(self):
        first = lexicon.build(self.vi, self.en)
        second = lexicon.build(self.vi, self.en)
        self.assertEqual(first[0], second[0])
        self.assertEqual(first[1], second[1])


if __name__ == "__main__":
    unittest.main()
