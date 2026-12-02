"""CSV import: detect columns, map them, validate, clean, and save accepted rows."""
import io, re
import numpy as np
import pandas as pd
import db

REQUIRED = ["neighbourhood", "property_type", "room_type", "accommodates"]
OPTIONAL = ["listing_id", "name", "snapshot", "bedrooms", "bathrooms", "amenities_count", "host_is_superhost",
            "number_of_reviews", "availability_365", "minimum_nights", "price"]
FIELDS = REQUIRED + OPTIONAL
NUMERIC = ["accommodates", "bedrooms", "bathrooms", "amenities_count", "number_of_reviews", "availability_365",
           "minimum_nights", "price", "listing_id"]
ALIASES = {
    "neighbourhood": ["neighbourhood", "neighborhood", "area", "lga", "suburb", "neighbourhood_cleansed"],
    "property_type": ["property_type", "property", "type"],
    "room_type": ["room_type", "roomtype", "room"],
    "accommodates": ["accommodates", "guests", "max_guests", "capacity"],
    "listing_id": ["listing_id", "id", "listing"],
    "name": ["name", "listing_name", "title"],
    "snapshot": ["snapshot", "month", "observation_month", "date", "observed"],
    "bedrooms": ["bedrooms", "beds"], "bathrooms": ["bathrooms", "baths"],
    "amenities_count": ["amenities_count", "amenities"], "host_is_superhost": ["host_is_superhost", "superhost"],
    "number_of_reviews": ["number_of_reviews", "reviews"],
    "availability_365": ["availability_365", "availability"],
    "minimum_nights": ["minimum_nights", "min_nights"], "price": ["price", "nightly_price", "price_aud"],
}
TEMPLATE_ROW = ("listing_id,name,snapshot,neighbourhood,property_type,room_type,accommodates,bedrooms,bathrooms,"
                "amenities_count,host_is_superhost,number_of_reviews,availability_365,minimum_nights,price\n"
                "900001,Sample cottage,dec,Byron Shire,Entire home,Entire home/apt,4,2,1,35,Yes,12,180,2,450\n")


def read(text):
    return pd.read_csv(io.StringIO(text), dtype=str, keep_default_na=False, na_values=[""])


def suggest_mapping(cols):
    norm = {re.sub(r"[^a-z0-9_]", "", c.strip().lower().replace(" ", "_")): c for c in cols}
    out = {}
    for f in FIELDS:
        for a in ALIASES[f]:
            if a in norm:
                out[f] = norm[a]
                break
    return out


def preview(text):
    d = read(text)
    return {"rows": int(len(d)), "columns": list(d.columns), "mapping": suggest_mapping(d.columns),
            "sample": d.head(10).fillna("").to_dict("records"), "required": REQUIRED, "optional": OPTIONAL}


def _yes_no(v):
    if v is None or (isinstance(v, float) and np.isnan(v)):
        return None
    return "Yes" if str(v).strip().lower() in ("yes", "y", "true", "t", "1") else "No"


def process(text, mapping, default_month=None):
    """Validate and clean. Returns accepted DataFrame plus a report dictionary."""
    raw = read(text)
    n = len(raw)
    d = pd.DataFrame({f: raw[mapping[f]] if mapping.get(f) in raw.columns else None for f in FIELDS})
    for c in ["neighbourhood", "property_type", "room_type", "name", "snapshot", "host_is_superhost"]:
        d[c] = d[c].astype("object").where(d[c].notna(), None)
        d[c] = d[c].map(lambda v: v.strip() if isinstance(v, str) and v.strip() else None)
    for c in NUMERIC:
        d[c] = pd.to_numeric(d[c], errors="coerce")
    d["host_is_superhost"] = d["host_is_superhost"].map(_yes_no)
    d["snapshot"] = d["snapshot"].map(db.normalise_month)
    if default_month:
        d["snapshot"] = d["snapshot"].fillna(default_month)
    missing = {f: int(d[f].isna().sum()) for f in FIELDS if d[f].isna().any()}
    unmapped_required = [f for f in REQUIRED if f not in mapping]

    reasons = [[] for _ in range(n)]
    def flag(mask, text_):
        for i in np.where(mask.fillna(False).to_numpy())[0]:
            reasons[i].append(text_)
    for f in REQUIRED:
        flag(d[f].isna(), f"missing {f}")
    flag(d["accommodates"] < 1, "accommodates must be at least 1")
    flag((d["availability_365"] < 0) | (d["availability_365"] > 365), "availability_365 must be 0 to 365")
    flag(d["minimum_nights"] < 1, "minimum_nights must be at least 1")
    flag(d["price"] <= 0, "price must be above 0")
    flag((d["bedrooms"] < 0) | (d["bathrooms"] < 0), "bedrooms/bathrooms cannot be negative")

    # duplicates: inside the file, and against rows already stored
    snap_key = d["snapshot"].fillna("")
    in_file = d["listing_id"].notna() & d.assign(k=snap_key).duplicated(subset=["listing_id", "k"], keep="first")
    existing = db.df("SELECT listing_id, IFNULL(snapshot,'') k FROM listings")
    ex = set(zip(existing["listing_id"], existing["k"]))
    in_db = pd.Series([(lid, k) in ex if pd.notna(lid) else False for lid, k in zip(d["listing_id"], snap_key)], index=d.index)
    dup = in_file | in_db
    bad = pd.Series([bool(r) for r in reasons], index=d.index)
    accepted = d[~bad & ~dup].copy()

    rejected = [{"row": i + 2, "reason": "; ".join(r)} for i, r in enumerate(reasons) if r][:1000]
    dup_rows = [{"row": int(i) + 2, "reason": "duplicate listing_id + month"} for i in np.where(dup & ~bad)[0]][:1000]
    warnings = []
    if unmapped_required:
        warnings.append(f"Required columns not mapped: {', '.join(unmapped_required)}. Every row will be rejected.")
    if accepted["snapshot"].isna().any():
        warnings.append(f"{int(accepted['snapshot'].isna().sum())} accepted rows have no observation month. Their "
                        "prices are stored but cannot be tied to a month, so they are not used for price coverage.")
    priced = accepted.dropna(subset=["snapshot", "price"])
    for m, cnt in priced.groupby("snapshot").size().items():
        warnings.append(f"{cnt} priced rows for {db.MONTH_NAMES[m]}. Check these prices were really observed in that month "
                        "and are comparable to the existing data before retraining.")
    if int(d["listing_id"].isna().sum()):
        warnings.append(f"{int(d['listing_id'].isna().sum())} rows have no listing_id. New IDs will be created for accepted rows.")
    report = {"uploaded": n, "accepted": int(len(accepted)), "rejected": int(bad.sum()),
              "duplicates": int((dup & ~bad).sum()), "missing": missing, "warnings": warnings,
              "rejected_rows": rejected + dup_rows}
    return accepted, report


def save(accepted, report, filename, user_id):
    """Create a new dataset version, then insert the accepted rows with source = import."""
    prev = db.current_version()
    vid = db.new_version(f"v{(prev['id'] if prev else 0) + 1}", f"Import of {filename}")
    imp = db.run("INSERT INTO imports(filename,version_id,user_id,uploaded,accepted,rejected,duplicates,missing_json,"
                 "warnings_json,report_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                 (filename, vid, user_id, report["uploaded"], report["accepted"], report["rejected"],
                  report["duplicates"], db.js(report["missing"]), db.js(report["warnings"]),
                  db.js(report["rejected_rows"]), db.now()))
    used = set()
    rows = []
    for _, r in accepted.iterrows():
        lid = r["listing_id"]
        if pd.isna(lid):
            lid = db.next_listing_id(used)
            used.add(lid)
        snap = r["snapshot"] if pd.notna(r["snapshot"]) else None

        def v(c, as_int=False):
            x = r[c]
            return None if pd.isna(x) else (int(x) if as_int else (float(x) if c not in ("neighbourhood",) else x))
        rows.append((int(lid), None if pd.isna(r["name"]) else r["name"], snap, db.SEASON_OF.get(snap),
                     r["neighbourhood"], r["property_type"], r["room_type"], int(r["accommodates"]),
                     v("bedrooms"), v("bathrooms"), v("amenities_count", True), r["host_is_superhost"],
                     v("number_of_reviews", True), v("availability_365", True), v("minimum_nights"), v("price"),
                     "import", vid, imp, db.now(), db.now()))
    c = db.conn()
    c.executemany("INSERT INTO listings(listing_id,name,snapshot,season,neighbourhood,property_type,room_type,"
                  "accommodates,bedrooms,bathrooms,amenities_count,host_is_superhost,number_of_reviews,availability_365,"
                  "minimum_nights,price,source,dataset_version_id,import_id,created_at,updated_at) "
                  "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", rows)
    c.commit()
    c.close()
    return imp, vid
