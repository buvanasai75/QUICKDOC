"""
Converts hospital_directory.csv (the raw government-style directory, 30,273
rows) into hospitals_import.json — matching your Supabase `hospitals` table
columns exactly, ready for import-hospitals.js.

Improvement over the previous import: this also folds each hospital's real
Discipline_Systems_of_Medicine (Allopathic / Ayush-Ayurveda / Ayush-
Homeopathy / etc.) into its `specialties` array, alongside its actual listed
Specialties. That gives hospital-specialty-map.js real signal to classify a
hospital by (via IMPORTED_SPECIALTY_MAP) instead of guessing from the name
alone — so a hospital genuinely tagged "Ayush/ Homeopathy" in the source data
gets classified correctly even if its name doesn't say "homeopathic".

Run:
    python3 convert-hospital-directory.py
Produces:
    hospitals_import.json
"""
import csv
import json

SRC = "hospital_directory.csv"
OUT = "hospitals_import.json"


def clean(v):
    v = (v or "").strip()
    v = v.replace("\\n", ", ").replace("\\t", " ").strip(" ,")
    return "" if v in ("0", "") else v


def dedupe(items):
    seen, out = set(), []
    for item in items:
        key = item.lower()
        if key not in seen:
            seen.add(key)
            out.append(item)
    return out


def split_specialties(raw):
    if not raw:
        return []
    # source data uses a literal backslash-n (two chars) as a separator in
    # many rows, in addition to commas
    raw = raw.replace("\\n", ",")
    parts = [p.strip(" .\t") for p in raw.split(",")]
    seen, out = set(), []
    for p in parts:
        if not p or p == "0":
            continue
        key = p.lower()
        if key not in seen:
            seen.add(key)
            out.append(p)
    return out


def discipline_tags(discipline, ayush):
    tags = []
    for raw in (discipline, ayush):
        raw = clean(raw)
        if not raw:
            continue
        # "Allopathic, Ayush/ Ayurveda/ Homeopathy" -> ["Allopathic","Ayurveda","Homeopathy"]
        for chunk in raw.replace("Ayush/", ",").split(","):
            for piece in chunk.split("/"):
                piece = piece.strip()
                if piece and piece.lower() not in [t.lower() for t in tags]:
                    tags.append(piece)
    return tags


def parse_latlng(raw):
    raw = clean(raw)
    if not raw or "," not in raw:
        return None, None
    try:
        lat_s, lng_s = raw.split(",", 1)
        return float(lat_s.strip()), float(lng_s.strip())
    except ValueError:
        return None, None


def parse_beds(raw):
    raw = clean(raw)
    try:
        n = int(float(raw))
    except ValueError:
        return 0
    # source data has a couple of rows where a phone number was mistakenly
    # typed into the beds column (e.g. 9686825522) — no real hospital has
    # anywhere near that many beds, and it overflows the beds integer
    # column, so treat anything implausible as missing data instead.
    return n if 0 <= n <= 20000 else 0


def parse_phone(*raws):
    nums = []
    for raw in raws:
        for part in clean(raw).split(","):
            part = part.strip()
            if part and part not in nums:
                nums.append(part)
    return ", ".join(nums) or None


def parse_emergency(raw):
    raw = clean(raw)
    return bool(raw)  # "24 Hours" / "Emergency Services 24 Hours" -> True; blank/"0" -> False


def main():
    hospitals = []
    skipped = 0
    with open(SRC, encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            name = clean(row.get("Hospital_Name"))
            city = clean(row.get("District")) or clean(row.get("Subdistrict")) or clean(row.get("Location"))
            if not name or not city:
                skipped += 1
                continue

            lat, lng = parse_latlng(row.get("Location_Coordinates"))
            specialties = dedupe(
                split_specialties(clean(row.get("Specialties")))
                + discipline_tags(row.get("Discipline_Systems_of_Medicine"), row.get("Ayush"))
            )

            hospitals.append({
                "name": name,
                "phone": parse_phone(row.get("Telephone"), row.get("Mobile_Number")),
                "address": clean(row.get("Address_Original_First_Line")) or None,
                "city": city,
                "pincode": clean(row.get("Pincode")) or None,
                "state": clean(row.get("State")) or None,
                "latitude": lat,
                "longitude": lng,
                "beds": parse_beds(row.get("Total_Num_Beds")),
                "specialties": specialties,
                "emergency": parse_emergency(row.get("Emergency_Services")),
            })

    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(hospitals, f, ensure_ascii=False, indent=2)

    print(f"Wrote {len(hospitals)} hospitals to {OUT} ({skipped} rows skipped — missing name/city).")


if __name__ == "__main__":
    main()
