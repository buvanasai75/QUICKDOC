import os
import re
import math
import concurrent.futures
from dotenv import load_dotenv
from fastapi import FastAPI, Query
from fastapi.responses import Response
import io
from gtts import gTTS
from fastapi.middleware.cors import CORSMiddleware
from openai import OpenAI
import requests
from deep_translator import GoogleTranslator

load_dotenv()

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

client = OpenAI(
    api_key=os.getenv("GROQ_API_KEY"),
    base_url="https://api.groq.com/openai/v1"
)

GOOGLE_MAPS_API_KEY = os.getenv("GOOGLE_MAPS_API_KEY")

# Where nearby hospitals come from (set HOSPITAL_SOURCE in chatbot-backend/.env):
#   google   -> Google Places first, then the app database   (default)
#   database -> app database first, then Google Places
#   auto     -> same as "database"
HOSPITAL_SOURCE = os.getenv("HOSPITAL_SOURCE", "google").strip().lower()
if not GOOGLE_MAPS_API_KEY:
    print("[startup] GOOGLE_MAPS_API_KEY is not set - Google search disabled, using the database only.")

# Same Supabase project the patient tab uses (public URL + publishable key,
# both already visible in public/index.html). Override in chatbot-backend/.env.
SUPABASE_URL = os.getenv("SUPABASE_URL", "https://wssxypioqutyudwlrhht.supabase.co").rstrip("/")
SUPABASE_KEY = os.getenv("SUPABASE_KEY", "sb_publishable_qICOQQ8DpRbSqnbrD8iePQ_B6bkdWOg")

# chatbot doctor_type -> doctors.specialization value in the database.
# Types missing here (neurologist, nephrologist) have NO doctors in the DB, so
# the DB step is skipped for them and Google Places is used instead.
DB_SPECIALIZATION = {
    "cardiologist": "Cardiologist",
    "dermatologist": "Dermatologist",
    "ophthalmologist": "Ophthalmologist",
    "dentist": "Dentist",
    "general_physician": "General Physician",
    "orthopedic": "Orthopedic",
    "ent_specialist": "Ear-Nose",
    "gynecologist": "Gynecologist/Obstetrician",
    "pediatrician": "Pediatrician",
    "oncologist": "Oncologist",
    "general_surgeon": "General Surgeon",
}

# ─────────────────────────────────────────────
# SPECIALTY → GOOGLE PLACES SEARCH QUERIES
# (its keys are also the list of doctor_type values the LLM may return)
# ─────────────────────────────────────────────
SPECIALTY_SEARCH_MAP = {
    "cardiologist": "cardiologist hospital cardiology clinic",
    "dermatologist": "dermatologist skin clinic",
    "neurologist": "neurologist neurology hospital",
    "ophthalmologist": "eye hospital ophthalmologist clinic",
    "dentist": "dental clinic dentist",
    "nephrologist": "nephrologist kidney hospital",
    "orthopedic": "orthopedic hospital bone joint clinic",
    "ent_specialist": "ENT hospital ear nose throat clinic",
    "gynecologist": "gynecologist maternity hospital women clinic",
    "pediatrician": "pediatrician children hospital",
    "oncologist": "oncologist cancer hospital",
    "general_surgeon": "general surgeon surgical hospital",
    "general_physician": "hospital general physician clinic",
}

# Other spellings the LLM might return -> canonical key above
TYPE_ALIASES = {
    "ent": "ent_specialist", "ent_doctor": "ent_specialist", "ear_nose_throat": "ent_specialist",
    "orthopedist": "orthopedic", "orthopaedic": "orthopedic", "orthopedic_surgeon": "orthopedic",
    "gynaecologist": "gynecologist", "obstetrician": "gynecologist",
    "paediatrician": "pediatrician", "surgeon": "general_surgeon",
    "physician": "general_physician", "general_practitioner": "general_physician",
}

# Guidance the LLM uses to pick the right specialist
SPECIALTY_GUIDE = (
    "- cardiologist: chest pain, palpitations, high blood pressure, breathlessness with heart symptoms\n"
    "- dermatologist: skin rash, acne, itching, hair loss, skin infections\n"
    "- neurologist: recurring/severe headache, seizures, numbness, tremors, memory problems\n"
    "- ophthalmologist: eye pain, red eye, blurred vision\n"
    "- dentist: toothache, gum bleeding or swelling, mouth ulcers\n"
    "- nephrologist: kidney disease, swelling of feet/face, reduced urine\n"
    "- orthopedic: bone, joint, back or neck pain, fractures, sprains\n"
    "- ent_specialist: ear pain, hearing loss, sore throat, sinus, nose bleeds\n"
    "- gynecologist: pregnancy, period problems, pelvic pain in women\n"
    "- pediatrician: illness in an infant or child\n"
    "- oncologist: suspected cancer, unexplained lumps\n"
    "- general_surgeon: hernia, appendicitis, wounds/abscess needing surgery\n"
    "- general_physician: fever, cold, cough, stomach pain, vomiting, weakness, diabetes, "
    "or anything that fits no specialist above\n"
)


def calculate_distance(lat1, lon1, lat2, lon2):
    R = 6371
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(dlon / 2) ** 2
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return round(R * c, 2)


CHAT_MODEL = os.getenv("CHAT_MODEL", "openai/gpt-oss-20b")

TELUGU_RE = re.compile(r"[\u0C00-\u0C7F]")

# Telugu labels for the doctor-type keys (shown instead of raw "general_physician")
DOCTOR_TYPE_TE = {
    "general_physician": "సాధారణ వైద్యుడు (జనరల్ ఫిజిషియన్)",
    "cardiologist": "గుండె వైద్య నిపుణుడు (కార్డియాలజిస్ట్)",
    "dermatologist": "చర్మ వైద్య నిపుణుడు (డెర్మటాలజిస్ట్)",
    "neurologist": "నరాల వైద్య నిపుణుడు (న్యూరాలజిస్ట్)",
    "ophthalmologist": "కంటి వైద్య నిపుణుడు (నేత్ర వైద్యుడు)",
    "dentist": "దంత వైద్యుడు (డెంటిస్ట్)",
    "nephrologist": "మూత్రపిండాల వైద్య నిపుణుడు (నెఫ్రాలజిస్ట్)",
    "orthopedic": "ఎముకల వైద్య నిపుణుడు (ఆర్థోపెడిక్)",
    "ent_specialist": "చెవి, ముక్కు, గొంతు వైద్య నిపుణుడు (ఇ.ఎన్.టి)",
    "gynecologist": "స్త్రీ వైద్య నిపుణులు (గైనకాలజిస్ట్)",
    "pediatrician": "పిల్లల వైద్య నిపుణుడు (పీడియాట్రిషియన్)",
    "oncologist": "క్యాన్సర్ వైద్య నిపుణుడు (ఆంకాలజిస్ట్)",
    "general_surgeon": "శస్త్రచికిత్స నిపుణుడు (జనరల్ సర్జన్)",
}

# English labels where "title-casing the key" would look wrong
DOCTOR_TYPE_EN = {"ent_specialist": "ENT Specialist"}

_translate_pool = concurrent.futures.ThreadPoolExecutor(max_workers=8)


def is_telugu(text: str) -> bool:
    """True if the text is mostly Telugu script (not English)."""
    if not text:
        return False
    letters = [c for c in text if c.isalpha()]
    if not letters:
        return False
    te = sum(1 for c in letters if TELUGU_RE.match(c))
    return te / len(letters) > 0.5


def fahrenheit_to_celsius_text(text: str) -> str:
    """Safety net: rewrite any Fahrenheit temperature in the text as Celsius."""
    def to_c(f):
        return f"{(f - 32) * 5 / 9:.1f}".rstrip("0").rstrip(".") + "°C"

    text = text or ""
    # explicit: 101°F, 101 °F, 101℉, 101 degrees F / Fahrenheit
    text = re.sub(
        r"(\d+(?:\.\d+)?)\s*(?:[°º]\s*F\b|℉|degrees?\s*(?:F\b|Fahrenheit))",
        lambda m: to_c(float(m.group(1))), text, flags=re.I,
    )
    # bare "99.5 F" - only when the number is a plausible body/fever temperature
    def bare(m):
        v = float(m.group(1))
        return to_c(v) if 90 <= v <= 110 else m.group(0)
    return re.sub(r"\b(\d+(?:\.\d+)?)\s*F\b", bare, text)


def has_telugu(text: str) -> bool:
    """True if the text contains ANY Telugu character (typed or spoken Telugu)."""
    return any(TELUGU_RE.match(c) for c in (text or ""))


def translate_text_to_english(text: str, retries: int = 3) -> str:
    """Translate Telugu -> English so the LLM understands the symptoms reliably.
    Falls back to the original text if every attempt fails."""
    if not text:
        return text
    for attempt in range(retries):
        try:
            future = _translate_pool.submit(
                lambda: GoogleTranslator(source="te", target="en").translate(text)
            )
            translated = future.result(timeout=10)
            if translated and translated.strip():
                return translated
        except Exception as e:
            print(f"Input translation error (attempt {attempt + 1}):", e)
    return text


def translate_text_to_telugu(text: str, retries: int = 3) -> str:
    """Translate English -> Telugu. Retries; returns original only if all attempts fail."""
    if not text:
        return text
    for attempt in range(retries):
        try:
            future = _translate_pool.submit(
                lambda: GoogleTranslator(source="en", target="te").translate(text)
            )
            translated = future.result(timeout=10)
            if translated and is_telugu(translated):
                return translated
        except Exception as e:
            print(f"Advice translation error (attempt {attempt + 1}):", e)
    return text


_telugu_name_cache: dict[str, str] = {}


def translate_to_telugu(names: list[str]) -> dict[str, str]:
    if not names:
        return {}

    result = {}
    to_translate = []

    for n in names:
        if n in _telugu_name_cache:
            result[n] = _telugu_name_cache[n]
        else:
            to_translate.append(n)

    if not to_translate:
        return result

    def translate_one(n):
        try:
            translated = GoogleTranslator(source="en", target="te").translate(n)
            return n, (translated if translated else n)
        except Exception as e:
            print("Name translation error:", e)
            return n, n

    with concurrent.futures.ThreadPoolExecutor(max_workers=min(10, len(to_translate))) as executor:
        futures = {executor.submit(translate_one, n): n for n in to_translate}
        try:
            for future in concurrent.futures.as_completed(futures, timeout=8):
                n, translated = future.result()
                result[n] = translated
                _telugu_name_cache[n] = translated
        except concurrent.futures.TimeoutError:
            for future, n in futures.items():
                if n not in result:
                    result[n] = n

    return result


# ─────────────────────────────────────────────
# GOOGLE PLACES API SEARCH
# ─────────────────────────────────────────────
SEARCH_RADIUS_KM = 15


def _places_text_search(lat, lng, query_text, language, radius_km):
    """Google Places text search HARD-restricted to a box around (lat, lng)."""
    dlat = radius_km / 111.0
    dlng = radius_km / (111.0 * max(math.cos(math.radians(lat)), 0.01))
    payload = {
        "textQuery": query_text,
        "locationRestriction": {
            "rectangle": {
                "low": {"latitude": lat - dlat, "longitude": lng - dlng},
                "high": {"latitude": lat + dlat, "longitude": lng + dlng},
            }
        },
        "rankPreference": "RELEVANCE",
        "maxResultCount": 20,
    }
    if language == "te":
        payload["languageCode"] = "te"

    headers = {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": GOOGLE_MAPS_API_KEY,
        "X-Goog-FieldMask": "places.displayName,places.location,places.googleMapsUri,places.formattedAddress",
    }
    response = requests.post(
        "https://places.googleapis.com/v1/places:searchText",
        json=payload, headers=headers, timeout=10,
    )
    if response.status_code != 200:
        print(f"[Google Places API] Error {response.status_code}: {response.text[:300]}")
        return None
    return response.json().get("places", [])


def get_nearby_from_database(lat: float, lng: float, doctor_type: str, language: str = "en"):
    """Nearest hospitals from the app's own Supabase data that have a doctor of
    the matching specialization (same source as the patient tab).

    Filtering happens IN THE DATABASE (doctors joined to hospitals, restricted
    to a box around the user), so a specialist hospital is never missed just
    because it isn't among the N nearest hospitals overall — and hospitals with
    no such doctor are never returned as filler.

    Returns: list (possibly empty) on success, or None if this doctor_type has
    no DB specialization / the lookup failed.
    """
    spec = DB_SPECIALIZATION.get(doctor_type)
    if not spec:
        return None

    headers = {"apikey": SUPABASE_KEY}
    try:
        found = {}
        for deg in (0.1, 0.25, 0.5):  # ~11 km, ~28 km, ~55 km
            found = {}
            offset = 0
            while offset < 5000:
                r = requests.get(
                    f"{SUPABASE_URL}/rest/v1/doctors",
                    headers=headers,
                    params=[
                        ("select", "hospital_id,hospitals!inner(id,name,address,city,latitude,longitude)"),
                        ("specialization", f"eq.{spec}"),
                        ("hospitals.latitude", f"gte.{lat - deg}"),
                        ("hospitals.latitude", f"lte.{lat + deg}"),
                        ("hospitals.longitude", f"gte.{lng - deg}"),
                        ("hospitals.longitude", f"lte.{lng + deg}"),
                        ("order", "hospital_id"),
                        ("limit", 1000),
                        ("offset", offset),
                    ],
                    timeout=10,
                )
                if r.status_code != 200:
                    print(f"[Supabase] Error {r.status_code}: {r.text[:200]}")
                    return None
                page = r.json()
                for d in page:
                    h = d.get("hospitals")
                    if not h or h.get("latitude") is None or h.get("longitude") is None:
                        continue
                    found[h["id"]] = h
                if len(page) < 1000:
                    break
                offset += 1000
            if len(found) >= 5:
                break  # enough specialist hospitals at this radius; otherwise widen

        rows = []
        for h in found.values():
            rows.append({**h, "dist": calculate_distance(lat, lng, h["latitude"], h["longitude"])})
        rows.sort(key=lambda x: x["dist"])
        rows = rows[:10]

        results = [{
            "name": h["name"],
            "city": h.get("city"),
            "distance": h["dist"],
            "maps": f"https://www.google.com/maps?q={h['latitude']},{h['longitude']}",
            "amenity": doctor_type,
            "speciality_tag": doctor_type,
        } for h in rows]

        if language == "te" and results:
            name_map = translate_to_telugu([r["name"] for r in results])
            for r in results:
                r["display_name"] = name_map.get(r["name"], r["name"])
        else:
            for r in results:
                r["display_name"] = r["name"]
        return results

    except Exception as e:
        print(f"[Supabase Exception] {e}")
        return None


def get_nearby_specialists_via_google_api(lat: float, lng: float, doctor_type: str, language: str = "en"):
    if not GOOGLE_MAPS_API_KEY:
        print("[Google Places API Error] GOOGLE_MAPS_API_KEY environment variable is not set.")
        return None

    query_text = SPECIALTY_SEARCH_MAP.get(doctor_type, SPECIALTY_SEARCH_MAP["general_physician"])

    try:
        places = _places_text_search(lat, lng, query_text, language, SEARCH_RADIUS_KM)
        if places is None:
            return None

        results = []
        for place in places:
            name = place.get("displayName", {}).get("text", "Medical Center")
            location = place.get("location", {})
            plat = location.get("latitude")
            plng = location.get("longitude")

            if plat is None or plng is None:
                continue

            dist = calculate_distance(lat, lng, plat, plng)
            if dist > SEARCH_RADIUS_KM:
                continue
            maps_uri = place.get("googleMapsUri") or f"https://www.google.com/maps?q={plat},{plng}"

            results.append({
                "name": name,
                "distance": dist,
                "maps": maps_uri,
                "amenity": doctor_type,
                "speciality_tag": doctor_type,
            })

        # `places` arrives in relevance order: keep the 10 most relevant, then show nearest first
        results = sorted(results[:10], key=lambda x: x["distance"])

        if language == "te" and results:
            # Only translate names Google didn't already return in Telugu
            need = [r["name"] for r in results if not is_telugu(r["name"])]
            name_map = translate_to_telugu(need)
            for r in results:
                r["display_name"] = r["name"] if is_telugu(r["name"]) else name_map.get(r["name"], r["name"])
        else:
            for r in results:
                r["display_name"] = r["name"]

        return results

    except Exception as e:
        print(f"[Google Places API Exception] {e}")
        return None


# ─────────────────────────────────────────────
# CHAT ENDPOINT
# ─────────────────────────────────────────────
def find_nearby(lat, lng, doctor_type, language):
    """Returns (results, used_general_fallback).

    Order depends on HOSPITAL_SOURCE ("google" first by default). Either way,
    only specialty-matched results are returned; if neither source has any,
    the nearest general-physician hospitals are returned and flagged so the
    caller can tell the user they are NOT specialists.
    """
    google_first = HOSPITAL_SOURCE == "google" and bool(GOOGLE_MAPS_API_KEY)
    sources = (
        [get_nearby_specialists_via_google_api, get_nearby_from_database]
        if google_first
        else [get_nearby_from_database, get_nearby_specialists_via_google_api]
    )

    result = None
    for source in sources:
        result = source(lat, lng, doctor_type, language)
        if result:
            return result, False

    if doctor_type != "general_physician":
        general = get_nearby_from_database(lat, lng, "general_physician", language)
        if general:
            return general, True

    return result, False


@app.get("/tts")
def tts(text: str = Query(..., max_length=800), language: str = Query("te")):
    """Text-to-speech (mp3) so Telugu is spoken with a real Telugu voice,
    even when the browser/OS has no Telugu voice installed."""
    lang = "te" if language.lower() == "te" else "en"
    try:
        buf = io.BytesIO()
        if lang == "en":
            gTTS(text=text, lang="en", tld="co.in", slow=False).write_to_fp(buf)  # clear Indian-English voice
        else:
            gTTS(text=text, lang="te", slow=False).write_to_fp(buf)
        return Response(content=buf.getvalue(), media_type="audio/mpeg")
    except Exception as e:
        print("TTS error:", e)
        return Response(status_code=502)


@app.get("/chat")
async def chat(
    message: str = Query(...),
    lat: float = Query(...),
    lng: float = Query(...),
    language: str = Query("en"),
):
    try:
        language = language.lower()
        if language not in ["en", "te"]:
            language = "en"

        # Telugu typed/spoken input: reply in Telugu, and give the model an
        # English version of the symptoms (it is far more reliable that way).
        llm_message = message
        if has_telugu(message):
            language = "te"
            llm_message = translate_text_to_english(message)
            print(f"[chat] Telugu input: {message!r} -> {llm_message!r}")

        valid_types = ", ".join(SPECIALTY_SEARCH_MAP.keys())

        system_prompt = (
            "You are a medical assistant.\n\n"
            "First, decide whether the user's message actually describes a health symptom or "
            "medical concern. If it's just a greeting, thanks, or general chit-chat (e.g. 'hello', "
            "'thanks'), reply with doctor_type: none and give a short friendly conversational reply "
            "as the advice — do NOT tell them to consult a doctor.\n\n"
            f"If it IS a symptom, allowed doctor_type values: {valid_types}\n"
            "Pick the MOST SPECIFIC specialist for the symptom, using this guide:\n"
            f"{SPECIALTY_GUIDE}\n"
            "Always give any temperature in Celsius (°C) only, never Fahrenheit; if the user gives a Fahrenheit value, convert it to Celsius.\n\n"
            "Reply ONLY in this exact format (no extra text):\n"
            "doctor_type: <type or none>\n"
            + (
                "advice: <one or two short, clear sentences written ENTIRELY in Telugu script "
                "(తెలుగు). Use simple everyday Telugu. Do not use English words except unavoidable "
                "units like 38°C>"
                if language == "te"
                else "advice: <one short, clear sentence in English>"
            )
        )

        response = client.chat.completions.create(
            model=CHAT_MODEL,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": llm_message},
            ],
            temperature=0.2,
        )

        output = response.choices[0].message.content.strip()

        doctor_type = "general_physician"
        is_greeting = False
        advice = "Please consult a doctor nearby."

        for line in output.split("\n"):
            line = line.strip()
            if line.lower().startswith("doctor_type:"):
                raw = line.split(":", 1)[1].strip().strip("<>.`*").lower().replace(" ", "_")
                raw = TYPE_ALIASES.get(raw, raw)
                if raw == "none":
                    is_greeting = True
                    doctor_type = "none"
                elif raw in SPECIALTY_SEARCH_MAP:
                    doctor_type = raw
            elif line.lower().startswith("advice:"):
                advice = line.split(":", 1)[1].strip()

        advice = fahrenheit_to_celsius_text(advice)

        # If the model ignored the Telugu instruction, translate as a fallback
        needs_translation = language == "te" and not is_telugu(advice)

        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
            advice_future = (
                executor.submit(translate_text_to_telugu, advice)
                if needs_translation else None
            )
            search_future = executor.submit(
                find_nearby, lat, lng, doctor_type, language
            ) if not is_greeting else None

            if advice_future is not None:
                advice = advice_future.result()
            nearby_result, used_general_fallback = (
                search_future.result() if search_future is not None else (None, False)
            )

        lookup_unavailable = (not is_greeting) and nearby_result is None
        nearby = nearby_result or []

        doctor_type_label = (
            DOCTOR_TYPE_TE.get(doctor_type, doctor_type)
            if language == "te"
            else DOCTOR_TYPE_EN.get(doctor_type, doctor_type.replace("_", " ").title())
        )

        # Be honest when no specialist was found: say these are general hospitals
        if used_general_fallback:
            note = (
                "No matching specialist was found nearby, so these are the nearest general hospitals."
            )
            if language == "te":
                note = translate_text_to_telugu(note)
            advice = f"{advice} {note}"

        location_city = next((d.get("city") for d in nearby if d.get("city")), None)
        if location_city and language == "te":
            location_city = translate_to_telugu([location_city]).get(location_city, location_city)

        return {
            "location_city": location_city,
            "doctor_type": doctor_type,
            "doctor_type_label": doctor_type_label,
            "advice": advice,
            "nearby_doctors": nearby,
            "lookup_unavailable": lookup_unavailable,
        }

    except Exception as e:
        return {"error": str(e)}