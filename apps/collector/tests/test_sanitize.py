from __future__ import annotations

import json
from pathlib import Path

import pytest

from ai_office_collector.sanitize import (
    clean_text,
    is_plain_text,
    one_line,
    slug,
    utf16_len,
)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (None, None),
        ("   ", None),
        ("  hello\n\tworld  ", "hello world"),
        ("bell\x07char", "bell char"),
        ("rtl\u202etrick", "rtl trick"),
        ("url bot123456:AAH" + "x" * 30, "url [redacted]"),
        ("key sk-" + "a" * 24, "key [redacted]"),
        ("ghp_" + "A" * 30, "[redacted]"),
        ("mail me at someone@example.com", "mail me at [redacted]"),
        ("chat -1001234567890 here", "chat [redacted] here"),
        ("sha " + "ab" * 20, "sha [redacted]"),
        ("api_key=hunter2 rest", "[redacted] rest"),
        ("cron 5 8,14,20 * * *", "cron 5 8,14,20 * * *"),
        ("version 0.21.6 at 12:00", "version 0.21.6 at 12:00"),
        (42, "42"),
    ],
)
def test_clean_text(raw, expected):
    assert clean_text(raw, 160) == expected


def test_clean_text_truncates_with_ellipsis():
    out = clean_text("x" * 10 + " " + "y" * 10, 12)
    assert out is not None and len(out) <= 12 and out.endswith("…")


@pytest.mark.parametrize(
    ("raw", "expected"),
    [("oh-scan-A", "oh-scan-a"), ("Daily digest!", "daily-digest"), ("***", "item")],
)
def test_slug(raw, expected):
    assert slug(raw) == expected


def test_clean_text_clamps_in_utf16_units_like_zod():
    emoji = "🙂"
    out = clean_text(emoji * 100, 11)
    assert out == emoji * 5 + "…"
    assert utf16_len(out) == 11
    assert clean_text(emoji * 5, 10) == emoji * 5


PLAIN_TEXT = json.loads(
    (
        Path(__file__).resolve().parents[3]
        / "packages"
        / "protocol"
        / "test"
        / "fixtures"
        / "plain-text.json"
    ).read_text(encoding="utf-8")
)


@pytest.mark.parametrize("text", PLAIN_TEXT["valid"])
def test_plain_text_matches_zod_valid(text):
    assert is_plain_text(text)


@pytest.mark.parametrize("text", PLAIN_TEXT["invalid"])
def test_plain_text_matches_zod_invalid(text):
    assert not is_plain_text(text)


@pytest.mark.parametrize(("text", "line"), PLAIN_TEXT["normalized"])
def test_one_line_matches_zod(text, line):
    assert one_line(text) == line
    assert is_plain_text(one_line(text))


@pytest.mark.parametrize("text", PLAIN_TEXT["invalid"])
def test_clean_text_output_is_always_plain_text(text):
    assert is_plain_text(clean_text(text, 120) or "")
