#!/usr/bin/env python3
"""Recompute corpus-frequency evidence for the embedded Vade topic catalog.

This is a data-maintenance tool, not a runtime dependency. Install the pinned
requirements from scripts/requirements-topic-data.txt before running it.
"""

from __future__ import annotations

import argparse
import importlib.metadata
import json
from pathlib import Path

from wordfreq import zipf_frequency


ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "src/core/vocab/app/data/topics.en-vi.v2.json"


def frequency_band(zipf: float) -> str:
    if zipf >= 5:
        return "very_common"
    if zipf >= 4:
        return "common"
    if zipf >= 3:
        return "useful"
    return "specialized"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="fail instead of rewriting when evidence is stale")
    args = parser.parse_args()

    catalog = json.loads(CATALOG.read_text())
    expected_version = str(catalog["frequency_source"]["version"])
    actual_version = importlib.metadata.version("wordfreq")
    if actual_version != expected_version:
        raise SystemExit(f"wordfreq version {actual_version} does not match catalog source version {expected_version}")

    stale = []
    for topic in catalog["topics"]:
        for entry in topic["entries"]:
            zipf = round(float(zipf_frequency(entry["text"], catalog["source_language"])), 2)
            band = frequency_band(zipf)
            if zipf <= 0:
                raise SystemExit(f"no frequency evidence for {topic['slug']}/{entry['id']}")
            if entry.get("frequency_zipf") != zipf or entry.get("frequency_band") != band:
                stale.append(f"{topic['slug']}/{entry['id']}")
                entry["frequency_zipf"] = zipf
                entry["frequency_band"] = band

    if args.check:
        if stale:
            raise SystemExit("stale topic frequency evidence: " + ", ".join(stale))
        print(f"TOPIC_FREQUENCY_EVIDENCE=PASS entries={sum(len(t['entries']) for t in catalog['topics'])} source=wordfreq-{actual_version}")
        return 0

    CATALOG.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n")
    print(f"updated {len(stale)} entries using wordfreq {actual_version}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
