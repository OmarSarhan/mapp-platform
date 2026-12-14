"""Regression tests for OAuth HTML pages dark-theme contrast and error association."""

from __future__ import annotations

import pathlib
import re
import sys
import unittest

MCP_AUTH_DIR = pathlib.Path(__file__).resolve().parent.parent
if str(MCP_AUTH_DIR) not in sys.path:
    sys.path.insert(0, str(MCP_AUTH_DIR))

import pages  # noqa: E402


def _hex_to_rgb(value: str) -> tuple[int, int, int]:
    cleaned = value.lstrip("#")
    if len(cleaned) == 3:
        cleaned = "".join(ch * 2 for ch in cleaned)
    return int(cleaned[0:2], 16), int(cleaned[2:4], 16), int(cleaned[4:6], 16)


def _relative_luminance(rgb: tuple[int, int, int]) -> float:
    channels = []
    for channel in rgb:
        srgb = channel / 255.0
        channels.append(srgb / 12.92 if srgb <= 0.03928 else ((srgb + 0.055) / 1.055) ** 2.4)
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]


def _contrast_ratio(first: str, second: str) -> float:
    l1 = _relative_luminance(_hex_to_rgb(first))
    l2 = _relative_luminance(_hex_to_rgb(second))
    lighter, darker = max(l1, l2), min(l1, l2)
    return (lighter + 0.05) / (darker + 0.05)


class OAuthPagesAccessibilityTests(unittest.TestCase):
    def test_login_page_without_error_is_script_free_and_not_marked_invalid(self) -> None:
        doc = pages.login_page(request_id="req-1", csrf="csrf-1", nonce="nonce-1")
        self.assertNotIn("<script", doc.lower())
        self.assertIn('<meta name="color-scheme" content="light dark">', doc)
        self.assertIn("<main>", doc)
        self.assertIn('<label for="password">Administrator password</label>', doc)
        self.assertIn('id="password"', doc)
        self.assertIn('autocomplete="current-password"', doc)
        self.assertIn("required", doc)
        self.assertNotIn('aria-invalid="true"', doc)
        self.assertNotIn('aria-describedby="password-error"', doc)
        self.assertNotIn('id="password-error"', doc)

    def test_login_page_with_error_associates_alert_and_autofocuses_password(self) -> None:
        doc = pages.login_page(
            request_id="req-1",
            csrf="csrf-1",
            nonce="nonce-1",
            error='Password "wrong" <bad>',
        )
        self.assertNotIn("<script", doc.lower())
        self.assertIn(
            '<p id="password-error" class="error" role="alert">Password &quot;wrong&quot; &lt;bad&gt;</p>',
            doc,
        )
        password_input = re.search(r'<input id="password"[^>]*>', doc)
        self.assertIsNotNone(password_input)
        tag = password_input.group(0)
        self.assertIn('aria-invalid="true"', tag)
        self.assertIn('aria-describedby="password-error"', tag)
        self.assertIn("autofocus", tag)
        self.assertIn("required", tag)

    def test_dark_theme_tokens_and_wcag_contrast_ratios(self) -> None:
        self.assertIn("color-scheme: light dark", pages.STYLE)
        self.assertIn("@media (prefers-color-scheme: dark)", pages.STYLE)
        self.assertIn("light-dark(", pages.STYLE)

        tokens = dict(re.findall(r"(--[a-z-]+):\s*(#[0-9a-fA-F]{3,6})\s*;", pages.STYLE))
        for name in ("--muted-light", "--dt-light", "--error-light"):
            self.assertIn(name, tokens)
            self.assertGreaterEqual(
                _contrast_ratio(tokens[name], "#ffffff"),
                4.5,
                f"{name} fails 4.5:1 on light canvas",
            )
        for name in ("--muted-dark", "--dt-dark", "--error-dark"):
            self.assertIn(name, tokens)
            for dark_bg in ("#121212", "#1e1e1e"):
                self.assertGreaterEqual(
                    _contrast_ratio(tokens[name], dark_bg),
                    4.5,
                    f"{name} fails 4.5:1 on {dark_bg}",
                )
        self.assertGreaterEqual(_contrast_ratio(tokens["--border-light"], "#ffffff"), 3.0)
        self.assertGreaterEqual(_contrast_ratio(tokens["--border-dark"], "#1e1e1e"), 3.0)
        self.assertGreaterEqual(_contrast_ratio(tokens["--focus-light"], "#ffffff"), 3.0)
        self.assertGreaterEqual(_contrast_ratio(tokens["--focus-dark"], "#1e1e1e"), 3.0)


if __name__ == "__main__":
    unittest.main()
