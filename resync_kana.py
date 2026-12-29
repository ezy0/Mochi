"""Recompute the kana of stored words after a change in the romaji converter.

    python resync_kana.py           # only lists what would change
    python resync_kana.py --apply   # saves the changes
"""
from __future__ import annotations

import sys

from app.database import SessionLocal
from app.models.category import Category  # noqa: F401  (registers the relationship)
from app.models.word import Word
from app.services.romaji import (
    detect_kana_script,
    romaji_error,
    romaji_to_hiragana,
    romaji_to_katakana,
)


def resync(apply: bool) -> None:
    changed = 0
    with SessionLocal() as db:
        for word in db.query(Word).order_by(Word.id):
            error = romaji_error(word.romaji)
            if error:
                print(f"! {word.id} {word.romaji}: {error} Corrígela en la app.")
                continue
            katakana = detect_kana_script(word.hiragana) == "katakana"
            kana = (romaji_to_katakana if katakana else romaji_to_hiragana)(word.romaji)
            if kana != word.hiragana:
                print(f"  {word.id} {word.romaji}: {word.hiragana} → {kana}")
                word.hiragana = kana
                changed += 1
        if apply:
            db.commit()
    print(f"{changed} palabras {'actualizadas' if apply else 'por actualizar (usa --apply para guardar)'}.")


if __name__ == "__main__":
    resync(apply="--apply" in sys.argv[1:])
