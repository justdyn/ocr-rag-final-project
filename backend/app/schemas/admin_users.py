from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, EmailStr, StringConstraints

Role = Literal["user", "admin"]
SortKey = Literal["name", "role", "email", "last_active_at", "created_at"]
Direction = Literal["asc", "desc"]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
Email = Annotated[EmailStr, BeforeValidator(lambda value: value.strip().lower() if isinstance(value, str) else value)]
Password = Annotated[str, StringConstraints(min_length=8, max_length=128)]


class UserCreate(BaseModel):
    name: Name
    email: Email
    role: Role
    password: Password


class UserUpdate(BaseModel):
    name: Name | None = None
    email: Email | None = None
    role: Role | None = None
    active: bool | None = None


class PasswordUpdate(BaseModel):
    new_password: Password


class UserItem(BaseModel):
    id: str
    name: str
    email: str
    role: str
    active: bool
    profile_image_url: str | None
    created_at: int
    last_active_at: int | None


class UserPage(BaseModel):
    items: list[UserItem]
    total: int
    page: int
    limit: int
