#!/usr/bin/env python3
"""
Convert active public AI foundation items from AE-Prepware bank.json into
per-subject JSON datasets for AE Reviewer Desktop.

Preserves original IDs, wording, choices, keys, explanations, origin tags (AI/IN),
and human-readable source locators while excluding inactive/retired items (e.g. ST005).
"""

import json
import sys
from pathlib import Path

SUBJECT_ORDER = [
    "math",
    "aero",
    "structures",
    "construction",
    "powerplant",
    "ethics",
]


def convert_bank(source_path: Path, out_dir: Path) -> dict[str, int]:
    with source_path.open("r", encoding="utf-8") as f:
        bank = json.load(f)

    sources = bank.get("sources") or {}
    grouped: dict[str, list[dict]] = {sid: [] for sid in SUBJECT_ORDER}

    for q in bank.get("questions", []):
        if q.get("active") is False or q.get("retired") is True:
            continue
        sid = q.get("subject")
        if sid not in grouped:
            continue
        src_key = q.get("source") or ""
        src_meta = sources.get(src_key) or {}
        src_title = src_meta.get("title", "").strip()
        src_loc = src_meta.get("locator", "").strip()
        reference = f"{src_title} ({src_loc})" if src_title and src_loc else (src_title or src_key)

        grouped[sid].append(
            {
                "id": str(q["id"]).strip(),
                "subjectId": sid,
                "topic": str(q.get("topic") or "General").strip(),
                "sourceOrigin": str(q.get("origin") or "AI").strip(),
                "reference": reference,
                "question": str(q["prompt"]).strip(),
                "choices": [str(c).strip() for c in q["choices"]],
                "correctIndex": int(q["answer"]),
                "explanation": str(q.get("explanation") or "").strip(),
            }
        )

    out_dir.mkdir(parents=True, exist_ok=True)
    counts: dict[str, int] = {}
    for sid in SUBJECT_ORDER:
        items = grouped[sid]
        counts[sid] = len(items)
        target = out_dir / f"{sid}.json"
        with target.open("w", encoding="utf-8") as f:
            json.dump(items, f, indent=2, ensure_ascii=False)
            f.write("\n")

    return counts


if __name__ == "__main__":
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("../AE-Prepware/app/src/main/assets/bank.json")
    dst = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("src/data/questions")
    counts = convert_bank(src, dst)
    total = sum(counts.values())
    print(f"Exported {total} active AE foundation questions -> {dst}")
    for sid, cnt in counts.items():
        print(f"  {sid:14s}: {cnt}")
