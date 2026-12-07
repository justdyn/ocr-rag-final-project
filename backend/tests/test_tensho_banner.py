import io

from app import tensho


def test_banner_prints_ascii_art(capsys):
    tensho._print_banner()
    assert "╚═╝" in capsys.readouterr().out


def test_banner_falls_back_on_unicode_error(monkeypatch):
    class Narrow(io.StringIO):
        def write(self, s):
            if any(ord(c) > 127 for c in s):
                raise UnicodeEncodeError("cp1252", s, 0, 1, "x")
            return super().write(s)

    narrow = Narrow()
    monkeypatch.setattr("sys.stdout", narrow)
    tensho._print_banner()
    assert "Tensho" in narrow.getvalue()
