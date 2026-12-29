"""Word practice API endpoints."""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.practice import AnswerIn, AnswerOut, Exercise, NextWord
from app.services.practice_service import PracticeService

router = APIRouter(prefix="/api/practice", tags=["practice"])


@router.get("/next", response_model=NextWord)
def next_word(
    exercise: Exercise,
    category: list[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    """Get the next word to practise, optionally filtered by categories."""
    result = PracticeService.next_word(db, exercise, category)
    if result is None:
        raise HTTPException(status_code=404, detail="No hay palabras disponibles. Añade algunas primero.")
    word, due, new = result
    return {"word": word, "due": due, "new": new}


@router.post("/answers", response_model=AnswerOut, status_code=201)
def save_answer(data: AnswerIn, db: Session = Depends(get_db)):
    """Save an answer and schedule the next review of the word."""
    days = PracticeService.record(db, data.word_id, data.exercise, data.correct)
    if days is None:
        raise HTTPException(status_code=404, detail="Palabra no encontrada.")
    return {"days": days}
