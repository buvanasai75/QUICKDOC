"""
Generates a synthetic pharmacies dataset, clustered around real hospital
locations (from hospitals_import.json) so pharmacies land in realistic
places across India rather than random coordinates. For TESTING/DEMO
purposes only — replace with a real pharmacy dataset when available.

Produces 2-5 pharmacies per distinct city/state that has hospital
coordinate data (304 such areas), each jittered ~1-3km from that city's
hospital centroid.

Run:
    python3 generate-pharmacies.py
Produces:
    pharmacies_import.json
"""
import json
import random

random.seed(42)  # reproducible output

SRC = "hospitals_import.json"
OUT = "pharmacies_import.json"

CHAIN_NAMES = [
    "Apollo Pharmacy", "MedPlus", "Netmeds Pharmacy", "Wellness Forever",
    "Guardian Pharmacy", "Dava India", "Frank Ross Pharmacy",
]
LOCAL_PREFIXES = [
    "Sri Lakshmi", "New Life", "City", "Sai", "Ganesh", "Shree Ram",
    "Prime", "Care Plus", "Family", "Sunrise", "Green Cross", "Trust",
]
LOCAL_SUFFIXES = ["Medical Store", "Medicals", "Pharmacy", "Chemists", "Drug Store"]

STREET_WORDS = ["Main Road", "Market Road", "Station Road", "Gandhi Nagar",
                "MG Road", "Ring Road", "Hospital Road", "Bus Stand Road"]


def jitter(val, km_range=3):
    # ~1 degree latitude ≈ 111km; small jitter for a nearby-but-distinct spot
    deg = km_range / 111.0
    return round(val + random.uniform(-deg, deg), 6)


def make_name(city):
    if random.random() < 0.35:
        return f"{random.choice(CHAIN_NAMES)} - {city}"
    return f"{random.choice(LOCAL_PREFIXES)} {random.choice(LOCAL_SUFFIXES)}"


def make_phone():
    return "9" + "".join(str(random.randint(0, 9)) for _ in range(9))


def main():
    hospitals = json.load(open(SRC))
    cities = {}
    for h in hospitals:
        if h.get("latitude") and h.get("longitude"):
            key = (h["city"], h["state"])
            cities.setdefault(key, {"coords": [], "pincode": h.get("pincode")})
            cities[key]["coords"].append((h["latitude"], h["longitude"]))
            if not cities[key]["pincode"] and h.get("pincode"):
                cities[key]["pincode"] = h["pincode"]

    pharmacies = []
    for (city, state), info in cities.items():
        coords = info["coords"]
        lat_c = sum(c[0] for c in coords) / len(coords)
        lng_c = sum(c[1] for c in coords) / len(coords)

        n = random.randint(2, 5)
        for i in range(n):
            pharmacies.append({
                "name": make_name(city),
                "phone": make_phone(),
                "address": f"{random.randint(1, 200)}, {random.choice(STREET_WORDS)}",
                "city": city,
                "state": state,
                "pincode": info["pincode"],
                "latitude": jitter(lat_c),
                "longitude": jitter(lng_c),
                "delivery_available": random.random() < 0.6,
                "opens_at": "08:00 AM",
                "closes_at": "10:00 PM",
            })

    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(pharmacies, f, ensure_ascii=False, indent=2)

    print(f"Generated {len(pharmacies)} pharmacies across {len(cities)} cities -> {OUT}")


if __name__ == "__main__":
    main()