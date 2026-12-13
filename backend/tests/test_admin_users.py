import asyncio

import httpx
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.database import Base, get_db
from app.models.auth import Auth
from app.models.user import User
from app.tensho import create_app


def test_admin_account_lifecycle():
    asyncio.run(account_lifecycle())


async def account_lifecycle():
    engine = create_async_engine("sqlite+aiosqlite://")
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)

    async def database():
        async with sessions() as session:
            yield session

    app = create_app()
    app.dependency_overrides[get_db] = database
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        async def register(name, email):
            return await client.post("/api/auth/register", json={"name": name, "email": email, "password": "test-password"})

        async def login(email, password="test-password"):
            return await client.post("/api/auth/login", json={"email": email, "password": password})

        registered = await register("Admin", "admin@example.com")
        assert registered.status_code == 201
        admin_id = registered.json()["id"]
        assert (await register("Normal", "normal@example.com")).status_code == 201
        async with sessions() as db:
            (await db.get(User, admin_id)).role = "admin"
            await db.commit()
        admin = {"Authorization": "Bearer " + (await login("admin@example.com")).json()["access_token"]}
        normal = {"Authorization": "Bearer " + (await login("normal@example.com")).json()["access_token"]}
        base = "/api/admin/users"
        for method, path in [("GET", base), ("POST", base), ("PATCH", base + "/unknown"), ("POST", base + "/unknown/password")]:
            assert (await client.request(method, path)).status_code == 401
            assert (await client.request(method, path, headers=normal)).status_code == 404
        assert (await client.put("/api/admin/llm-config", headers=normal, json={})).status_code == 403

        payload = {"name": "Budi", "email": " BUDI@example.com ", "role": "user", "password": "test-password"}
        created = await client.post(base, headers=admin, json=payload)
        assert created.status_code == 201, created.text
        user = created.json()
        assert user["email"] == "budi@example.com" and user["active"]
        assert "password" not in user
        assert (await client.post(base, headers=admin, json=payload)).status_code == 409
        for change in [{"role": "pending"}, {"password": "short"}]:
            rejected = await client.post(base, headers=admin, json=payload | change)
            assert rejected.status_code == 422 and "short" not in rejected.text

        for sort in ["name", "role", "email", "last_active_at", "created_at"]:
            result = await client.get(base, headers=admin, params={"order_by": sort, "direction": "asc", "limit": 1, "page": 2})
            assert result.status_code == 200
            assert result.json()["total"] == 3 and len(result.json()["items"]) == 1
            assert "password" not in result.text
        searched = await client.get(base, headers=admin, params={"q": "BUDI"})
        assert [row["id"] for row in searched.json()["items"]] == [user["id"]]

        token = {"Authorization": "Bearer " + (await login(user["email"])).json()["access_token"]}
        path = base + "/" + user["id"]
        assert (await client.patch(path, headers=admin, json={"email": "normal@example.com"})).status_code == 409
        updated = await client.patch(path, headers=admin, json={"name": "Budi Baru", "email": "baru@example.com", "role": "admin"})
        assert updated.status_code == 200, updated.text
        assert updated.json()["name"] == "Budi Baru" and updated.json()["role"] == "admin"
        async with sessions() as db:
            assert (await db.get(Auth, user["id"])).email == (await db.get(User, user["id"])).email == "baru@example.com"
        assert (await client.patch(path, headers=admin, json={"active": False})).status_code == 200
        assert (await login("baru@example.com")).status_code == 403
        assert (await client.get("/api/auth/me", headers=token)).status_code == 401
        for change in [{"active": False}, {"role": "user"}]:
            assert (await client.patch(base + "/" + admin_id, headers=admin, json=change)).status_code == 409
        assert (await client.patch(path, headers=admin, json={"active": True})).status_code == 200
        assert (await login("baru@example.com")).status_code == 200
        assert (await client.post(path + "/password", headers=admin, json={"new_password": "changed-password"})).status_code == 204
        assert (await login("baru@example.com")).status_code != 200
        assert (await login("baru@example.com", "changed-password")).status_code == 200
    await engine.dispose()
