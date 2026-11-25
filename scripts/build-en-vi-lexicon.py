#!/usr/bin/env python3
"""Build Vade's embedded offline English -> Vietnamese lexicon from Wiktionary.

This is a data-maintenance tool, not a runtime dependency (stdlib only). Inputs are
the kaikki.org wiktextract extracts:

  --vi  Vietnamese Wiktionary, English entries (Vietnamese gloss per sense):
        https://kaikki.org/viwiktionary/Tiếng Anh/kaikki.org-dictionary-TiếngAnh.jsonl
  --en  English Wiktionary, English entries (sense-tagged Vietnamese translations):
        https://kaikki.org/dictionary/English/kaikki.org-dictionary-English.jsonl.gz

Outputs (deterministic: sorted rows, gzip mtime 0) in src/adapter/lexicon/wiktionary/data/:

  en-vi.lexicon.jsonl.gz  one row per (word, part of speech):
      {"w": word, "p": pos,
       "s": [{"m": short meaning, "g": full gloss, "x": [{"en": example, "vi": translation}]}],
       "tr": [{"g": English sense gloss, "v": [Vietnamese words]}]}
      "s" keeps Vietnamese Wiktionary sense order (old printed-dictionary order, NOT
      frequency order); "tr" is the English-edition bridge used to rank senses.
  en-vi.forms.tsv.gz      irregular inflection -> lemma (form<TAB>lemma), only forms that
                          the regular suffix rules in `regular_lemmas` cannot derive.
  manifest.json           source versions/sha256, output sha256, counts, licence.

  --check                 validate the committed outputs against manifest.json without inputs;
                          with --vi/--en it also rebuilds and requires byte-identical output.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import json
import re
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "src/adapter/lexicon/wiktionary/data"
LEXICON_FILE = "en-vi.lexicon.jsonl.gz"
FORMS_FILE = "en-vi.forms.tsv.gz"
MANIFEST_FILE = "manifest.json"
FORMAT_VERSION = 1

POS_MAP = {
    "noun": "noun", "verb": "verb", "adj": "adjective", "adv": "adverb", "prep": "preposition",
    "conj": "conjunction", "pron": "pronoun", "intj": "interjection", "det": "determiner",
    "article": "article", "num": "numeral", "particle": "particle", "phrase": "phrase",
    "proverb": "proverb", "prep_phrase": "phrase", "abbrev": "abbreviation", "prefix": "prefix",
    "suffix": "suffix", "contraction": "contraction",
}
# Proper names, characters, symbols and unknown POS are left to the enrichment
# pipeline's proper-name handling.

MAX_SENSES = 24
MAX_EXAMPLES = 2
MAX_TRANSLATIONS = 8
MAX_TEXT = 400

# Sense glosses that only describe grammar or naming, never a meaning.
META_GLOSS = re.compile(
    r"^(số nhiều|số ít|danh từ|động từ|tính từ|trạng từ|giới từ|viết tắt|từ viết tắt|"
    r"tên họ|một tên dành cho|tên riêng|cách viết khác|dạng |động từ chia ở|"
    r"quá khứ và phân từ|phân từ (hiện tại|quá khứ)|so sánh (hơn|nhất) của|từ sai chính tả)",
    re.IGNORECASE,
)
# A gloss that only points at another English entry: "Xem abdicate",
# "Như All Saints' Day.", "Cũng anergy." It is not a meaning; the word is
# redirected to the target instead (when it has no meaning of its own).
CROSS_REFERENCE = re.compile(r"^(?:xem|như|giống như|cũng như|cũng)\s+([A-Za-z][A-Za-z'’ -]*[A-Za-z])\s*\.?$", re.IGNORECASE)
PARENS = re.compile(r"\([^()]*\)|\[[^\[\]]*\]")
ASCII_WORD = re.compile(r"^[A-Za-z][A-Za-z'’-]*[.,!?;:\"”]*$")


def clean(text: str) -> str:
    text = unicodedata.normalize("NFC", text or "")
    return re.sub(r"\s+", " ", text).strip()


def looks_english(sentence: str) -> bool:
    words = sentence.split()
    if len(words) < 3:
        return False
    return sum(bool(ASCII_WORD.match(w)) for w in words) / len(words) >= 0.8


def split_glued_example(gloss: str) -> tuple[str, list[str]]:
    """'chống đối. The government is facing …' -> ('chống đối.', ['The government is facing …'])."""
    parts = re.split(r"(?<=[.!?])\s+(?=[A-Z])", gloss)
    if len(parts) < 2:
        return gloss, []
    keep, examples = [parts[0]], []
    for part in parts[1:]:
        (examples if looks_english(part) else keep).append(part)
    return " ".join(keep), examples


def short_meaning(gloss: str) -> str:
    text = gloss
    while True:
        stripped = PARENS.sub("", text)
        if stripped == text:
            break
        text = stripped
    # Unbalanced source markup (~0.1% of senses): "+ with) thích hợp", "lợi)", "(chữ in".
    if "[" in text or "]" in text:
        text = re.sub(r"\[\[.*?\]\]|\[[^\]]*$", "", text).replace("[", "").replace("]", "")
    if ")" in text:
        head, _, tail = text.partition(")")
        text = tail if head.lstrip().startswith("+") else head + tail.replace(")", "")
    if "(" in text:
        text = text.split("(")[0]
    text = re.sub(r"\s+", " ", text).strip(" ,;:.-–&")
    text = re.split(r"[;,]|\.\s", text)[0]
    text = re.sub(r"\s+", " ", text).strip(" ,;:.-–&")
    first = text.split(" ")[0] if text else ""
    if first and first[0].isupper() and not (len(first) > 1 and first.isupper()):
        text = text[0].lower() + text[1:]
    return text


def cross_reference(gloss: str) -> str:
    """Target headword of a pure cross-reference gloss, else ""."""
    match = CROSS_REFERENCE.match(gloss)
    return key_word(match.group(1).replace("’", "'")) if match else ""


def regular_lemmas(form: str) -> set[str]:
    """Lemmas reachable by the regular English suffix rules. The Go adapter implements the
    same rules; forms covered here are not stored in the forms file."""
    out: set[str] = set()
    n = len(form)
    if n > 3 and form.endswith("ies"):
        out.add(form[:-3] + "y")
    if n > 3 and form.endswith("es"):
        out.add(form[:-2])
    if n > 2 and form.endswith("s") and not form.endswith("ss"):
        out.add(form[:-1])
    if n > 3 and form.endswith("ied"):
        out.add(form[:-3] + "y")
    if n > 3 and form.endswith("ed"):
        stem = form[:-2]
        out.update({stem, stem + "e"})
        if len(stem) > 2 and stem[-1] == stem[-2]:
            out.add(stem[:-1])
    if n > 4 and form.endswith("ing"):
        stem = form[:-3]
        out.update({stem, stem + "e"})
        if len(stem) > 2 and stem[-1] == stem[-2]:
            out.add(stem[:-1])
    for suffix in ("er", "est"):
        if n > len(suffix) + 2 and form.endswith(suffix):
            stem = form[: -len(suffix)]
            out.update({stem, stem + "e"})
            if stem.endswith("i"):
                out.add(stem[:-1] + "y")
            if len(stem) > 2 and stem[-1] == stem[-2]:
                out.add(stem[:-1])
    return out


def key_word(word: str) -> str:
    return clean(word).lower()


def form_refs(sense: dict) -> list[str]:
    return [key_word(ref.get("word") or "") for ref in (sense.get("form_of") or []) + (sense.get("alt_of") or []) if ref.get("word")]


def open_text(path: Path):
    if path.suffix == ".gz":
        return gzip.open(path, "rt", encoding="utf-8")
    return open(path, encoding="utf-8")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def build(vi_path: Path, en_path: Path) -> tuple[bytes, bytes, dict]:
    entries: dict[tuple[str, str], dict] = {}
    forms: dict[str, set[str]] = defaultdict(set)
    redirects: dict[str, set[str]] = defaultdict(set)
    stats = defaultdict(int)

    def entry(word: str, pos: str) -> dict:
        return entries.setdefault((word, pos), {"w": word, "p": pos, "s": [], "tr": []})

    with open_text(vi_path) as fh:
        for line in fh:
            raw = json.loads(line)
            if raw.get("lang_code") != "en":
                continue
            word, pos = key_word(raw.get("word") or ""), POS_MAP.get(raw.get("pos") or "")
            if not word or not pos:
                continue
            for sense in raw.get("senses") or []:
                for lemma in form_refs(sense):
                    if lemma and lemma != word:
                        forms[word].add(lemma)
                if sense.get("form_of") or sense.get("alt_of"):
                    stats["vi_form_senses"] += 1
                    continue
                gloss = clean(" ".join(sense.get("glosses") or []))
                target_word = cross_reference(gloss)
                if target_word:
                    if target_word != word:
                        redirects[word].add(target_word)
                    stats["vi_cross_reference_senses"] += 1
                    continue
                gloss, glued = split_glued_example(gloss)
                meaning = short_meaning(gloss)
                if not meaning or META_GLOSS.match(gloss) or META_GLOSS.match(meaning):
                    stats["vi_dropped_senses"] += 1
                    continue
                target = entry(word, pos)
                if any(s["g"] == gloss for s in target["s"]) or len(target["s"]) >= MAX_SENSES:
                    continue
                examples = []
                for ex in sense.get("examples") or []:
                    en_text = clean(ex.get("text") or "")
                    if en_text and looks_english(en_text) and len(en_text) <= MAX_TEXT:
                        item = {"en": en_text}
                        translation = clean(ex.get("translation") or "")
                        if translation and len(translation) <= MAX_TEXT:
                            item["vi"] = translation
                        examples.append(item)
                examples += [{"en": text} for text in glued if len(text) <= MAX_TEXT]
                sense_row = {"m": meaning[:MAX_TEXT], "g": gloss[:MAX_TEXT]}
                if examples:
                    sense_row["x"] = examples[:MAX_EXAMPLES]
                target["s"].append(sense_row)
                stats["vi_senses"] += 1

    with open_text(en_path) as fh:
        for line in fh:
            raw = json.loads(line)
            if raw.get("lang_code") != "en":
                continue
            word, pos = key_word(raw.get("word") or ""), POS_MAP.get(raw.get("pos") or "")
            if not word:
                continue
            senses = raw.get("senses") or []
            for sense in senses:
                for lemma in form_refs(sense):
                    if lemma and lemma != word:
                        forms[word].add(lemma)
            if not pos:
                continue
            found: list[tuple[str, str]] = []
            for t in raw.get("translations") or []:
                found.append((t.get("sense") or "", t))
            for sense in senses:
                fallback = " / ".join(sense.get("glosses") or [])
                for t in sense.get("translations") or []:
                    found.append((t.get("sense") or fallback, t))
            for sense_gloss, t in found:
                if t.get("lang_code") != "vi" and t.get("code") != "vi":
                    continue
                vi_word = clean(t.get("word") or "")
                if not vi_word or len(vi_word) > 60:
                    continue
                gloss = clean(sense_gloss)[:MAX_TEXT]
                target = entry(word, pos)
                bridge = next((b for b in target["tr"] if b["g"] == gloss), None)
                if bridge is None:
                    bridge = {"g": gloss, "v": []}
                    target["tr"].append(bridge)
                if vi_word not in bridge["v"] and len(bridge["v"]) < MAX_TRANSLATIONS:
                    bridge["v"].append(vi_word)
                    stats["en_translations"] += 1

    rows = [e for _, e in sorted(entries.items()) if e["s"] or e["tr"]]
    for row in rows:
        if not row["tr"]:
            del row["tr"]
        if not row["s"]:
            del row["s"]
    headwords = {row["w"] for row in rows}

    irregular = []
    redirected = 0
    for form in sorted(set(forms) | set(redirects)):
        if " " in form:
            continue
        lemmas = {l for l in forms.get(form, ()) if l in headwords and l not in regular_lemmas(form) and " " not in l}
        # A word whose only Vietnamese senses were cross-references has no row of
        # its own; it resolves to the referenced entry (which may be multiword).
        if form not in headwords:
            targets = {l for l in redirects.get(form, ()) if l in headwords and l not in regular_lemmas(form)}
            redirected += bool(targets - lemmas)
            lemmas |= targets
        if lemmas:
            irregular.append(f"{form}\t{','.join(sorted(lemmas))}\n")

    lexicon_bytes = deterministic_gzip("".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) + "\n" for r in rows))
    forms_bytes = deterministic_gzip("".join(irregular))
    stats.update({
        "rows": len(rows),
        "headwords": len(headwords),
        "multiword_headwords": sum(1 for w in headwords if " " in w),
        "rows_with_vi_senses": sum(1 for r in rows if "s" in r),
        "rows_with_bridge": sum(1 for r in rows if "tr" in r),
        "irregular_forms": len(irregular),
        "cross_reference_redirects": redirected,
    })
    return lexicon_bytes, forms_bytes, dict(sorted(stats.items()))


def deterministic_gzip(text: str) -> bytes:
    buffer = io.BytesIO()
    with gzip.GzipFile(filename="", mode="wb", fileobj=buffer, compresslevel=9, mtime=0) as gz:
        gz.write(text.encode("utf-8"))
    return buffer.getvalue()


def check_committed(data_dir: Path) -> dict:
    manifest = json.loads((data_dir / MANIFEST_FILE).read_text(encoding="utf-8"))
    if manifest.get("format_version") != FORMAT_VERSION:
        raise SystemExit(f"manifest format_version {manifest.get('format_version')} != {FORMAT_VERSION}")
    for name in (LEXICON_FILE, FORMS_FILE):
        actual = sha256_file(data_dir / name)
        if actual != manifest["outputs"][name]["sha256"]:
            raise SystemExit(f"{name} sha256 {actual} does not match manifest")
    rows = 0
    with gzip.open(data_dir / LEXICON_FILE, "rt", encoding="utf-8") as fh:
        previous = None
        for line in fh:
            row = json.loads(line)
            key = (row["w"], row["p"])
            if previous is not None and key <= previous:
                raise SystemExit(f"lexicon rows not strictly sorted at {key}")
            if not row.get("s") and not row.get("tr"):
                raise SystemExit(f"empty lexicon row {key}")
            for sense in row.get("s", []):
                if not sense.get("m") or not sense.get("g"):
                    raise SystemExit(f"sense without meaning/gloss in {key}")
            previous = key
            rows += 1
    if rows != manifest["stats"]["rows"]:
        raise SystemExit(f"lexicon has {rows} rows, manifest says {manifest['stats']['rows']}")
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--vi", type=Path, help="kaikki Vietnamese-Wiktionary English entries (.jsonl or .jsonl.gz)")
    parser.add_argument("--en", type=Path, help="kaikki English-Wiktionary English entries (.jsonl or .jsonl.gz)")
    parser.add_argument("--vi-version", help="source date of --vi (kaikki Last-Modified, YYYY-MM-DD)")
    parser.add_argument("--en-version", help="source date of --en (kaikki Last-Modified, YYYY-MM-DD)")
    parser.add_argument("--out", type=Path, default=DATA_DIR)
    parser.add_argument("--check", action="store_true", help="validate committed outputs; with inputs, also require a byte-identical rebuild")
    args = parser.parse_args()

    if args.check and not (args.vi or args.en):
        manifest = check_committed(args.out)
        print(f"EN_VI_LEXICON=PASS rows={manifest['stats']['rows']} forms={manifest['stats']['irregular_forms']}")
        return 0
    if not (args.vi and args.en):
        parser.error("--vi and --en are required to build")

    lexicon_bytes, forms_bytes, stats = build(args.vi, args.en)
    if args.check:
        manifest = check_committed(args.out)
        for name, data in ((LEXICON_FILE, lexicon_bytes), (FORMS_FILE, forms_bytes)):
            if hashlib.sha256(data).hexdigest() != manifest["outputs"][name]["sha256"]:
                raise SystemExit(f"rebuild of {name} differs from the committed file")
        print(f"EN_VI_LEXICON=PASS rebuild identical rows={stats['rows']}")
        return 0
    if not (args.vi_version and args.en_version):
        parser.error("--vi-version and --en-version are required when writing outputs")

    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / LEXICON_FILE).write_bytes(lexicon_bytes)
    (args.out / FORMS_FILE).write_bytes(forms_bytes)
    manifest = {
        "format_version": FORMAT_VERSION,
        "builder": "scripts/build-en-vi-lexicon.py",
        "sources": {
            "vi": {
                "name": "Vietnamese Wiktionary (English entries) via kaikki.org/wiktextract",
                "url": "https://kaikki.org/viwiktionary/Ti%E1%BA%BFng%20Anh/kaikki.org-dictionary-Ti%E1%BA%BFngAnh.jsonl",
                "version": args.vi_version,
                "sha256": sha256_file(args.vi),
            },
            "en": {
                "name": "English Wiktionary (English entries, Vietnamese translations) via kaikki.org/wiktextract",
                "url": "https://kaikki.org/dictionary/English/kaikki.org-dictionary-English.jsonl.gz",
                "version": args.en_version,
                "sha256": sha256_file(args.en),
            },
        },
        "license": "CC BY-SA 4.0 (Wiktionary content; also available under GFDL). See NOTICE.md.",
        "outputs": {
            LEXICON_FILE: {"sha256": hashlib.sha256(lexicon_bytes).hexdigest(), "bytes": len(lexicon_bytes)},
            FORMS_FILE: {"sha256": hashlib.sha256(forms_bytes).hexdigest(), "bytes": len(forms_bytes)},
        },
        "stats": stats,
    }
    (args.out / MANIFEST_FILE).write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"outputs": manifest["outputs"], "stats": stats}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
