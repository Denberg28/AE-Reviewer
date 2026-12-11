# AE Reviewer — Windows Desktop Edition

A minimalist Windows desktop licensure exam reviewer for the **Philippine Aeronautical Engineers Licensure Examination (PRC AELE)**, adapted from [`AMT-Reviewer`](https://github.com/Denberg28/AMT-Reviewer) and aligned with [`AE-Prepware`](https://github.com/Denberg28/AE-Prepware). Styled in a distraction-free **White and Navy Blue** aviation engineering palette with custom vector icons and built-in Spaced Repetition.

> **Practice Scope Notice:** The 379 bundled foundation questions are AI-labeled starter exercises with source locators and original explanations (faculty review pending; advanced PRC TOS coverage is incomplete). Self-paced practice scores and the PD 1570 weighted practice average are study benchmarks only—not official PRC ratings or board-pass probabilities.

## Official PRC AELE Subjects & Exam Blueprint

Ordered per **PRC Resolution 04 (2026)** and the **2010 Table of Specifications (TOS)**:

| Exam Day | Subject | Code | PRC Weight | PRC Time Slot | Bundled Starter Bank |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Day 1** | Mathematics | `MA` | **10%** | 3 hrs | 60 items (AI) |
| **Day 1** | Aerodynamics | `AD` | **25%** | 4 hrs | 80 items (AI, incl. 20 nav/nozzle calc) |
| **Day 2** | Aircraft Structures and Design | `ST` | **20%** | 4 hrs | 59 items (AI) |
| **Day 2** | Aircraft Construction, Repair and Modification | `CR` | **15%** | 3 hrs | 60 items (AI) |
| **Day 3** | Aircraft Power Plant | `PP` | **20%** | 4 hrs | 60 items (AI) |
| **Day 3** | Engineering Economics and Management, Laws and Ethics | `EE` | **10%** | 3 hrs | 60 items (AI) |
| **Total** | **6 PRC AELE Subjects** | — | **100%** | **3 Days** | **379 active items** |

## Excel / JSON Dataset Template & AE-Prepware Compatibility

A compatible Excel template is included at **`database/AE-Reviewer-Template.xlsx`** (and can be downloaded directly inside the app under **Question Bank → Download Excel Template (.xlsx)**). A full Excel copy of the bundled starter bank is also available at **`database/AE-Foundations-Dataset.xlsx`**.

### Template Columns (`Questions` Sheet)

| Column | Required | Notes |
| :--- | :---: | :--- |
| `Subject` | Optional* | Valid PRC AELE Subject Name or Code (`MA`, `AD`, `ST`, `CR`, `PP`, `EE`). *If blank, imports into the active subject tab.* |
| `Topic` | Optional | Sub-topic (e.g., `Compressible Flow`, `Beam Bending`, `PD 1570`) |
| `Question` | **Yes** | Question stem (supports multi-line statements) |
| `Choice A` | **Yes** | Option A text |
| `Choice B` | **Yes** | Option B text |
| `Choice C` | Optional | Option C text |
| `Choice D` | Optional | Leave blank for 3-choice items |
| `Correct Answer` | **Yes** | `A`, `B`, `C`, or `D` (also accepts `1`–`4` or exact choice text) |
| `Explanation` | Optional | Shown in Study Mode and Review |
| `Reference` | Optional | Textbook, handbook, or statute locator |
| `Source` | Optional | Provenance tag (`IN` Instructor, `AI` Foundation, `Custom`) |
| `ID` | Optional | Auto-generated if omitted |

- **Import:** Upload `.xlsx`, `.xls`, `.csv`, `.json`, or **`AE-Prepware` `bank.json`** files with **Append** or **Replace existing subject** modes.
- **Export:** Export any single subject or the full question bank to `.xlsx` or `.json`.

## Key Features

- **Minimalistic White & Navy UI**: High-contrast white study surfaces, deep aviation navy navigation shell, bespoke `AE` airfoil desktop icon (`build/icon.svg` / `.ico` / `.png`), and dedicated vector icons for all 6 AE subjects.
- **Spaced Repetition & Active Recall**: 4-box Leitner mastery tracking (`New` / `Weak` / `Learning` / `Mastered`), randomized A–D answer choices, **Think-First** cover-choices mode (`Space`), automatic missed-question re-queueing with shuffled options, Trouble Item detection, confidence scheduling (`1`–`4` with auto-advance), inline memory cues, topic retention & results drill-down, daily goal, and study streak.
- **PRC Weighted Practice Benchmark**: Computes your weighted practice average across attempted subjects using official PRC weights (PD 1570 Section 17 reference: 75% overall, 50% subject floor).
- **Study & Practice Exam Modes**: Instant feedback & explanations in Study Mode; timed PRC-style mock sessions (20 / 50 / 100 / custom items, Day 1 / Day 2 / Day 3 quick selectors), `Hint (-1 Wrong)` (`H`), per-question `Retry` (`R`), `Flag` (`F`), personal notes, collapsible Question Grid, pause curtain, and printable score reports.
- **AE Scientific Calculator & Quick Formulas (`Alt+C`)**: Built-in scientific calculator (`sin`, `cos`, `tan`, `DEG/RAD`, `√`, `x²`, `xʸ`, `ln`, `log`, `π`, `e`) with curated ISA, Aerodynamics, Compressible Flow, Structures, Power Plant, Weight & Balance, and Engineering Economy quick formula cards.
- **100% Offline Desktop Storage**: Saves progress, schedules, notes, flags, and imported decks locally to `%APPDATA%\AE-Reviewer\ae-reviewer-data.json`.

## Running, Testing & Building on Windows 10 / 11

- **Quick Run (Desktop App):** Double-click `RUN_WINDOWS.bat` (or `npm install && npm start`).
- **Quick Run (Streamlit Test Bank Hub):** Double-click `RUN_HUB.bat` (or `pip install -r hub/requirements.txt && streamlit run hub/app.py`). See [`hub/README.md`](hub/README.md) for Streamlit Community Cloud deployment.
- **Offline Desktop Sync:** Open **Question Bank → Sync Now** (or import `database/bank-sync.json` offline) and use **Settings → Progress Backup** to transfer or merge progress across devices.
- **Run Automated Tests:** `npm test` and `python3 -m unittest discover -s tests -p "test_*.py"`
- **Build Production Web Bundle:** `npm run build`
- **Build Windows Installer & Portable `.exe`:** Double-click `BUILD_WINDOWS.bat` (or `npm install && npm run dist:win`).
- **GitHub Releases:** Pushing a `v*` tag runs `npm test` and builds `AE-Reviewer-<ver>-Setup.exe` and `AE-Reviewer-<ver>-Portable.exe` via GitHub Actions on `windows-latest`, publishing them to GitHub Releases.
