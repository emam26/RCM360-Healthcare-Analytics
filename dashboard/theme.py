"""Load the shared dashboard styles."""

from pathlib import Path

import streamlit as st


def apply_theme() -> None:
    st.html(Path(__file__).with_name("soft_ui.css"))
