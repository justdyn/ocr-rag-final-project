"""Display the everyday Excel formats used by the reviewer and SPJ workbook."""

import calendar
import re
from datetime import date, datetime, time, timedelta
from decimal import Decimal, ROUND_HALF_UP

_TOKEN = re.compile(r'"[^"]*"|\\.|\[[^\]]+\]|_.|\*.|AM/PM|A/P|y+|m+|d+|h+|s+|.', re.I)
_SECTIONS = re.compile(r'"[^"]*"|\\.|[^;]|;')
_NUMBER = re.compile(r"[#0?]+(?:,[#0?]+)*(?:\.[#0?]+)?(?:E[+-][0#]+)?", re.I)
_ID_MONTHS = (
    "Januari Februari Maret April Mei Juni Juli Agustus September Oktober November Desember"
).split()
_ID_DAYS = "Senin Selasa Rabu Kamis Jumat Sabtu Minggu".split()


def _sections(format_code: str) -> list[str]:
    parts = [[]]
    for token in _SECTIONS.findall(format_code):
        if token == ";":
            parts.append([])
        else:
            parts[-1].append(token)
    return ["".join(part) for part in parts]


def _literal(token: str) -> str:
    if token.startswith('"'):
        return token[1:-1]
    if token.startswith("\\"):
        return token[1:]
    if token.startswith(("[", "*", "_")):
        # Locale directives can also carry a literal currency symbol.
        if token.startswith("[$"):
            return token[2:-1].split("-", 1)[0]
        return ""
    return token


def _indonesian(format_code: str) -> bool:
    return bool(re.search(r"\[\$[^\]]*-(?:421|0421|id-ID)\]|\brp\b", format_code, re.I))


def _display_date(value: date | time | timedelta, format_code: str) -> str:
    parts = _TOKEN.findall(format_code)
    clock = [part.lower() for part in parts if part[:1].isalpha() or part.startswith("[")]
    if not any(part[0] in "ymdhs" or part in ("[h]", "[m]", "[s]") for part in clock):
        return str(value)
    local = _indonesian(format_code)
    months = ["", *_ID_MONTHS] if local else calendar.month_name
    days = _ID_DAYS if local else calendar.day_name
    hour = getattr(value, "hour", 0)
    minute = getattr(value, "minute", 0)
    second = getattr(value, "second", 0)
    if isinstance(value, timedelta):
        hour, remainder = divmod(value.seconds, 3600)
        minute, second = divmod(remainder, 60)
    am_pm = any(part in {"am/pm", "a/p"} for part in clock)
    output = []

    for index, token in enumerate(parts):
        lower = token.lower()
        size = len(token)
        if lower in {"am/pm", "a/p"}:
            marker = "AM" if hour < 12 else "PM"
            output.append(marker if size == 5 else marker[0])
        elif isinstance(value, timedelta) and re.fullmatch(r"\[(h+|m+|s+)\]", lower):
            divisor = {"h": 3600, "m": 60, "s": 1}[lower[1]]
            output.append(str(int(value.total_seconds() / divisor)).zfill(size - 2))
        elif re.fullmatch(r"y+", lower) and isinstance(value, date):
            output.append(f"{value.year:04d}" if size >= 4 else f"{value.year % 100:02d}")
        elif re.fullmatch(r"d+", lower) and isinstance(value, date):
            day = days[value.weekday()]
            output.append(day if size >= 4 else day[:3] if size == 3 else str(value.day).zfill(size))
        elif re.fullmatch(r"h+", lower):
            display_hour = (hour % 12 or 12) if am_pm else hour
            output.append(str(display_hour).zfill(size))
        elif re.fullmatch(r"s+", lower):
            output.append(str(second).zfill(size))
        elif re.fullmatch(r"m+", lower):
            before = next((p.lower() for p in reversed(parts[:index]) if re.fullmatch(r"[ymdhs]+|\[[hms]+\]", p, re.I)), "")
            after = next((p.lower() for p in parts[index + 1:] if re.fullmatch(r"[ymdhs]+|\[[hms]+\]", p, re.I)), "")
            if not isinstance(value, date) or before.startswith(("h", "[h")) or after.startswith(("s", "[s")):
                output.append(str(minute).zfill(size))
            else:
                month = months[value.month]
                output.append(month[:1] if size >= 5 else month if size == 4 else month[:3] if size == 3 else str(value.month).zfill(size))
        else:
            output.append(_literal(token))
    return "".join(output)


def _display_number(value: int | float, format_code: str) -> str:
    sections = _sections(format_code)
    section_index = 2 if value == 0 and len(sections) > 2 else int(value < 0 and len(sections) > 1)
    section = sections[section_index]
    if not section:
        return ""
    if section.lower() in {"general", "@"}:
        return str(value)
    # Hide quoted or escaped literals while locating the numeric placeholders.
    mask = re.sub(r'"[^"]*"|\\.|\[[^\]]+\]|_.|\*.', lambda m: " " * len(m[0]), section)
    pattern = _NUMBER.search(mask)
    if not pattern:
        return "".join(_literal(part) for part in _TOKEN.findall(section))
    # shortcut: use the scalar value for fractions and complex masks until full Excel display parity is needed.
    if "#" in mask[pattern.end():] or "?" in mask or re.search(r"\[[<>]", section):
        return str(value)

    integer, _, fraction = pattern[0].partition(".")
    places = min(len(fraction), 15)
    scaling_commas = len(mask[pattern.end():]) - len(mask[pattern.end():].lstrip(","))
    percent = mask.count("%")
    amount = Decimal(str(abs(value))).scaleb(percent * 2 - scaling_commas * 3)
    if "E" in pattern[0].upper():
        mantissa = re.split("E", pattern[0], flags=re.I)[0]
        number = f"{amount:.{len(mantissa.partition('.')[2])}E}"
    else:
        rounded = round(amount, places) if amount.adjusted() > 24 else amount.quantize(
            Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP,
        )
        whole, _, digits = f"{rounded:.{places}f}".partition(".")
        whole = whole.zfill(integer.count("0"))
        if "," in integer:
            whole = f"{int(whole):,}"
        digits = digits.rstrip("0").ljust(fraction.count("0"), "0")
        number = whole + ("." + digits if digits else "")
    if _indonesian(section):
        number = number.translate(str.maketrans(",.", ".,"))
    before = "".join(_literal(part) for part in _TOKEN.findall(section[:pattern.start()]))
    after = "".join(_literal(part) for part in _TOKEN.findall(section[pattern.end() + scaling_commas:]))
    return ("-" if value < 0 and section_index == 0 else "") + before + number + after


def excel_display(value: object, format_code: str) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, (datetime, date, time, timedelta)):
        return _display_date(value, _sections(format_code)[0])
    if isinstance(value, (int, float)):
        try:
            return _display_number(value, format_code)
        except ArithmeticError:
            return str(value)
    return str(value)
