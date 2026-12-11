"""Automated tests for the AE Reviewer Streamlit Test Bank Hub (hub/bank_io.py)."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "hub"))

from bank_io import (
    SUBJECT_ORDER,
    SYNC_MANIFEST_PATH,
    audit_bank,
    balance_subject_choices,
    build_sync_payload,
    export_questions_to_xlsx_bytes,
    load_all_questions,
    merge_progress_backups,
    parse_uploaded_dataset,
    save_bank_files,
    summarize_progress_backup,
    verify_admin_passcode,
)


class TestHubBankIO(unittest.TestCase):
    def test_load_and_audit_canonical_bank(self) -> None:
        qs = load_all_questions()
        self.assertEqual(len(qs), 379)
        audit = audit_bank(qs)
        self.assertEqual(audit["total"], 379)
        self.assertEqual(audit["duplicateIds"], [])
        for idx in (0, 1, 2, 3):
            self.assertGreaterEqual(audit["distGlobal"][idx], 60)

    def test_sync_manifest_matches_questions(self) -> None:
        self.assertTrue(SYNC_MANIFEST_PATH.exists(), "database/bank-sync.json must exist")
        with SYNC_MANIFEST_PATH.open("r", encoding="utf-8") as f:
            manifest = json.load(f)
        self.assertEqual(manifest["schemaVersion"], 1)
        self.assertEqual(manifest["totalQuestions"], 379)
        self.assertEqual(len(manifest["questions"]), 379)
        self.assertEqual(sum(manifest["subjectCounts"].values()), 379)
        self.assertEqual(len(manifest["sha256"]), 64)

    def test_excel_export_and_import_roundtrip(self) -> None:
        sample = load_all_questions()[:15]
        xlsx_bytes = export_questions_to_xlsx_bytes(sample)
        parsed, skipped, fmt = parse_uploaded_dataset("sample.xlsx", xlsx_bytes)
        self.assertEqual(fmt, "XLSX")
        self.assertEqual(skipped, 0)
        self.assertEqual(len(parsed), 15)
        self.assertEqual(parsed[0]["question"], sample[0]["question"])
        self.assertEqual(parsed[0]["correctIndex"], sample[0]["correctIndex"])

    def test_save_bank_files_atomic_in_temp_dir(self) -> None:
        sample = load_all_questions()[:12]
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            payload = save_bank_files(
                sample,
                questions_dir=tmp_path / "questions",
                manifest_path=tmp_path / "bank-sync.json",
                bank_version="2026.12.11-test",
            )
            self.assertEqual(payload["bankVersion"], "2026.12.11-test")
            self.assertEqual(payload["totalQuestions"], 12)
            self.assertTrue((tmp_path / "bank-sync.json").exists())
            for sid in SUBJECT_ORDER:
                self.assertTrue((tmp_path / "questions" / f"{sid}.json").exists())

    def test_balance_choices_preserves_correct_text(self) -> None:
        sample = load_all_questions()[:20]
        before = {q["id"]: q["choices"][q["correctIndex"]] for q in sample}
        balanced = balance_subject_choices(sample)
        for q in balanced:
            self.assertEqual(q["choices"][q["correctIndex"]], before[q["id"]])

    def test_progress_backup_merge_and_summary(self) -> None:
        qs = load_all_questions()
        q1, q2 = qs[0]["id"], qs[1]["id"]
        dev_a = {
            "schemaVersion": 1,
            "data": {
                "questionStats": {q1: {"attempts": 2, "correct": 2, "lastCorrect": True, "box": 4, "lastSeenAt": 200}},
                "notesById": {q1: "Remember derivative rule"},
                "flaggedIds": [q1],
                "studyActivity": {"2026-12-10": 10},
                "history": [{"id": "SES-1", "completedAt": "2026-12-10T10:00:00Z", "percentage": 80}],
                "customQuestions": [],
            },
        }
        dev_b = {
            "schemaVersion": 1,
            "data": {
                "questionStats": {
                    q1: {"attempts": 1, "correct": 0, "lastCorrect": False, "box": 1, "lastSeenAt": 100},
                    q2: {"attempts": 3, "correct": 1, "lastCorrect": False, "box": 1, "lapses": 2, "lastSeenAt": 300},
                },
                "notesById": {q2: "Check unit conversion"},
                "flaggedIds": [q2],
                "studyActivity": {"2026-12-10": 15, "2026-12-11": 5},
                "history": [{"id": "SES-2", "completedAt": "2026-12-11T10:00:00Z", "percentage": 90}],
                "customQuestions": [],
            },
        }
        merged = merge_progress_backups(dev_a, dev_b)
        d = merged["data"]
        self.assertEqual(d["questionStats"][q1]["box"], 4)  # Newer device A wins
        self.assertEqual(d["questionStats"][q2]["lapses"], 2)
        self.assertEqual(set(d["flaggedIds"]), {q1, q2})
        self.assertEqual(d["studyActivity"]["2026-12-10"], 15)
        self.assertEqual(len(d["history"]), 2)
        self.assertEqual(d["history"][0]["id"], "SES-2")

        summary = summarize_progress_backup(merged, qs)
        self.assertEqual(summary["mastered"], 1)
        self.assertEqual(summary["trouble"], 1)
        self.assertEqual(summary["activeDays"], 2)

    def test_admin_passcode_verification(self) -> None:
        self.assertTrue(verify_admin_passcode("secret123", "secret123"))
        self.assertFalse(verify_admin_passcode("wrong", "secret123"))
        self.assertFalse(verify_admin_passcode("", "secret123"))


if __name__ == "__main__":
    unittest.main()
