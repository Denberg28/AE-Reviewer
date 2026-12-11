"""
AE Reviewer — Test Bank Repository & Offline Sync Hub (Streamlit)

Developed by: Engr. Marlou T. Dy, MSc
Licensed exclusively for: Aeronautical Academy of the Philippines (AAP), Inc.
Built via Antigravity Neon (2026)
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import pandas as pd
import streamlit as st

HUB_DIR = Path(__file__).resolve().parent
if str(HUB_DIR) not in sys.path:
    sys.path.insert(0, str(HUB_DIR))

from bank_io import (
    LETTERS,
    SUBJECT_BY_ID,
    SUBJECT_ORDER,
    SUBJECTS,
    audit_bank,
    balance_subject_choices,
    build_sync_payload,
    export_questions_to_xlsx_bytes,
    load_all_questions,
    load_existing_sync_meta,
    merge_progress_backups,
    parse_uploaded_dataset,
    publish_bank_to_github,
    save_bank_files,
    shuffle_question_choices_deterministic,
    summarize_progress_backup,
    verify_admin_passcode,
)

DEFAULT_REPO = "Denberg28/AE-Reviewer"
DEFAULT_BRANCH = "main"


def get_secret(key: str, default: str = "") -> str:
    try:
        if key in st.secrets:
            return str(st.secrets[key])
    except Exception:
        pass
    return os.environ.get(key, default)


st.set_page_config(
    page_title="AE Reviewer — Test Bank Hub",
    page_icon="✈️",
    layout="wide",
    initial_sidebar_state="expanded",
)

# Minimalist White & Navy Blue styling matching AE Reviewer Desktop
st.markdown(
    """
    <style>
      [data-testid="stSidebar"] {
        background-color: #0B1F44;
        color: #FFFFFF;
      }
      [data-testid="stSidebar"] * {
        color: #FFFFFF;
      }
      [data-testid="stSidebar"] code {
        background-color: rgba(255, 255, 255, 0.14) !important;
        color: #FFFFFF !important;
        border-radius: 4px;
        padding: 1px 6px;
      }
      [data-testid="stMetricValue"] {
        font-size: 1.55rem !important;
      }
      [data-testid="stSidebar"] .stRadio label {
        padding: 6px 10px;
        border-radius: 6px;
      }
      .hub-card {
        background: #FFFFFF;
        border: 1px solid #E1E7F2;
        border-top: 3px solid #0B1F44;
        border-radius: 10px;
        padding: 18px 20px;
        margin-bottom: 14px;
      }
      .hub-license-card {
        background: #FFFFFF;
        border: 1px solid #E1E7F2;
        border-left: 4px solid #0B1F44;
        border-radius: 10px;
        padding: 18px 20px;
        margin-bottom: 14px;
      }
      .hub-pill {
        display: inline-block;
        background: #EBF1FA;
        color: #0B1F44;
        font-weight: 700;
        font-size: 12px;
        padding: 2px 10px;
        border-radius: 99px;
      }
      .hub-meta-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
        margin-top: 12px;
      }
      .hub-meta-box {
        background: #F5F8FD;
        border: 1px solid #E1E7F2;
        border-radius: 8px;
        padding: 12px 14px;
      }
      .hub-meta-k {
        font-size: 11px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: #6C7D99;
      }
      .hub-meta-v {
        font-size: 14px;
        font-weight: 700;
        color: #0B1F44;
        margin-top: 2px;
      }
      .q-box {
        background: #FFFFFF;
        border: 1px solid #E1E7F2;
        border-radius: 8px;
        padding: 14px 16px;
        margin-bottom: 10px;
      }
      .q-ans {
        background: #ECFDF3;
        border: 1px solid #86EFAC;
        color: #15803D;
        border-radius: 6px;
        padding: 6px 10px;
        font-weight: 600;
        margin-top: 8px;
      }
    </style>
    """,
    unsafe_allow_html=True,
)


def get_bank_state() -> tuple[list[dict], dict]:
    if "bank_questions" not in st.session_state:
        st.session_state.bank_questions = load_all_questions()
    questions = st.session_state.bank_questions
    payload = build_sync_payload(questions)
    return questions, payload


def reload_bank_from_disk() -> None:
    st.session_state.bank_questions = load_all_questions()


def persist_bank_changes(questions: list[dict], commit_msg: str | None = None) -> tuple[dict, str | None]:
    payload = save_bank_files(questions)
    st.session_state.bank_questions = payload["questions"]

    gh_token = get_secret("GITHUB_TOKEN")
    gh_repo = get_secret("GITHUB_REPO", DEFAULT_REPO)
    gh_branch = get_secret("GITHUB_BRANCH", DEFAULT_BRANCH)
    published_note = None
    if gh_token:
        res = publish_bank_to_github(
            questions=payload["questions"],
            sync_payload=payload,
            repo=gh_repo,
            branch=gh_branch,
            token=gh_token,
            commit_message=commit_msg,
        )
        published_note = f"Published to GitHub ({gh_repo}@{gh_branch}, commit `{res['commitSha'][:7]}`)."
    return payload, published_note


# --- SIDEBAR ---
questions, sync_payload = get_bank_state()
audit = audit_bank(questions)
repo_name = get_secret("GITHUB_REPO", DEFAULT_REPO)
repo_branch = get_secret("GITHUB_BRANCH", DEFAULT_BRANCH)
live_sync_url = f"https://raw.githubusercontent.com/{repo_name}/{repo_branch}/database/bank-sync.json"

with st.sidebar:
    st.markdown("### ✈️ AE Reviewer Hub")
    st.caption("PRC AELE · AAP, Inc.")
    st.divider()

    page = st.radio(
        "Navigation",
        ["Sync Hub", "Browse & Audit", "Progress Transfer", "Manage & Publish", "About"],
        label_visibility="collapsed",
    )

    st.divider()
    st.caption(f"**Bank Version:** `v{sync_payload['bankVersion']}`")
    st.caption(f"**Active Items:** `{sync_payload['totalQuestions']}` across 6 subjects")
    st.caption(f"**Checksum:** `{sync_payload['sha256'][:10]}`")
    if st.session_state.get("is_admin"):
        st.success("Admin Mode Active")
        if st.button("Lock Admin", use_container_width=True):
            st.session_state.is_admin = False
            st.rerun()


# --- PAGE 1: SYNC HUB ---
if page == "Sync Hub":
    st.title("AE Test Bank Repository & Sync Hub")
    st.caption("Central PRC AELE question repository and offline desktop synchronization.")

    c1, c2, c3, c4 = st.columns(4)
    c1.metric("Bank Version", f"v{sync_payload['bankVersion']}")
    c2.metric("Total Questions", sync_payload["totalQuestions"])
    c3.metric("Subjects", f"{sum(1 for s in audit['perSubject'].values() if s['count'] > 0)} / 6")
    c4.metric("Checksum", sync_payload["sha256"][:8])

    st.markdown("### Offline Desktop Sync")
    sync_col1, sync_col2 = st.columns([1.25, 1])

    with sync_col1:
        st.markdown(
            """
            <div class="hub-card">
              <strong>1-Click Online Sync (Inside AE Reviewer Desktop)</strong>
              <p style="margin:6px 0 0;color:#475875;font-size:13.5px;">
                Open <strong>AE Reviewer Desktop → Question Bank → Sync Now</strong>.
                Your desktop app downloads the latest bank over HTTPS and continues working 100% offline while keeping all personal progress, notes, and flags intact.
              </p>
            </div>
            """,
            unsafe_allow_html=True,
        )
        st.text_input("Live Sync URL (pre-configured in AE Reviewer Desktop)", value=live_sync_url, disabled=True)

    with sync_col2:
        st.markdown(
            """
            <div class="hub-card">
              <strong>Offline USB / File Sync Packs</strong>
              <p style="margin:6px 0 0;color:#475875;font-size:13.5px;">
                No internet on the study PC? Download a sync pack below and import it via <strong>Question Bank → Import File</strong>.
              </p>
            </div>
            """,
            unsafe_allow_html=True,
        )
        full_json_bytes = (json.dumps(sync_payload, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
        full_xlsx_bytes = export_questions_to_xlsx_bytes(questions)
        tmpl_xlsx_bytes = export_questions_to_xlsx_bytes([], template_only=True)

        b1, b2 = st.columns(2)
        b1.download_button(
            "Full Sync (.json)",
            data=full_json_bytes,
            file_name=f"AE-Bank-Sync-v{sync_payload['bankVersion']}.json",
            mime="application/json",
            use_container_width=True,
            type="primary",
        )
        b2.download_button(
            "Full Bank (.xlsx)",
            data=full_xlsx_bytes,
            file_name=f"AE-Bank-v{sync_payload['bankVersion']}.xlsx",
            mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            use_container_width=True,
        )
        st.download_button(
            "Blank Excel Template (.xlsx)",
            data=tmpl_xlsx_bytes,
            file_name="AE-Reviewer-Template.xlsx",
            mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            use_container_width=True,
        )

    st.markdown("### PRC AELE Subject Inventory & Per-Subject Sync")
    rows = []
    for sid in SUBJECT_ORDER:
        info = audit["perSubject"][sid]
        d = info["dist"]
        rows.append(
            {
                "Day": info["day"],
                "Code": info["code"],
                "Subject": info["name"],
                "Weight": f"{info['weight']}%",
                "Items": info["count"],
                "Topics": info["topicCount"],
                "A / B / C / D": f"{d[0]} / {d[1]} / {d[2]} / {d[3]}",
            }
        )
    st.dataframe(pd.DataFrame(rows), use_container_width=True, hide_index=True)

    with st.expander("Download Individual Subject Sync Pack"):
        sub_choice = st.selectbox(
            "Choose Subject",
            SUBJECT_ORDER,
            format_func=lambda sid: f"{SUBJECT_BY_ID[sid]['name']} ({audit['perSubject'][sid]['count']} items)",
        )
        sub_qs = [q for q in questions if q.get("subjectId") == sub_choice]
        sub_payload = build_sync_payload(sub_qs, bank_version=sync_payload["bankVersion"])
        sc1, sc2 = st.columns(2)
        sc1.download_button(
            f"Download {SUBJECT_BY_ID[sub_choice]['shortName']} (.json)",
            data=(json.dumps(sub_payload, indent=2, ensure_ascii=False) + "\n").encode("utf-8"),
            file_name=f"AE-{sub_choice}-v{sync_payload['bankVersion']}.json",
            mime="application/json",
            use_container_width=True,
        )
        sc2.download_button(
            f"Download {SUBJECT_BY_ID[sub_choice]['shortName']} (.xlsx)",
            data=export_questions_to_xlsx_bytes(sub_qs),
            file_name=f"AE-{sub_choice}-v{sync_payload['bankVersion']}.xlsx",
            mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            use_container_width=True,
        )


# --- PAGE 2: BROWSE & AUDIT ---
elif page == "Browse & Audit":
    st.title("Browse & Audit Question Bank")
    st.caption("Inspect items, verify answer keys, and check A–D answer balance.")

    a1, a2, a3, a4 = st.columns(4)
    dg = audit["distGlobal"]
    a1.metric("A / B / C / D", f"{dg[0]} / {dg[1]} / {dg[2]} / {dg[3]}")
    a2.metric("Missing Explanations", audit["missingExplanation"])
    a3.metric("Missing References", audit["missingReference"])
    a4.metric("Duplicate IDs", len(audit["duplicateIds"]))

    f1, f2, f3 = st.columns([1.2, 1, 1.4])
    sub_filter = f1.selectbox(
        "Subject",
        ["all"] + SUBJECT_ORDER,
        format_func=lambda x: "All Subjects" if x == "all" else SUBJECT_BY_ID[x]["name"],
    )
    topics_avail = sorted(
        {q.get("topic") or "General" for q in questions if sub_filter == "all" or q.get("subjectId") == sub_filter}
    )
    topic_filter = f2.selectbox("Topic", ["All Topics"] + topics_avail)
    keyword = f3.text_input("Search", placeholder="Keyword, ID, reference, or formula...")

    kw = keyword.strip().lower()
    filtered = []
    for q in questions:
        if sub_filter != "all" and q.get("subjectId") != sub_filter:
            continue
        if topic_filter != "All Topics" and (q.get("topic") or "General") != topic_filter:
            continue
        if kw:
            hay = " ".join(
                [q.get("id", ""), q.get("topic", ""), q.get("question", ""), q.get("explanation", ""), q.get("reference", ""), *q.get("choices", [])]
            ).lower()
            if kw not in hay:
                continue
        filtered.append(q)

    st.caption(f"Showing **{min(len(filtered), 40)}** of **{len(filtered)}** matching items.")

    for q in filtered[:40]:
        sub = SUBJECT_BY_ID.get(q["subjectId"], {})
        ans_idx = int(q.get("correctIndex", 0))
        ans_letter = LETTERS[ans_idx] if 0 <= ans_idx < len(LETTERS) else "A"
        with st.expander(f"[{q['id']}] {sub.get('shortName', q['subjectId'])} · {q.get('topic', 'General')} — {q['question'][:95]}"):
            st.markdown(f"**Question:** {q['question']}")
            for idx, ch in enumerate(q.get("choices", [])):
                ltr = LETTERS[idx] if idx < len(LETTERS) else str(idx + 1)
                if idx == ans_idx:
                    st.markdown(f"- **{ltr}. {ch}** ✅")
                else:
                    st.markdown(f"- {ltr}. {ch}")
            if q.get("explanation"):
                st.info(f"**Explanation:** {q['explanation']}")
            st.caption(f"Answer: **{ans_letter}** · Source: `{q.get('sourceOrigin', 'AI')}` · Ref: {q.get('reference') or '—'}")


# --- PAGE 3: OFFLINE PROGRESS TRANSFER & DIAGNOSTICS ---
elif page == "Progress Transfer":
    st.title("Offline Progress Sync & Diagnostics")
    st.caption("Inspect an offline desktop progress backup or merge progress across two study devices.")

    tab_inspect, tab_merge = st.tabs(["Inspect Backup", "Merge Two Devices"])

    with tab_inspect:
        st.write("In **AE Reviewer Desktop → Settings → Export Backup (.json)**, then upload the file here for a topic-by-subject mastery breakdown.")
        up = st.file_uploader("Upload Progress Backup (.json)", type=["json"], key="inspect_backup_file")
        if up is not None:
            try:
                backup = json.loads(up.getvalue().decode("utf-8"))
                summary = summarize_progress_backup(backup, questions)
                m1, m2, m3, m4, m5 = st.columns(5)
                m1.metric("PRC Weighted Avg", f"{summary['weightedAvg']}%" if summary["weightedAvg"] is not None else "—")
                m2.metric("Mastered", summary["mastered"])
                m3.metric("Weak / Trouble", f"{summary['weak']} / {summary['trouble']}")
                m4.metric("Sessions", summary["sessions"])
                m5.metric("Active Days", summary["activeDays"])

                st.dataframe(pd.DataFrame(summary["perSubject"]), use_container_width=True, hide_index=True)
            except Exception as exc:
                st.error(f"Could not read backup file: {exc}")

    with tab_merge:
        st.write("Studying on both a laptop and a lab PC? Upload both `ae-reviewer-progress.json` files to merge mastery, notes, flags, streaks, and history without losing work.")
        mc1, mc2 = st.columns(2)
        up_a = mc1.file_uploader("Primary Device Backup (.json)", type=["json"], key="merge_a")
        up_b = mc2.file_uploader("Secondary Device Backup (.json)", type=["json"], key="merge_b")

        if up_a is not None and up_b is not None:
            try:
                data_a = json.loads(up_a.getvalue().decode("utf-8"))
                data_b = json.loads(up_b.getvalue().decode("utf-8"))
                merged = merge_progress_backups(data_a, data_b)
                merged_summary = summarize_progress_backup(merged, questions)
                st.success(
                    f"Merged cleanly: {merged_summary['attempted']} attempted items, "
                    f"{merged_summary['mastered']} mastered, {merged_summary['notesCount']} notes, "
                    f"{merged_summary['sessions']} sessions."
                )
                st.download_button(
                    "Download Merged Progress Backup (.json)",
                    data=(json.dumps(merged, indent=2, ensure_ascii=False) + "\n").encode("utf-8"),
                    file_name="ae-reviewer-progress-merged.json",
                    mime="application/json",
                    type="primary",
                )
            except Exception as exc:
                st.error(f"Merge failed: {exc}")


# --- PAGE 4: MANAGE & PUBLISH (ADMIN) ---
elif page == "Manage & Publish":
    st.title("Manage & Publish Test Bank")
    st.caption("Faculty/Admin workspace for updating the repository and publishing new sync versions.")

    expected_passcode = get_secret("AE_HUB_ADMIN_PASSCODE", "aap-admin-2026")
    is_default_pass = expected_passcode == "aap-admin-2026"

    if not st.session_state.get("is_admin"):
        st.info("Enter the faculty admin passcode to add, edit, import, or publish question bank updates.")
        if is_default_pass:
            st.caption("Local dev note: set `AE_HUB_ADMIN_PASSCODE` in Streamlit secrets or environment before public deployment.")
        with st.form("admin_login_form"):
            entered = st.text_input("Admin Passcode", type="password")
            submitted = st.form_submit_button("Unlock Admin Mode", type="primary")
            if submitted:
                if verify_admin_passcode(entered, expected_passcode):
                    st.session_state.is_admin = True
                    st.rerun()
                else:
                    st.error("Invalid passcode.")
        st.stop()

    gh_configured = bool(get_secret("GITHUB_TOKEN"))
    if gh_configured:
        st.success(f"GitHub auto-publish connected (`{repo_name}@{repo_branch}`). Saving changes commits directly to the repository.")
    else:
        st.info("Running in local file mode. Changes save directly to `src/data/questions/*.json` and `database/bank-sync.json`. Add `GITHUB_TOKEN` in Streamlit secrets for direct GitHub publishing.")

    t_add, t_edit, t_import, t_tools = st.tabs(["Add Question", "Edit / Delete", "Bulk Import", "Balance & Publish"])

    with t_add:
        with st.form("add_q_form"):
            c_sub, c_topic, c_src = st.columns([1.3, 1.2, 0.7])
            new_sub = c_sub.selectbox("Subject", SUBJECT_ORDER, format_func=lambda s: SUBJECT_BY_ID[s]["name"])
            new_topic = c_topic.text_input("Topic", placeholder="e.g., Compressible Flow, Beam Bending")
            new_src = c_src.selectbox("Source", ["IN", "AI", "Custom"])
            new_ref = st.text_input("Reference / Locator (optional)", placeholder="e.g., Anderson Ch. 8 / PD 1570")
            new_stem = st.text_area("Question Stem", height=90)
            ch_cols = st.columns(2)
            ch_a = ch_cols[0].text_input("Choice A")
            ch_b = ch_cols[1].text_input("Choice B")
            ch_c = ch_cols[0].text_input("Choice C")
            ch_d = ch_cols[1].text_input("Choice D (optional)")
            r1, r2 = st.columns([0.8, 1.2])
            correct_ltr = r1.selectbox("Correct Answer", LETTERS)
            auto_shuf = r2.checkbox("Randomize A–D slot on save", value=True)
            new_exp = st.text_area("Explanation (optional)", height=70)

            if st.form_submit_button("Add & Save to Repository", type="primary"):
                choices = [c.strip() for c in (ch_a, ch_b, ch_c, ch_d) if c.strip()]
                c_idx = LETTERS.index(correct_ltr)
                if not new_stem.strip() or len(choices) < 2 or c_idx >= len(choices):
                    st.error("Provide a question stem, at least 2 choices, and a valid correct letter.")
                else:
                    entry = {
                        "id": "",
                        "subjectId": new_sub,
                        "topic": new_topic.strip() or "General",
                        "sourceOrigin": new_src,
                        "reference": new_ref.strip(),
                        "question": new_stem.strip(),
                        "choices": choices,
                        "correctIndex": c_idx,
                        "explanation": new_exp.strip(),
                    }
                    if auto_shuf:
                        entry = shuffle_question_choices_deterministic(entry, salt=str(len(questions)))
                    updated = list(questions) + [entry]
                    payload, gh_note = persist_bank_changes(updated, commit_msg=f"Add question to {new_sub}")
                    st.success(f"Saved! Bank is now `v{payload['bankVersion']}` ({payload['totalQuestions']} items).")
                    if gh_note:
                        st.info(gh_note)
                    st.rerun()

    with t_edit:
        e_sub = st.selectbox("Filter Subject", SUBJECT_ORDER, format_func=lambda s: SUBJECT_BY_ID[s]["name"], key="edit_sub")
        sub_items = [q for q in questions if q.get("subjectId") == e_sub]
        if not sub_items:
            st.warning("No questions in this subject.")
        else:
            sel_id = st.selectbox(
                "Select Question",
                [q["id"] for q in sub_items],
                format_func=lambda qid: f"{qid} — {next(x['question'] for x in sub_items if x['id'] == qid)[:85]}",
            )
            target = next(q for q in sub_items if q["id"] == sel_id)
            with st.form("edit_q_form"):
                ed_topic = st.text_input("Topic", value=target.get("topic", ""))
                ed_ref = st.text_input("Reference", value=target.get("reference", ""))
                ed_stem = st.text_area("Question Stem", value=target.get("question", ""), height=90)
                cur_choices = target.get("choices", [])
                ec = st.columns(2)
                ea = ec[0].text_input("Choice A", value=cur_choices[0] if len(cur_choices) > 0 else "")
                eb = ec[1].text_input("Choice B", value=cur_choices[1] if len(cur_choices) > 1 else "")
                ec3 = ec[0].text_input("Choice C", value=cur_choices[2] if len(cur_choices) > 2 else "")
                ed4 = ec[1].text_input("Choice D", value=cur_choices[3] if len(cur_choices) > 3 else "")
                ed_correct = st.selectbox("Correct Answer", LETTERS, index=min(int(target.get("correctIndex", 0)), 3))
                ed_exp = st.text_area("Explanation", value=target.get("explanation", ""), height=70)

                fb1, fb2 = st.columns(2)
                save_btn = fb1.form_submit_button("Save Changes", type="primary", use_container_width=True)
                del_btn = fb2.form_submit_button("Delete Question", use_container_width=True)

                if save_btn:
                    new_ch = [c.strip() for c in (ea, eb, ec3, ed4) if c.strip()]
                    c_idx = LETTERS.index(ed_correct)
                    if not ed_stem.strip() or len(new_ch) < 2 or c_idx >= len(new_ch):
                        st.error("Check question stem, choices, and correct answer.")
                    else:
                        updated = []
                        for q in questions:
                            if q["id"] == sel_id:
                                updated.append(
                                    {
                                        **q,
                                        "topic": ed_topic.strip() or "General",
                                        "reference": ed_ref.strip(),
                                        "question": ed_stem.strip(),
                                        "choices": new_ch,
                                        "correctIndex": c_idx,
                                        "explanation": ed_exp.strip(),
                                    }
                                )
                            else:
                                updated.append(q)
                        payload, gh_note = persist_bank_changes(updated, commit_msg=f"Edit question {sel_id}")
                        st.success(f"Updated `{sel_id}` · Bank `v{payload['bankVersion']}`.")
                        if gh_note:
                            st.info(gh_note)
                        st.rerun()

                if del_btn:
                    updated = [q for q in questions if q["id"] != sel_id]
                    payload, gh_note = persist_bank_changes(updated, commit_msg=f"Remove question {sel_id}")
                    st.warning(f"Deleted `{sel_id}` · Bank `v{payload['bankVersion']}`.")
                    if gh_note:
                        st.info(gh_note)
                    st.rerun()

    with t_import:
        st.write("Upload `.xlsx`, `.csv`, `.json`, or `AE-Prepware bank.json` to bulk-update the official repository.")
        imp_col1, imp_col2 = st.columns(2)
        default_sub = imp_col1.selectbox(
            "Fallback Subject (if blank in file)",
            SUBJECT_ORDER,
            format_func=lambda s: SUBJECT_BY_ID[s]["name"],
        )
        imp_mode = imp_col2.radio("Import Mode", ["Append to existing", "Replace affected subjects"], horizontal=True)
        shuffle_imp = st.checkbox("Randomize A–D choices on imported questions", value=True)
        imp_file = st.file_uploader("Select Dataset File", type=["xlsx", "csv", "json"], key="bulk_imp_file")

        if imp_file is not None:
            try:
                parsed_qs, skipped, fmt = parse_uploaded_dataset(imp_file.name, imp_file.getvalue(), default_subject_id=default_sub)
                st.info(f"Parsed **{len(parsed_qs)}** valid items from `{fmt}` ({skipped} skipped).")
                if parsed_qs:
                    preview_df = pd.DataFrame(
                        [
                            {
                                "Subject": SUBJECT_BY_ID[q["subjectId"]]["shortName"],
                                "Topic": q["topic"],
                                "Question": q["question"][:80],
                                "Answer": LETTERS[q["correctIndex"]],
                            }
                            for q in parsed_qs[:15]
                        ]
                    )
                    st.dataframe(preview_df, use_container_width=True, hide_index=True)

                    if st.button(f"Commit {len(parsed_qs)} Imported Items", type="primary"):
                        to_add = (
                            [shuffle_question_choices_deterministic(q, salt=imp_file.name) for q in parsed_qs]
                            if shuffle_imp
                            else parsed_qs
                        )
                        affected = {q["subjectId"] for q in to_add}
                        if imp_mode.startswith("Replace"):
                            base = [q for q in questions if q["subjectId"] not in affected]
                        else:
                            base = list(questions)
                        payload, gh_note = persist_bank_changes(base + to_add, commit_msg=f"Import {len(to_add)} questions from {imp_file.name}")
                        st.success(f"Imported {len(to_add)} items · Bank `v{payload['bankVersion']}` ({payload['totalQuestions']} total).")
                        if gh_note:
                            st.info(gh_note)
                        st.rerun()
            except Exception as exc:
                st.error(f"Import error: {exc}")

    with t_tools:
        st.subheader("Answer Balance & Sync Manifest")
        bal_sub = st.selectbox(
            "Target Scope",
            ["all"] + SUBJECT_ORDER,
            format_func=lambda s: "All Subjects (Full Bank)" if s == "all" else SUBJECT_BY_ID[s]["name"],
        )
        tc1, tc2 = st.columns(2)
        if tc1.button("Randomize & Balance A–D Choices", use_container_width=True):
            balanced = balance_subject_choices(questions, None if bal_sub == "all" else bal_sub)
            payload, gh_note = persist_bank_changes(balanced, commit_msg="Rebalance A-D answer choices")
            st.success(f"Rebalanced choices · Bank `v{payload['bankVersion']}`.")
            if gh_note:
                st.info(gh_note)
            st.rerun()

        if tc2.button("Regenerate Sync Package & Reload", type="primary", use_container_width=True):
            payload, gh_note = persist_bank_changes(questions, commit_msg="Refresh bank-sync manifest")
            reload_bank_from_disk()
            st.success(f"Sync package refreshed (`v{payload['bankVersion']}`).")
            if gh_note:
                st.info(gh_note)
            st.rerun()


# --- PAGE 5: ABOUT ---
elif page == "About":
    st.title("About")
    st.caption("Application details, authorship, and institutional licensing.")

    st.markdown(
        f"""
        <div class="hub-card">
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
            <strong style="font-size:20px;color:#0B1F44;">AE Reviewer — Test Bank Hub</strong>
            <span class="hub-pill">Bank v{sync_payload['bankVersion']}</span>
          </div>
          <p style="margin:6px 0 0;color:#475875;">
            Central Philippine Aeronautical Engineers Licensure Examination (PRC AELE) question bank repository and offline desktop sync hub.
          </p>
          <div class="hub-meta-grid">
            <div class="hub-meta-box">
              <div class="hub-meta-k">Developed By</div>
              <div class="hub-meta-v">Engr. Marlou T. Dy, MSc</div>
            </div>
            <div class="hub-meta-box">
              <div class="hub-meta-k">Licensed For</div>
              <div class="hub-meta-v">Aeronautical Academy of the Philippines (AAP), Inc.</div>
            </div>
            <div class="hub-meta-box">
              <div class="hub-meta-k">Built Via</div>
              <div class="hub-meta-v">Antigravity Neon</div>
            </div>
            <div class="hub-meta-box">
              <div class="hub-meta-k">Year</div>
              <div class="hub-meta-v">2026</div>
            </div>
          </div>
        </div>

        <div class="hub-license-card">
          <strong style="font-size:15px;color:#0B1F44;">Institutional License &amp; Authorized Use</strong>
          <p style="margin:8px 0 6px;color:#0B1F44;font-size:14px;">
            This software and repository hub are licensed exclusively for the authorized academic, faculty, and student licensure review use of
            <strong>Aeronautical Academy of the Philippines (AAP), Inc.</strong>
          </p>
          <p style="margin:0;color:#475875;font-size:13px;">
            Unauthorized copying, public redistribution, resale, or external commercial deployment outside the Aeronautical Academy of the Philippines (AAP), Inc. is strictly prohibited without prior written authorization.
          </p>
        </div>
        """,
        unsafe_allow_html=True,
    )
    st.caption("© 2026 Engr. Marlou T. Dy, MSc · Licensed exclusively for Aeronautical Academy of the Philippines (AAP), Inc. · Built via Antigravity Neon")
