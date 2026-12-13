from random import Random

import pytest

from app.services.pii_redaction import numeric_tokens_equal, redact, restore


def test_mask_identifiers_and_preserve_receipt_values():
    random = Random(42)

    def digits(length):
        return "".join(str(random.randrange(10)) for _ in range(length))

    identifiers = {
        "NIP": digits(18),
        "NIM": "A" + digits(9),
        "No. Rek.": digits(10),
        "NPWP": digits(15),
        "Telp.": "+62 " + digits(10),
        "Email": "canary" + digits(8) + "@example.test",
    }
    receipt = "Total Rp 150.000\nHarga 1.250.000\nQty 2\nTanggal 13-12-2026"
    original = "\n".join(f"{key}: {value}" for key, value in identifiers.items()) + "\n" + receipt
    masked, mapping = redact(original)
    assert len(mapping) == len(identifiers)
    assert all(value not in masked for value in identifiers.values())
    assert receipt in masked
    assert restore(masked, mapping) == original


def test_reject_missing_duplicate_and_unknown_markers():
    masked, mapping = redact("canary@example.test")
    for modified in ("", masked * 2, masked + " [[PII_99]]"):
        with pytest.raises(ValueError, match="markers"):
            restore(modified, mapping)


@pytest.mark.parametrize("modified", ["Total Rp 160.000", "Total Rp 150,000", "Total Rp -150.000"])
def test_numeric_tokens_cannot_change(modified):
    assert not numeric_tokens_equal("Total Rp 150.000", modified)
    assert numeric_tokens_equal("Ttoal Rp 150.000", "Total Rp 150.000")
