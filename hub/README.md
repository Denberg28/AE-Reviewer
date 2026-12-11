# AE Reviewer — Streamlit Test Bank Hub

Central repository for managing the PRC AELE test bank and syncing updates to offline **AE Reviewer** Windows desktop installations.

## Quick Start (Local / School LAN)

```bash
pip install -r hub/requirements.txt
streamlit run hub/app.py
```

Or double-click **`RUN_HUB.bat`** on Windows.

## Deploy to Streamlit Community Cloud

1. Go to [share.streamlit.io](https://share.streamlit.io) and connect **`Denberg28/AE-Reviewer`**.
2. Set **Main file path** to `hub/app.py` and **Branch** to `main`.
3. Add **Secrets** (TOML) under App Settings:
   ```toml
   AE_HUB_ADMIN_PASSCODE = "your-strong-faculty-passcode"
   GITHUB_TOKEN = "ghp_your_repo_write_token"
   GITHUB_REPO = "Denberg28/AE-Reviewer"
   GITHUB_BRANCH = "main"
   ```
   - `AE_HUB_ADMIN_PASSCODE` protects the **Manage & Publish** tab.
   - `GITHUB_TOKEN` (optional) enables atomic GitHub commits whenever faculty save/import questions so every offline desktop app can pull the updated `database/bank-sync.json` immediately.

## Offline Desktop Sync Flow

- **Online 1-Click Sync**: In AE Reviewer Desktop → **Question Bank** → **Sync Now**. Pulls `database/bank-sync.json` over HTTPS while keeping personal mastery, notes, flags, and custom questions untouched.
- **Fully Offline (USB / File)**: Download `AE-Bank-Sync-v*.json` (or `.xlsx`) from the **Sync Hub** tab and import it via **Question Bank → Import File**.
- **Device-to-Device Progress Transfer**: Export `ae-reviewer-progress.json` from **Settings → Progress Backup**, inspect or merge two devices in the Hub's **Progress Transfer** tab, and import back on the target PC.

---
Developed by **Engr. Marlou T. Dy, MSc** · Licensed exclusively for **Aeronautical Academy of the Philippines (AAP), Inc.** · Built via **Antigravity Neon** (2026)
