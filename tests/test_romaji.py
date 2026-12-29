"""The converter in Python, and its copy in JavaScript, give the expected kana."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

from app.services.romaji import romaji_error, romaji_to_hiragana, romaji_to_katakana

TESTS_DIR = Path(__file__).parent
CASES = json.loads((TESTS_DIR / "romaji_cases.json").read_text(encoding="utf-8"))


class RomajiTest(unittest.TestCase):
    def test_python(self):
        for script, convert in (("hiragana", romaji_to_hiragana), ("katakana", romaji_to_katakana)):
            for romaji, kana in CASES[script].items():
                with self.subTest(script=script, romaji=romaji):
                    self.assertEqual(convert(romaji), kana)

    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_javascript(self):
        result = subprocess.run(
            ["node", str(TESTS_DIR / "romaji_test.js")], capture_output=True, text=True
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_romaji_error(self):
        for romaji in [*CASES["hiragana"], *CASES["katakana"], "genki desu ka?"]:
            with self.subTest(romaji=romaji):
                self.assertIsNone(romaji_error(romaji))
        for romaji in ["", "   ", "-", "?", "hola!<b>", 'a" b', "さくら", "sak", "la", "hon2"]:
            with self.subTest(romaji=romaji):
                self.assertIsNotNone(romaji_error(romaji))


if __name__ == "__main__":
    unittest.main()
