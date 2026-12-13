"""Admin-only endpoints (Phase A)."""

from __future__ import annotations

import json
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StrictBool, ValidationError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.exc import IntegrityError

from app.core.config import get_settings
from app.core.database import get_db
from app.core.llm_key_rate_limit import limit_llm_key_request
from app.dependencies.auth import AdminUser, CurrentUser
from app.schemas.admin_users import Direction, PasswordUpdate, SortKey, UserCreate, UserItem, UserPage, UserUpdate
from app.services import admin_users
from app.services.llm_config import get_llm_config_row, update_llm_config
from app.services.llm_key_crypto import (
    LlmKeyCryptoError,
    MAX_ENVELOPE_BYTES,
    decrypt_browser_envelope,
    public_key,
)

router = APIRouter(prefix="/api/admin", tags=["admin"])


class LlmConfigResponse(BaseModel):
    text_correction_enabled: bool = False
    configured: bool
    key_suffix: str | None = None
    has_key: bool
    api_key_last4: str | None = None
    provider: str | None = None
    base_url: str | None = None
    default_model: str | None = None
    source: str  # "db" | "env"
    updated_at: int | None = None


class LlmConfigUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text_correction_enabled: StrictBool | None = None
    api_key_envelope: dict[str, object] | None = None
    base_url: str | None = Field(default=None, max_length=512)
    model: str | None = Field(default=None, max_length=128)


@router.get("/llm-config", response_model=LlmConfigResponse)
async def get_llm_config(
    _admin: AdminUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> LlmConfigResponse:
    """Return runtime LLM config (masked, never plaintext key)."""
    row = await get_llm_config_row(db)
    settings = get_settings()

    if row is not None and (row.api_key_ciphertext or row.llm_base_url or row.llm_model):
        configured = bool(row.api_key_ciphertext or (not row.api_key_ciphertext and settings.llm_api_key))
        key_suffix = row.api_key_last4 or (settings.llm_api_key[-4:] if settings.llm_api_key else None)
        base_url = row.llm_base_url
        default_model = row.llm_model
        source = "db"
        updated_at = row.updated_at
    else:
        configured = bool(settings.llm_api_key)
        key_suffix = settings.llm_api_key[-4:] if settings.llm_api_key else None
        base_url = settings.llm_base_url
        default_model = settings.llm_model
        source = "env"
        updated_at = None

    return LlmConfigResponse(
        text_correction_enabled=bool(row and row.text_correction_enabled),
        configured=configured,
        key_suffix=key_suffix,
        has_key=configured,
        api_key_last4=key_suffix,
        provider="openai-compatible" if configured else None,
        base_url=base_url,
        default_model=default_model,
        source=source,
        updated_at=updated_at,
    )


@router.put("/llm-config", response_model=LlmConfigResponse)
async def put_llm_config(
    request: Request,
    current_user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> LlmConfigResponse:
    """Accept only an encrypted key envelope; never expose Pydantic input in errors."""
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    limit_llm_key_request(request, current_user.id, "submit")
    raw = await request.body()
    if len(raw) > MAX_ENVELOPE_BYTES:
        raise HTTPException(status_code=413, detail="Request is too large")
    try:
        body = LlmConfigUpdateRequest.model_validate(json.loads(raw))
    except (ValueError, ValidationError, TypeError):
        raise HTTPException(status_code=422, detail="Invalid LLM settings request") from None

    fields = body.model_fields_set
    api_key: str | None = None
    nonce: str | None = None
    if "api_key_envelope" in fields:
        if body.api_key_envelope is None:
            api_key = ""
        else:
            try:
                api_key = decrypt_browser_envelope(
                    body.api_key_envelope, user_id=current_user.id
                )
                nonce = str(body.api_key_envelope.get("nonce", ""))
            except LlmKeyCryptoError as exc:
                raise HTTPException(status_code=503 if "not configured" in str(exc) else 422,
                                    detail=str(exc)) from None

    try:
        row = await update_llm_config(
            db,
            api_key=api_key,
            base_url=body.base_url,
            model=body.model,
            nonce=nonce,
            text_correction_enabled=body.text_correction_enabled,
        )
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Envelope was already used") from None
    except LlmKeyCryptoError as exc:
        await db.rollback()
        raise HTTPException(status_code=503, detail=str(exc)) from None

    settings = get_settings()
    configured = bool(row.api_key_ciphertext or settings.llm_api_key)
    key_suffix = row.api_key_last4 or (settings.llm_api_key[-4:] if settings.llm_api_key else None)
    return LlmConfigResponse(
        text_correction_enabled=bool(row and row.text_correction_enabled),
        configured=configured,
        key_suffix=key_suffix,
        has_key=configured,
        api_key_last4=key_suffix,
        provider=(row.api_key_provider or "openai-compatible") if configured else None,
        base_url=row.llm_base_url,
        default_model=row.llm_model,
        source="db",
        updated_at=row.updated_at,
    )


@router.get("/llm-config/public-key")
async def get_llm_public_key(request: Request, current_user: CurrentUser) -> dict[str, str]:
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    limit_llm_key_request(request, current_user.id, "public-key")
    try:
        return {**public_key(), "userId": current_user.id}
    except LlmKeyCryptoError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from None

async def validated_body(request: Request, schema):
    # Validation details can contain plaintext input. Return a safe message.
    try:
        return schema.model_validate(await request.json())
    except (ValueError, ValidationError):
        raise HTTPException(422, "Invalid user fields") from None


@router.get("/users", response_model=UserPage)
async def list_users(
    _admin: AdminUser, db: Annotated[AsyncSession, Depends(get_db)],
    q: str = "", order_by: SortKey = "created_at", direction: Direction = "desc",
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
):
    return await admin_users.list_users(db, q, order_by, direction, page, limit)


@router.post("/users", status_code=201, response_model=UserItem)
async def create_user(_admin: AdminUser, db: Annotated[AsyncSession, Depends(get_db)], request: Request):
    return await admin_users.create_user(db, await validated_body(request, UserCreate))


@router.patch("/users/{user_id}", response_model=UserItem)
async def update_user(user_id: str, admin: AdminUser, db: Annotated[AsyncSession, Depends(get_db)], request: Request):
    return await admin_users.update_user(db, admin.id, user_id, await validated_body(request, UserUpdate))


@router.post("/users/{user_id}/password", status_code=204)
async def reset_user_password(user_id: str, _admin: AdminUser, db: Annotated[AsyncSession, Depends(get_db)], request: Request):
    body = await validated_body(request, PasswordUpdate)
    await admin_users.reset_password(db, user_id, body.new_password)
    return Response(status_code=204)
