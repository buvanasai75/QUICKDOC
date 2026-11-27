// Classifies a hospital by the medicine system / department its NAME actually
// signals (e.g. "Sharma Homoeopathic Clinic" -> Homoeopath only,
// "City Eye Hospital" -> Ophthalmologist only), so doctors seeded against it
// are plausible for that facility instead of picked from all specialities at
// random.
//
// Used by:
//   - seed-more-doctors.js   (deciding specialities for NEW synthetic doctors)
//   - fix-doctor-specialities.js (re-classifying doctors already in the DB)

const QUALIFICATIONS = {
  "Dentist":                   "BDS, MDS",
  "Gynecologist/Obstetrician": "MBBS, MD (Obstetrics & Gynaecology)",
  "General Physician":         "MBBS, MD (General Medicine)",
  "Dermatologist":             "MBBS, MD (Dermatology)",
  "Ear-Nose":                  "MBBS, MS (ENT)",
  "Homoeopath":                "BHMS",
  "Ayurveda":                  "BAMS",
  "Ophthalmologist":           "MBBS, MS (Ophthalmology)",
  "Orthopedic":                "MBBS, MS (Orthopedics)",
  "Cardiologist":              "MBBS, MD, DM (Cardiology)",
  "Oncologist":                "MBBS, MD, DM (Oncology)",
  "General Surgeon":           "MBBS, MS (General Surgery)",
  "Pediatrician":              "MBBS, MD (Pediatrics)",
};

// Traditional/alternative-medicine and single-department facilities: the
// hospital's name pins it to ONE plausible speciality. Checked in this order
// — most specific keyword wins, so e.g. "Ayurvedic Eye Hospital" (rare, but
// possible) matches "eye" only if it comes before "ayurved"; here we keep
// the medicine-system checks first since they're the most exclusive.
const NARROW_RULES = [
  { test: /homoeo|homeo/i,              specialities: ["Homoeopath"] },
  { test: /ayurved/i,                   specialities: ["Ayurveda"] },
  { test: /dental|dentist/i,            specialities: ["Dentist"] },
  { test: /ophthal|\beye\b/i,           specialities: ["Ophthalmologist"] },
  { test: /\bent\b|ear.?nose/i,         specialities: ["Ear-Nose"] },
  { test: /cardiac|cardio/i,            specialities: ["Cardiologist"] },
  { test: /cancer|oncol/i,              specialities: ["Oncologist"] },
  { test: /ortho/i,                     specialities: ["Orthopedic"] },
  { test: /skin|derma/i,                specialities: ["Dermatologist"] },
  { test: /maternity|women|gynec/i,     specialities: ["Gynecologist/Obstetrician"] },
  { test: /child|pediatr/i,             specialities: ["Pediatrician"] },
  { test: /surgical|surgery|trauma/i,   specialities: ["General Surgeon", "Orthopedic"] },
];

// General-purpose facilities (multi-speciality/general/district hospitals,
// nursing homes, CHCs, PHCs, unlabelled clinics) — and the fallback for any
// hospital whose name doesn't hint at a type. Deliberately excludes
// Homoeopath/Ayurveda: those are almost always separate dedicated clinics in
// the real data, not departments inside a general hospital.
const GENERAL_POOL = [
  "General Physician", "Dentist", "Gynecologist/Obstetrician",
  "Dermatologist", "Ear-Nose", "Orthopedic", "General Surgeon",
];

// Maps free-text specialities that may already be present on the hospital
// row's own `specialties` column (imported from the government dataset,
// ~9% of rows) onto our taxonomy. Only used when that data is present.
const IMPORTED_SPECIALTY_MAP = {
  "dental": "Dentist", "dentistry": "Dentist",
  "gynaecology": "Gynecologist/Obstetrician", "gynecology": "Gynecologist/Obstetrician", "obstetrics": "Gynecologist/Obstetrician",
  "ophthalmology": "Ophthalmologist", "eye": "Ophthalmologist",
  "ent": "Ear-Nose", "otorhinolaryngology": "Ear-Nose",
  "cardiology": "Cardiologist",
  "oncology": "Oncologist",
  "orthopaedics": "Orthopedic", "orthopedics": "Orthopedic",
  "dermatology": "Dermatologist",
  "paediatrics": "Pediatrician", "pediatrics": "Pediatrician",
  "general medicine": "General Physician", "medicine": "General Physician",
  "general surgery": "General Surgeon", "surgery": "General Surgeon",
  "homoeopathy": "Homoeopath", "homeopathy": "Homoeopath",
  "ayurveda": "Ayurveda",
};

/**
 * Returns the list of specialities plausible for a hospital, given its name
 * and (optionally) its own `specialties` column from the imported dataset.
 * Always returns at least one entry.
 */
function classifyHospital(name, importedSpecialties) {
  if (importedSpecialties && importedSpecialties.length) {
    const mapped = [...new Set(
      importedSpecialties
        .map(s => IMPORTED_SPECIALTY_MAP[String(s).trim().toLowerCase()])
        .filter(Boolean)
    )];
    if (mapped.length) return mapped;
  }

  const n = (name || "").toLowerCase();
  for (const rule of NARROW_RULES) {
    if (rule.test.test(n)) return rule.specialities;
  }
  return GENERAL_POOL;
}

function pickSpeciality(name, importedSpecialties) {
  const allowed = classifyHospital(name, importedSpecialties);
  return allowed[Math.floor(Math.random() * allowed.length)];
}

module.exports = { classifyHospital, pickSpeciality, QUALIFICATIONS, GENERAL_POOL };
