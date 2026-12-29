"""Word CRUD API endpoints."""
import csv
import io
import re

from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import ValidationError
from sqlalchemy.orm import Session, selectinload
from starlette.concurrency import run_in_threadpool

from app.database import get_db
from app.models.word import Word
from app.schemas.word import SuggestRequest, WordCreate, WordOut, WordUpdate
from app.services.category_service import CategoryService
from app.services.romaji import (
    detect_kana_script,
    katakana_to_hiragana,
    romaji_to_hiragana,
    romaji_to_katakana,
)
from app.services.suggest import suggest_categories
from app.services.tts import synthesize_japanese
from app.services.word_service import WordService

router = APIRouter(prefix="/api/words", tags=["words"])

# Japanese kana ranges (hiragana, katakana, and the chōon mark)
_KANA_RE = re.compile(r"^[\u3041-\u309F\u30A1-\u30FA\u30FC]+$")


@router.post("/", response_model=WordOut, status_code=201)
def create_word(data: WordCreate, db: Session = Depends(get_db)):
    """Add a new vocabulary word."""
    return WordService.create(db, data)


@router.get("/", response_model=list[WordOut])
def list_words(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1),
    category: list[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    """List all words with optional pagination and category filter.

    Multiple `category` params use OR logic (words in any selected category),
    consistent with `/random`.
    """
    categories = [c for c in (category or []) if c and c.strip()]
    return WordService.get_all(db, skip=skip, limit=limit, categories=categories or None)


@router.post("/suggest")
def suggest_word_categories(data: SuggestRequest):
    """Suggest categories for a word based on heuristics (no storage).

    Accepts optional romaji/translation/note; returns a list of category
    names. Does not create anything.
    """
    romaji = (data.romaji or "").strip()
    translation = (data.translation or "").strip()
    if not romaji and not translation:
        raise HTTPException(status_code=422, detail="Envía romaji o traducción.")
    return {"categories": suggest_categories(romaji, translation, data.note)}


@router.post("/categorize")
def categorize_uncategorized(db: Session = Depends(get_db)):
    """Assign heuristic categories to all words that currently have none."""
    uncategorized = (
        db.query(Word).options(selectinload(Word.categories))
        .filter(~Word.categories.any())
        .all()
    )
    updated = 0
    for word in uncategorized:
        cats = suggest_categories(word.romaji, word.translation, word.note)
        if cats:
            word.categories = [CategoryService.get_or_create(db, c) for c in cats]
            updated += 1
    db.commit()
    return {
        "scanned": len(uncategorized),
        "updated": updated,
        "skipped": len(uncategorized) - updated,
    }


@router.get("/random", response_model=WordOut)
def random_word(
    category: list[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    """Get a random word for practice, optionally filtered by categories."""
    word = WordService.get_random(db, categories=category)
    if word is None:
        raise HTTPException(status_code=404, detail="No hay palabras disponibles. Añade algunas primero.")
    return word


@router.put("/{word_id}", response_model=WordOut)
def update_word(word_id: int, data: WordUpdate, db: Session = Depends(get_db)):
    """Update a word's details."""
    word = WordService.update(db, word_id, data)
    if word is None:
        raise HTTPException(status_code=404, detail="Palabra no encontrada.")
    return word


@router.delete("/{word_id}", status_code=204)
def delete_word(word_id: int, db: Session = Depends(get_db)):
    """Delete a word by ID."""
    if not WordService.delete(db, word_id):
        raise HTTPException(status_code=404, detail="Palabra no encontrada.")


@router.get("/hiragana/tts")
async def tts_hiragana(kana: str = Query(..., min_length=1, max_length=4)):
    """Generate Japanese TTS audio for a kana syllable or short word."""
    kana = kana.strip()
    if not kana:
        raise HTTPException(status_code=400, detail="Sílaba inválida.")
    if not _KANA_RE.fullmatch(kana):
        raise HTTPException(status_code=400, detail="El texto debe ser kana (hiragana o katakana).")

    try:
        audio = await run_in_threadpool(synthesize_japanese, kana)
    except Exception:
        raise HTTPException(status_code=503, detail="Audio no disponible ahora mismo. Prueba de nuevo.")

    return StreamingResponse(
        io.BytesIO(audio),
        media_type="audio/mpeg",
        headers={"Access-Control-Allow-Origin": "*"},
    )


@router.get("/{word_id}/tts")
async def tts_word(word_id: int, db: Session = Depends(get_db)):
    """Generate Japanese TTS audio for a word."""
    word = db.query(Word).filter(Word.id == word_id).first()
    if word is None:
        raise HTTPException(status_code=404, detail="Palabra no encontrada.")

    # TTS engines read hiragana more reliably than katakana
    kana = word.hiragana
    if detect_kana_script(kana) == "katakana":
        kana = katakana_to_hiragana(kana)

    try:
        audio = await run_in_threadpool(synthesize_japanese, kana)
    except Exception:
        raise HTTPException(status_code=503, detail="Audio no disponible ahora mismo. Prueba de nuevo.")

    return StreamingResponse(
        io.BytesIO(audio),
        media_type="audio/mpeg",
        headers={"Access-Control-Allow-Origin": "*"},
    )


@router.get("/export", response_class=StreamingResponse)
def export_words(db: Session = Depends(get_db)):
    """Export all words as a CSV file."""
    words = WordService.get_all(db, skip=0, limit=100000)

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["romaji", "translation", "note", "categories", "script"])

    for word in words:
        writer.writerow([
            word.romaji,
            word.translation,
            word.note or "",
            ",".join(c.name for c in word.categories),
            detect_kana_script(word.hiragana),
        ])

    output.seek(0)
    filename = "mochi_words.csv"

    return StreamingResponse(
        output,
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


def _read_csv(content: bytes) -> list[tuple[int, dict[str, str]]]:
    """Parse an uploaded CSV into (line number, row) pairs.

    Accepts what spreadsheets save: UTF-8 with or without BOM, Latin-1, and
    either commas or semicolons (Excel in Spanish) as separator.
    """
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = content.decode("latin-1")

    header = text.lstrip().partition("\n")[0]
    delimiter = ";" if header.count(";") > header.count(",") else ","
    reader = csv.DictReader(io.StringIO(text.lstrip(), newline=""), delimiter=delimiter)

    try:
        reader.fieldnames = [(name or "").strip().lower() for name in reader.fieldnames or []]
        if not {"romaji", "translation"} <= set(reader.fieldnames):
            raise HTTPException(
                status_code=400,
                detail="El CSV debe tener al menos las columnas «romaji» y «translation».",
            )
        # Extra cells come under the None key; missing ones have a None value
        return [
            (reader.line_num, {k: (v or "").strip() for k, v in row.items() if k is not None})
            for row in reader
        ]
    except csv.Error:
        raise HTTPException(status_code=400, detail="El archivo no es un CSV válido.")


def _describe_error(exc: ValidationError) -> str:
    """Turn the first validation error of a CSV row into a message in Spanish."""
    error = exc.errors()[0]
    field = error["loc"][0]
    if error["type"] == "string_too_short":
        return f"falta «{field}»"
    if error["type"] == "string_too_long":
        return f"«{field}» admite como máximo {error['ctx']['max_length']} caracteres"
    if error["type"] == "literal_error":
        return "«script» debe ser hiragana o katakana"
    return error["msg"].removeprefix("Value error, ")


@router.post("/import")
async def import_words(file: UploadFile, db: Session = Depends(get_db)):
    """Import words from a CSV file.

    Valid rows are saved together in one transaction. Rows that repeat a word
    are skipped, and invalid ones are reported by line without stopping the rest.
    """
    if file.content_type not in {"text/csv", "application/vnd.ms-excel", "application/octet-stream"}:
        raise HTTPException(status_code=400, detail="El archivo debe ser un CSV válido.")

    content = await file.read()
    if not content.strip():
        raise HTTPException(status_code=400, detail="El archivo está vacío.")

    # Compare in hiragana so a word counts as repeated in either script. The
    # romaji is compared too, for spellings read differently in each one.
    known: set[str] = set()
    for word in WordService.get_all(db, skip=0, limit=100000):
        known |= {katakana_to_hiragana(word.hiragana), word.romaji}

    created = 0
    skipped = 0
    errors: list[dict[str, int | str]] = []
    for line, row in _read_csv(content):
        if not any(row.values()):
            continue

        try:
            data = WordCreate(
                romaji=row["romaji"],
                translation=row["translation"],
                note=row.get("note") or None,
                categories=[row.get("categories") or ""],
                script=(row.get("script") or "hiragana").lower(),
            )
        except ValidationError as exc:
            errors.append({"line": line, "detail": _describe_error(exc)})
            continue

        convert = romaji_to_katakana if data.script == "katakana" else romaji_to_hiragana
        keys = {katakana_to_hiragana(convert(data.romaji)), data.romaji}
        if keys & known:
            skipped += 1
            continue

        # Auto-fill categories from heuristics when the column is empty
        if not data.categories:
            data.categories = suggest_categories(data.romaji, data.translation, data.note)

        WordService.create(db, data, commit=False)
        known |= keys
        created += 1

    db.commit()
    return {"imported": created, "skipped": skipped, "invalid": len(errors), "errors": errors[:20]}
