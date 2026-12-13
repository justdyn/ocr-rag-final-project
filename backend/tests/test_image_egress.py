from pathlib import Path


def test_backend_has_no_image_message_builder():
    app = Path(__file__).resolve().parents[1] / "app"
    preview = app / "services" / "file_preview.py"
    offenders = []
    for path in app.rglob("*.py"):
        source = path.read_text(encoding="utf-8")
        if '"image_url"' in source or "'image_url'" in source:
            offenders.append(path)
        if "data:image" in source.lower() and path != preview:
            offenders.append(path)
    assert not offenders
