#!/usr/bin/env python3
"""
Convert Obsidian fuel-log notes (one .md file per fill-up, data in YAML frontmatter)
into a CSV that Fuel Log's Import screen accepts.

Usage:
    python3 obsidian_to_csv.py "/path/to/Car Fuel Log" [-o fuel-log-history.csv]

Only the Python standard library is used. Files without frontmatter, or missing the
date / mileage / gallons, are skipped and listed at the end so you can fix them.
"""
import argparse
import csv
import re
import sys
from datetime import datetime
from pathlib import Path

# Output columns: the same ones Fuel Log exports, so the file round-trips.
COLUMNS = [
    "date", "odometer", "gallons", "price_per_gallon", "total_cost", "station", "city",
    "full_tank", "added_from_empty", "mpg_before", "dte_before", "dte_after", "notes", "source_file",
]

# Obsidian property name -> output column.
FIELD_MAP = {
    "date_gas_added": "date",
    "mileage": "odometer",
    "gallons": "gallons",
    "price_per_gallon": "price_per_gallon",
    "total_cost": "total_cost",
    "gas_station": "station",
    "gas_station_city": "city",
    "added_from_empty": "added_from_empty",
    "mpg_before": "mpg_before",
    "dte_before": "dte_before",
    "dte_after": "dte_after",
    "full_tank": "full_tank",
}

FRONTMATTER = re.compile(r"\A﻿?---\s*\r?\n(.*?)\r?\n---\s*(?:\r?\n|\Z)(.*)", re.S)
DATE_FORMATS = ["%Y-%m-%d %H:%M", "%Y-%m-%dT%H:%M", "%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d",
                "%m/%d/%Y %H:%M", "%m/%d/%Y %I:%M %p", "%m/%d/%Y"]


def unquote(v: str) -> str:
    v = v.strip()
    if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
        v = v[1:-1]
    return v.strip()


def parse_frontmatter(text: str):
    m = FRONTMATTER.match(text)
    if not m:
        return None, ""
    props = {}
    for line in m.group(1).splitlines():
        kv = re.match(r"^([A-Za-z0-9_ -]+?)\s*:\s*(.*)$", line)
        if kv:
            props[kv.group(1).strip().lower()] = unquote(kv.group(2))
    return props, m.group(2)


def number(v):
    if v is None:
        return None
    s = re.sub(r"[$,\s]", "", v)
    if not s:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def boolean(v):
    if v is None or v == "":
        return None
    s = v.lower()
    if s in ("true", "yes", "y", "1", "x"):
        return True
    if s in ("false", "no", "n", "0"):
        return False
    return None


def norm_date(v):
    if not v:
        return None
    s = v.strip()
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(s, fmt).strftime("%Y-%m-%d %H:%M")
        except ValueError:
            pass
    return None


def fmt_num(x, places=None):
    if x is None:
        return ""
    if places is not None:
        return f"{x:.{places}f}"
    return f"{x:g}"


def convert(path: Path):
    """Return (row, None) or (None, reason)."""
    text = path.read_text(encoding="utf-8", errors="replace")
    props, body = parse_frontmatter(text)
    if props is None:
        return None, "no frontmatter block"

    raw = {col: props.get(key) for key, col in FIELD_MAP.items()}
    # Notes made before date_gas_added existed: fall back to a `date` property or the file name.
    date = norm_date(raw["date"] or props.get("date"))
    if not date:
        m = re.match(r"(\d{4}-\d{2}-\d{2})(?:[ _](\d{2})[_:](\d{2}))?", path.stem)
        if m:
            date = f"{m.group(1)} {m.group(2) or '12'}:{m.group(3) or '00'}"

    odometer = number(raw["odometer"])
    gallons = number(raw["gallons"])
    price = number(raw["price_per_gallon"])
    total = number(raw["total_cost"])
    # Any two of gallons / price / total give the third.
    if gallons is None and price and total is not None:
        gallons = round(total / price, 3)
    if price is None and gallons and total is not None:
        price = round(total / gallons, 3)
    if total is None and gallons is not None and price is not None:
        total = round(gallons * price, 2)

    missing = [name for name, val in (("date", date), ("mileage", odometer), ("gallons", gallons),
                                      ("price_per_gallon/total_cost", price if total is not None else None)) if val is None]
    if missing:
        return None, "missing " + ", ".join(missing)

    full = boolean(raw["full_tank"])
    empty = boolean(raw["added_from_empty"])
    notes = " ".join(body.split())  # any text under the frontmatter, flattened to one line
    return {
        "date": date,
        "odometer": fmt_num(odometer),
        "gallons": fmt_num(gallons),
        "price_per_gallon": fmt_num(price),
        "total_cost": fmt_num(total, 2),
        "station": raw["station"] or "",
        "city": raw["city"] or "",
        "full_tank": "true" if full is None else str(full).lower(),
        "added_from_empty": "" if empty is None else str(empty).lower(),
        "mpg_before": fmt_num(number(raw["mpg_before"])),
        "dte_before": fmt_num(number(raw["dte_before"])),
        "dte_after": fmt_num(number(raw["dte_after"])),
        "notes": notes,
        "source_file": path.name,
    }, None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("folder", type=Path, help="folder containing the fuel-log .md notes (searched recursively)")
    ap.add_argument("-o", "--output", type=Path, default=Path("fuel-log-history.csv"), help="CSV to write")
    args = ap.parse_args()

    if not args.folder.is_dir():
        sys.exit(f"Not a folder: {args.folder}")

    files = sorted(p for p in args.folder.rglob("*.md") if not any(part.startswith(".") for part in p.parts))
    # iCloud keeps not-yet-downloaded files as hidden ".name.md.icloud" placeholders.
    offline = [p for p in args.folder.rglob("*.md.icloud")]
    rows, skipped = [], []
    for f in files:
        try:
            row, reason = convert(f)
        except OSError as e:  # e.g. an iCloud placeholder that hasn't downloaded
            row, reason = None, f"could not read ({e.strerror})"
        (rows.append(row) if row else skipped.append((f, reason)))

    rows.sort(key=lambda r: (r["date"], float(r["odometer"])))
    with args.output.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=COLUMNS)
        w.writeheader()
        w.writerows(rows)

    print(f"Read {len(files)} notes → wrote {len(rows)} fill-ups to {args.output.resolve()}")
    if rows:
        print(f"Date range: {rows[0]['date']} to {rows[-1]['date']}")
    # Odometer going backwards between consecutive dates usually means a typo in a note.
    for a, b in zip(rows, rows[1:]):
        if float(b["odometer"]) <= float(a["odometer"]):
            print(f"  ⚠ mileage doesn't increase: {a['source_file']} ({a['odometer']}) → {b['source_file']} ({b['odometer']})")
    if offline:
        print(f"  ⚠ {len(offline)} note(s) are stored in iCloud only and were not read. In Finder, right-click the")
        print("    folder → Download Now, then run this again.")
    if skipped:
        print(f"Skipped {len(skipped)} file(s):")
        for f, reason in skipped:
            print(f"  - {f.relative_to(args.folder)}: {reason}")


if __name__ == "__main__":
    main()
