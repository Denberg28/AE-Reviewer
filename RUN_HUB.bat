@echo off
title AE Reviewer - Test Bank Sync Hub
cd /d "%~dp0"
echo Starting AE Reviewer Test Bank Hub (Streamlit)...
python -m pip install -q -r hub\requirements.txt
python -m streamlit run hub\app.py
pause
