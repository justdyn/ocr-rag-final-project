import time
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import func, or_, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.security import hash_password
from app.core.sqlite import run_with_lock_retry
from app.models.auth import Auth
from app.models.user import User
from app.schemas.admin_users import Direction, SortKey, UserCreate, UserItem, UserPage, UserUpdate


def item(user: User, active: bool) -> UserItem:
    return UserItem(id=user.id, name=user.name, email=user.email, role=user.role,
                    active=active, profile_image_url=user.profile_image_url,
                    created_at=user.created_at, last_active_at=user.last_active_at)


async def list_users(db: AsyncSession, q: str, order_by: SortKey, direction: Direction,
                     page: int, limit: int) -> UserPage:
    base = select(User, Auth.active).join(Auth, User.id == Auth.id)
    if term := q.strip().lower():
        base = base.where(or_(func.lower(User.email).contains(term, autoescape=True),
                              func.lower(User.name).contains(term, autoescape=True)))
    column = getattr(User, order_by)
    order = column.asc() if direction == "asc" else column.desc()
    total = await db.scalar(select(func.count()).select_from(base.subquery()))
    rows = await db.execute(base.order_by(order.nulls_last(), User.id).offset((page - 1) * limit).limit(limit))
    return UserPage(items=[item(user, active) for user, active in rows], total=total or 0, page=page, limit=limit)


async def commit(db: AsyncSession) -> None:
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(409, "Email already registered") from None


async def create_user(db: AsyncSession, payload: UserCreate) -> UserItem:
    password = await run_in_threadpool(hash_password, payload.password)
    now = int(time.time())
    user = User(id=str(uuid4()), name=payload.name, email=payload.email,
                role=payload.role, created_at=now, updated_at=now)
    auth = Auth(id=user.id, email=user.email, password=password, active=True)
    result = item(user, True)
    db.add_all([user, auth])
    await commit(db)
    return result


async def update_user(db: AsyncSession, actor_id: str, user_id: str, payload: UserUpdate) -> UserItem:
    changes = payload.model_dump(exclude_unset=True)
    if any(value is None for value in changes.values()):
        raise HTTPException(422, "Fields cannot be null")
    result: UserItem
    sqlite = db.get_bind().dialect.name == "sqlite"
    await db.rollback()  # End the authentication read transaction before acquiring the writer lock.

    async def write() -> None:
        nonlocal result
        if sqlite:
            await db.execute(text("BEGIN IMMEDIATE"))
        admins = (await db.execute(
            select(User.id, Auth.active).join(Auth, User.id == Auth.id)
            .where(User.role == "admin").order_by(User.id).with_for_update()
        )).all()
        active_ids = {id_ for id_, active in admins if active}
        if actor_id not in active_ids:
            raise HTTPException(404, "Not found")
        pair = (await db.execute(select(User, Auth).join(Auth, User.id == Auth.id)
                .where(User.id == user_id).with_for_update())).one_or_none()
        if pair is None:
            raise HTTPException(404, "User not found")
        user, auth = pair
        removes_admin = changes.get("role", user.role) != "admin" or changes.get("active") is False
        if removes_admin and actor_id == user_id:
            raise HTTPException(409, "Tidak dapat mengubah peran atau menonaktifkan akun sendiri")
        if removes_admin and active_ids == {user_id}:
            raise HTTPException(409, "Harus ada minimal satu admin aktif")
        for key, value in changes.items():
            setattr(auth if key == "active" else user, key, value)
        if "email" in changes:
            auth.email = user.email
        user.updated_at = int(time.time())
        result = item(user, auth.active)
        await commit(db)

    await run_with_lock_retry(db, write)
    return result


async def reset_password(db: AsyncSession, user_id: str, password: str) -> None:
    hashed = await run_in_threadpool(hash_password, password)
    auth = await db.get(Auth, user_id)
    if auth is None:
        raise HTTPException(404, "User not found")
    auth.password = hashed
    await db.commit()
