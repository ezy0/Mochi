"""The help table, which the single kana practice reads, has every kana."""
import re
import unittest

from fastapi.testclient import TestClient

from app.main import app
from app.services.romaji import romaji_to_hiragana

BASIC = "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん"
MARKED = "がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ"
COMBINED = [i + y for i in "きぎしじちぢにひびぴみり" for y in "ゃゅょ"]


class KanaPageTest(unittest.TestCase):
    def test_table_is_complete(self):
        response = TestClient(app).get("/kana")
        self.assertEqual(response.status_code, 200)
        cells = re.findall(
            r'class="hiragana">([^<]+)</span><span class="romaji">([^<]+)<', response.text
        )
        self.assertCountEqual([kana for kana, _ in cells], [*BASIC, *MARKED, *COMBINED])
        for kana, romaji in cells:
            with self.subTest(kana=kana):
                self.assertEqual(romaji_to_hiragana(romaji), kana)


if __name__ == "__main__":
    unittest.main()
