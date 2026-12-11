"""Streamlit Community Cloud root entrypoint for AE Reviewer Test Bank Hub."""

from pathlib import Path
import runpy

runpy.run_path(str(Path(__file__).resolve().parent / "hub" / "app.py"), run_name="__main__")
