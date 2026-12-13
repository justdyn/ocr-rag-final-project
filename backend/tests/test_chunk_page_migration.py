import sqlite3
from contextlib import closing

from alembic import command
from alembic.config import Config

from app.core import config


def test_page_migration_round_trip_preserves_existing_chunk(tmp_path, monkeypatch):
    path = tmp_path / "legacy.sqlite3"
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{path.as_posix()}")
    monkeypatch.setattr(config, "get_settings", config.get_settings.__wrapped__)
    alembic = Config("alembic.ini")
    command.upgrade(alembic, "009_spj_output")

    with closing(sqlite3.connect(path)) as db:
        db.execute(
            "INSERT INTO file (id, user_id, filename, status, created_at, updated_at) "
            "VALUES ('file', 'owner', 'legacy.pdf', 'ready', 1, 1)"
        )
        db.execute(
            "INSERT INTO document_chunk "
            "(id, file_id, chunk_index, text, chroma_collection, chroma_id, created_at, updated_at) "
            "VALUES ('chunk', 'file', 0, 'legacy content', 'file-file', 'file:0', 1, 1)"
        )
        db.commit()

        command.upgrade(alembic, "head")
        assert db.execute("SELECT id, text, page FROM document_chunk").fetchall() == [
            ("chunk", "legacy content", None),
        ]

        command.downgrade(alembic, "009_spj_output")
        assert "page" not in [column[1] for column in db.execute("PRAGMA table_info(document_chunk)")]
        assert db.execute("SELECT id, text FROM document_chunk").fetchall() == [
            ("chunk", "legacy content"),
        ]

def test_receipt_vision_migration_round_trip(tmp_path, monkeypatch):
    path = tmp_path / "privacy.sqlite3"
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{path.as_posix()}")
    monkeypatch.setattr(config, "get_settings", config.get_settings.__wrapped__)
    alembic = Config("alembic.ini")
    command.upgrade(alembic, "012_ocr_privacy")

    with closing(sqlite3.connect(path)) as db:
        db.execute(
            "INSERT INTO file (id, user_id, filename, status, created_at, updated_at, "
            "vision_consent_by, vision_consent_at) VALUES ('file', 'owner', 'nota.png', "
            "'ready', 1, 1, 'owner', 123)"
        )
        db.execute(
            "UPDATE llm_config SET vision_fallback_enabled=1, text_correction_enabled=1 WHERE id='default'"
        )
        db.commit()

        command.upgrade(alembic, "013_remove_receipt_vision")
        assert not {"vision_consent_by", "vision_consent_at"} & {
            column[1] for column in db.execute("PRAGMA table_info(file)")
        }
        assert "vision_fallback_enabled" not in {
            column[1] for column in db.execute("PRAGMA table_info(llm_config)")
        }

        command.downgrade(alembic, "012_ocr_privacy")
        assert db.execute("SELECT vision_consent_by, vision_consent_at FROM file").fetchone() == (None, None)
        assert db.execute("SELECT vision_fallback_enabled FROM llm_config").fetchone() == (0,)
        command.upgrade(alembic, "013_remove_receipt_vision")
        assert db.execute("SELECT filename FROM file").fetchone() == ("nota.png",)
        assert db.execute("SELECT text_correction_enabled FROM llm_config").fetchone() == (1,)
