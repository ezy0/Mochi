"""Pydantic schemas for Category validation and serialization."""
from pydantic import BaseModel


class CategoryOut(BaseModel):
    """Schema for returning a category."""

    id: int
    name: str

    model_config = {"from_attributes": True}
