"""Pydantic schemas for Word validation and serialization."""
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, Field, StringConstraints, field_validator

from app.services.romaji import romaji_error

MAX_CATEGORY_LENGTH = 50


def _check_romaji(value: str) -> str:
    error = romaji_error(value)
    if error:
        raise ValueError(error)
    return value


def _clean_categories(names: list[str]) -> list[str]:
    """Normalize category names: lowercase, no blanks and no repeats.

    Commas separate categories (as in the CSV), so they can't be part of a name.
    """
    cleaned: dict[str, None] = {}
    for name in ",".join(names).lower().split(","):
        name = name.strip()
        if len(name) > MAX_CATEGORY_LENGTH:
            raise ValueError(f"Cada categoría admite como máximo {MAX_CATEGORY_LENGTH} caracteres.")
        if name:
            cleaned[name] = None
    return list(cleaned)


Romaji = Annotated[
    str,
    StringConstraints(strip_whitespace=True, to_lower=True, min_length=1, max_length=100),
    AfterValidator(_check_romaji),
]
Translation = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
Note = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]
Categories = Annotated[list[str], AfterValidator(_clean_categories)]
Script = Literal["hiragana", "katakana"]


class WordCreate(BaseModel):
    """Schema for creating a new word."""

    romaji: Romaji = Field(..., examples=["sakura"])
    translation: Translation = Field(..., examples=["cerezo"])
    note: Note | None = Field(None, examples=["Flor de cerezo"])
    categories: Categories = Field(default_factory=list, examples=[["naturaleza"]])
    script: Script = Field("hiragana", examples=["hiragana"])


class WordUpdate(BaseModel):
    """Schema for updating an existing word."""

    romaji: Romaji | None = None
    translation: Translation | None = None
    note: Note | None = None
    categories: Categories | None = None
    script: Script | None = None

    @field_validator("romaji", "translation")
    @classmethod
    def _not_null(cls, v):
        # Omitting the field keeps the current value; an explicit null is an error
        if v is None:
            raise ValueError("Este campo no puede quedar vacío.")
        return v


class SuggestRequest(BaseModel):
    """Schema for asking category suggestions while the form is being filled."""

    romaji: str | None = Field(None, max_length=100)
    translation: str | None = Field(None, max_length=255)
    note: str | None = Field(None, max_length=500)


class WordOut(BaseModel):
    """Schema for returning a word."""

    id: int
    romaji: str
    hiragana: str
    translation: str
    note: str | None
    categories: list[str]
    created_at: datetime

    model_config = {"from_attributes": True}

    @field_validator("categories", mode="before")
    @classmethod
    def _extract_category_names(cls, v):
        if v and isinstance(v, list):
            return [getattr(item, "name", item) for item in v]
        return v or []
