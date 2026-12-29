"""Pages load everything from the app itself, and fonts are cached for long."""
import re
import unittest
from unittest.mock import patch

from app.services import tts
from tests.base import ApiTestCase


class AssetsTest(ApiTestCase):
    def test_pages_only_use_local_files_that_exist(self):
        for page in ("/", "/katakana", "/kana", "/add"):
            html = self.client.get(page).text
            for url in re.findall(r'<(?:link|script|img)\b[^>]*?(?:href|src)="([^"]+)"', html):
                with self.subTest(page=page, url=url):
                    self.assertTrue(url.startswith("/static/"))
                    self.assertEqual(self.client.get(url).status_code, 200)

    def test_fonts(self):
        css = self.client.get("/static/css/style.css").text
        self.assertNotIn("http", css)
        fonts = re.findall(r"url\('\.\./(fonts/[^']+)'\)", css)
        self.assertEqual(len(fonts), 3)
        for font in fonts:
            with self.subTest(font=font):
                response = self.client.get(f"/static/{font}")
                self.assertEqual(response.status_code, 200)
                self.assertIn("max-age=31536000", response.headers["cache-control"])

    def test_waiting_for_the_audio_has_a_limit(self):
        with patch.object(tts, "gTTS", side_effect=RuntimeError) as gtts:
            with self.assertRaises(RuntimeError):
                tts.synthesize_japanese("てすと")
        self.assertIsNotNone(gtts.call_args.kwargs["timeout"])


if __name__ == "__main__":
    unittest.main()
