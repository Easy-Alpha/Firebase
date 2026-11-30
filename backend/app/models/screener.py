from typing import Any

from pydantic import BaseModel, Field


FilterValue = str | int | float | list[str | int | float] | None


class Filter(BaseModel):
    left: str
    operation: str
    right: FilterValue = None


class Filters(BaseModel):
    filters: list[Filter] = Field(default_factory=list)
    summary: str


class ScreenerResponse(BaseModel):
    summary: str
    results: list[dict[str, Any]]


class ScreenResponse(BaseModel):
    id: str
    query: str | None = None
    metadata: ScreenerResponse | dict[str, Any] | None = None
    created_at: str
    updated_at: str
    market: str | None = None
