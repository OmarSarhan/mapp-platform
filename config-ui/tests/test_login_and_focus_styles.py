"""Regression checks for login scrollability and focus ring contrast in app.css."""

from __future__ import annotations

import pathlib
import re
import unittest

STYLESHEET = pathlib.Path(__file__).resolve().parent.parent / "static" / "app.css"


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


class LoginAndFocusStyleTests(unittest.TestCase):
    def setUp(self) -> None:
        self.css = STYLESHEET.read_text(encoding="utf-8")

    def test_login_shell_scrolls_and_panel_uses_safe_centering(self) -> None:
        login_shell_rules = re.findall(r"\.login-shell\{([^}]*)\}", self.css)
        self.assertTrue(login_shell_rules)
        latest = login_shell_rules[-1]
        self.assertIn("min-height:100dvh", latest)
        self.assertIn("overflow-y:auto", latest)

        login_panel_match = re.search(r"\.login-shell \.login-panel\{([^}]*)\}", self.css)
        self.assertIsNotNone(login_panel_match)
        self.assertIn("margin:auto", login_panel_match.group(1))

    def test_focus_ring_uses_high_contrast_opaque_brand_color(self) -> None:
        self.assertNotIn("#3165d480", self.css)
        self.assertNotIn("#3165d440", self.css)

        focus_visible_match = re.search(
            r"button:focus-visible[^{]*\{([^}]*)\}",
            self.css,
        )
        self.assertIsNotNone(focus_visible_match)
        self.assertIn("outline:3px solid var(--brand)", focus_visible_match.group(1))
        self.assertIn("outline-offset:2px", focus_visible_match.group(1))

        brand = re.search(r"--brand:(#[0-9a-fA-F]{6})", self.css).group(1)
        white = re.search(r"--white:(#[0-9a-fA-F]{6})", self.css).group(1)
        paper = re.search(r"--paper:(#[0-9a-fA-F]{6})", self.css).group(1)
        self.assertGreaterEqual(_contrast_ratio(brand, white), 3.0)
        self.assertGreaterEqual(_contrast_ratio(brand, paper), 3.0)


if __name__ == "__main__":
    unittest.main()
