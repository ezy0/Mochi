"""Pydantic schemas for the word practice."""
from typing import Literal

from pydantic import BaseModel

from app.schemas.word import WordOut

# Reading a word in each script, or recalling it from its meaning in Spanish.
Exercise = Literal["hiragana", "katakana", "meaning"]


class NextWord(BaseModel):
    """The word to ask, and how many are left today with the same filters."""

    word: WordOut
    due: int
    new: int


class AnswerIn(BaseModel):
    """An answer given to a word."""

    word_id: int
    exercise: Exercise
    correct: bool


class AnswerOut(BaseModel):
    """When the word will be asked again: in how many days, 0 being this session."""

    days: int
