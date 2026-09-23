"""Text-to-Speech (TTS) utilities for Japanese audio.

Uses gTTS (requires internet) with an in-memory cache. When gTTS is
unavailable (offline, quota, etc.) the endpoints return an empty audio
response and the client falls back to the browser's built-in speech
synthesis, which needs no network.
"""
from __future__ import annotations

import io
import logging
from functools import lru_cache

logger = logging.getLogger(__name__)

try:
    from gtts import gTTS
except ImportError:  # pragma: no cover
    gTTS = None


def _normalize_tts_text(text: str) -> str:
    return text.strip().lower()


@lru_cache(maxsize=512)
def _synthesize_cached(text: str) -> bytes:
    if gTTS is None:
        raise RuntimeError("gTTS no está disponible")
    tts = gTTS(text=text, lang="ja", slow=False)
    buffer = io.BytesIO()
    tts.write_to_fp(buffer)
    buffer.seek(0)
    return buffer.read()


def synthesize_japanese(text: str) -> bytes:
    """Return MP3 bytes for a Japanese text string.

    Raises:
        RuntimeError: if gTTS is missing or the synthesis fails (offline).
    """
    normalized = _normalize_tts_text(text)
    return _synthesize_cached(normalized)
