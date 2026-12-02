"""SQLite layer for StaySmart Byron.

Uses Python's built-in sqlite3, so there is nothing extra to install.
Everything the app stores lives in one file: backend/data/staysmart.db
"""
import os, json, sqlite3, hashlib, secrets, datetime
import pandas as pd

BASE = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("STAYSMART_DB", os.path.join(BASE, "data", "staysmart.db"))
CSV_PATH = os.path.join(BASE, "data", "airbnb_listings.csv")

MONTH_KEYS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
MONTH_NAMES = dict(zip(MONTH_KEYS, ["January", "February", "March", "April", "May", "June", "July",
                                    "August", "September", "October", "November", "December"]))
# Southern Hemisphere seasons
SEASON_OF = {"dec": "Summer", "jan": "Summer", "feb": "Summer", "mar": "Autumn", "apr": "Autumn", "may": "Autumn",
             "jun": "Winter", "jul": "Winter", "aug": "Winter", "sep": "Spring", "oct": "Spring", "nov": "Spring"}

SCHEMA = """
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
  password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS dataset_versions(
  id INTEGER PRIMARY KEY AUTOINCREMENT, label TEXT NOT NULL, note TEXT, revision INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS imports(
  id INTEGER PRIMARY KEY AUTOINCREMENT, filename TEXT, version_id INTEGER REFERENCES dataset_versions(id),
  user_id INTEGER REFERENCES users(id), uploaded INTEGER, accepted INTEGER, rejected INTEGER, duplicates INTEGER,
  missing_json TEXT, warnings_json TEXT, report_json TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS listings(
  id INTEGER PRIMARY KEY AUTOINCREMENT, listing_id INTEGER NOT NULL, name TEXT, snapshot TEXT, season TEXT,
  neighbourhood TEXT NOT NULL, property_type TEXT NOT NULL, room_type TEXT NOT NULL,
  accommodates INTEGER NOT NULL CHECK(accommodates >= 1), bedrooms REAL, bathrooms REAL, amenities_count INTEGER,
  host_is_superhost TEXT, number_of_reviews INTEGER, availability_365 INTEGER CHECK(availability_365 BETWEEN 0 AND 365),
  minimum_nights REAL, price REAL,
  source TEXT NOT NULL CHECK(source IN ('original','manual','import')),
  dataset_version_id INTEGER REFERENCES dataset_versions(id), import_id INTEGER REFERENCES imports(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS ux_listing_snap ON listings(listing_id, IFNULL(snapshot,''));
CREATE INDEX IF NOT EXISTS ix_listing_neigh ON listings(neighbourhood);
CREATE TABLE IF NOT EXISTS model_runs(
  id INTEGER PRIMARY KEY AUTOINCREMENT, task TEXT NOT NULL, version INTEGER NOT NULL, algorithm TEXT,
  dataset_version_id INTEGER REFERENCES dataset_versions(id), n_train INTEGER, n_test INTEGER,
  config_json TEXT, metrics_json TEXT, baseline_json TEXT, comparison_json TEXT, importance_json TEXT,
  confusion_json TEXT, checks_json TEXT, coverage_json TEXT, status TEXT NOT NULL DEFAULT 'candidate',
  artifact_path TEXT, user_id INTEGER REFERENCES users(id), trained_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS predictions(
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER REFERENCES users(id), task TEXT NOT NULL,
  input_json TEXT, result_json TEXT, model_run_id INTEGER REFERENCES model_runs(id),
  status TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS bookings(
  id INTEGER PRIMARY KEY AUTOINCREMENT, reference TEXT NOT NULL, listing_ref TEXT, check_in TEXT NOT NULL,
  check_out TEXT NOT NULL, nights INTEGER, status TEXT NOT NULL, source TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS app_settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
"""


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")


def conn():
    c = sqlite3.connect(DB_PATH, check_same_thread=False)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA foreign_keys=ON")
    return c


def q(sql, args=(), one=False):
    """Run a SELECT and return a list of dicts (or one dict)."""
    c = conn()
    try:
        rows = [dict(r) for r in c.execute(sql, args).fetchall()]
    finally:
        c.close()
    return (rows[0] if rows else None) if one else rows


def run(sql, args=()):
    """Run an INSERT/UPDATE/DELETE and return the new row id."""
    c = conn()
    try:
        cur = c.execute(sql, args)
        c.commit()
        return cur.lastrowid
    finally:
        c.close()


def df(sql, args=()):
    c = conn()
    try:
        return pd.read_sql_query(sql, c, params=args)
    finally:
        c.close()


def js(v):
    return json.dumps(v, default=str)


# ------------------------------------------------------------------ passwords
def hash_pw(pw, salt=None):
    salt = salt or secrets.token_hex(8)
    h = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), 100_000).hex()
    return f"{salt}${h}"


def check_pw(pw, stored):
    salt = stored.split("$", 1)[0]
    return secrets.compare_digest(hash_pw(pw, salt), stored)


# ------------------------------------------------------------------ settings
def get_setting(key, default=None):
    r = q("SELECT value FROM app_settings WHERE key=?", (key,), one=True)
    return r["value"] if r else default


def set_setting(key, value):
    run("INSERT INTO app_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        (key, str(value)))


# ------------------------------------------------------------------ versions
def current_version():
    return q("SELECT * FROM dataset_versions ORDER BY id DESC LIMIT 1", one=True)


def bump_revision():
    """Manual add/edit/delete changes the data without a new version, so we count revisions."""
    v = current_version()
    if v:
        run("UPDATE dataset_versions SET revision=revision+1 WHERE id=?", (v["id"],))


def new_version(label, note):
    return run("INSERT INTO dataset_versions(label,note,revision,created_at) VALUES(?,?,0,?)", (label, note, now()))


# ------------------------------------------------------------------ init + seed
def normalise_month(v):
    """'march' -> 'mar', 'Sept' -> 'sep', '2026-12-01' -> 'dec'. Returns None if unknown."""
    if v is None or (isinstance(v, float) and pd.isna(v)):
        return None
    s = str(v).strip().lower()
    if not s:
        return None
    if s[:3] in MONTH_KEYS:
        return s[:3]
    for part in (s[5:7], s[3:5], s):
        if part.isdigit() and 1 <= int(part) <= 12:
            return MONTH_KEYS[int(part) - 1]
    return None


def init_db():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    c = conn()
    c.executescript(SCHEMA)
    c.commit()
    c.close()
    if not q("SELECT id FROM users LIMIT 1"):
        run("INSERT INTO users(email,name,password_hash,role,created_at) VALUES(?,?,?,?,?)",
            ("admin@staysmartbyron.com", "Admin", hash_pw("byron123"), "admin", now()))
    if not get_setting("min_price_obs"):
        set_setting("min_price_obs", 200)
    if not q("SELECT id FROM listings LIMIT 1") and os.path.exists(CSV_PATH):
        seed_original()
    migrate_bookings()


# New booking columns. The original table only had reference, listing_ref, dates, status and source,
# so each new column gets a default and existing rows stay valid. Names that already existed
# (reference, listing_ref, status, source) are kept as they are.
BOOKING_COLUMNS = [
    ("guest_name", "TEXT"),
    ("guest_email", "TEXT"),
    ("guest_contact", "TEXT"),
    ("guest_count", "INTEGER CHECK(guest_count IS NULL OR guest_count >= 1)"),
    ("listing_name", "TEXT"),
    ("neighbourhood", "TEXT"),
    ("source_note", "TEXT"),
    ("total_amount", "REAL NOT NULL DEFAULT 0 CHECK(total_amount >= 0)"),
    ("amount_paid", "REAL NOT NULL DEFAULT 0 CHECK(amount_paid >= 0)"),
    ("payment_status", "TEXT NOT NULL DEFAULT 'unpaid' CHECK(payment_status IN ('unpaid','partial','paid'))"),
    ("notes", "TEXT"),
    ("updated_at", "TEXT"),
]


def migrate_bookings():
    """Add the manual-booking columns to an existing bookings table. Safe to run on every start:
    it only adds what is missing and never deletes or rewrites existing booking rows."""
    c = conn()
    try:
        have = {r["name"] for r in c.execute("PRAGMA table_info(bookings)").fetchall()}
        for name, ddl in BOOKING_COLUMNS:
            if name not in have:
                c.execute(f"ALTER TABLE bookings ADD COLUMN {name} {ddl}")
        # database-level guards, so a bad write is stopped even if it skips the API
        c.execute("""CREATE TRIGGER IF NOT EXISTS trg_booking_dates_ins BEFORE INSERT ON bookings
                     WHEN NEW.check_out <= NEW.check_in
                     BEGIN SELECT RAISE(ABORT, 'check_out must be after check_in'); END""")
        c.execute("""CREATE TRIGGER IF NOT EXISTS trg_booking_dates_upd BEFORE UPDATE OF check_in, check_out ON bookings
                     WHEN NEW.check_out <= NEW.check_in
                     BEGIN SELECT RAISE(ABORT, 'check_out must be after check_in'); END""")
        c.execute("""CREATE TRIGGER IF NOT EXISTS trg_booking_paid_ins BEFORE INSERT ON bookings
                     WHEN NEW.amount_paid > NEW.total_amount
                     BEGIN SELECT RAISE(ABORT, 'amount_paid cannot exceed total_amount'); END""")
        c.execute("""CREATE TRIGGER IF NOT EXISTS trg_booking_paid_upd BEFORE UPDATE OF amount_paid, total_amount ON bookings
                     WHEN NEW.amount_paid > NEW.total_amount
                     BEGIN SELECT RAISE(ABORT, 'amount_paid cannot exceed total_amount'); END""")
        # references must be unique ignoring case; if old data already has duplicates we skip the
        # index and the API check still blocks new duplicates
        try:
            c.execute("CREATE UNIQUE INDEX IF NOT EXISTS ux_booking_reference ON bookings(reference COLLATE NOCASE)")
        except sqlite3.IntegrityError:
            pass
        c.execute("CREATE INDEX IF NOT EXISTS ix_booking_listing ON bookings(listing_ref, check_in, check_out)")
        # old rows that point at a real listing get its name and area copied in, so search works for them too
        c.execute("""UPDATE bookings SET
            listing_name=(SELECT COALESCE(NULLIF(l.name,''), l.property_type||' in '||l.neighbourhood||' #'||l.listing_id)
                          FROM listings l WHERE l.listing_id=CAST(bookings.listing_ref AS INTEGER) ORDER BY l.id DESC LIMIT 1),
            neighbourhood=(SELECT l.neighbourhood FROM listings l
                           WHERE l.listing_id=CAST(bookings.listing_ref AS INTEGER) ORDER BY l.id DESC LIMIT 1)
            WHERE listing_name IS NULL AND listing_ref GLOB '[0-9]*'""")
        c.commit()
    finally:
        c.close()


def seed_original():
    """Load the bundled Northern Rivers CSV once, as dataset version v1."""
    d = pd.read_csv(CSV_PATH)
    d["snapshot"] = d["snapshot"].map(normalise_month)
    d = d.drop_duplicates(subset=["listing_id", "snapshot"])
    vid = new_version("v1", "Original Northern Rivers Airbnb dataset (March, June, September and December snapshots)")
    d["season"] = d["snapshot"].map(SEASON_OF)
    d["source"], d["dataset_version_id"], d["created_at"], d["updated_at"] = "original", vid, now(), now()
    cols = ["listing_id", "snapshot", "season", "neighbourhood", "property_type", "room_type", "accommodates",
            "bedrooms", "bathrooms", "amenities_count", "host_is_superhost", "number_of_reviews", "availability_365",
            "minimum_nights", "price", "source", "dataset_version_id", "created_at", "updated_at"]
    d = d[cols].astype(object).where(d[cols].notna(), None)
    c = conn()
    c.executemany(f"INSERT INTO listings({','.join(cols)}) VALUES({','.join('?' * len(cols))})", d.values.tolist())
    c.commit()
    c.close()


def next_listing_id(taken=()):
    """New IDs for manual/imported rows live in the 900,000,000 range, far below the 19-digit
    Airbnb IDs in the original data, so the browser never rounds them."""
    r = q("SELECT MAX(listing_id) m FROM listings WHERE listing_id BETWEEN 900000000 AND 999999999", one=True)["m"]
    n = max((r or 899_999_999) + 1, max(taken, default=0) + 1)
    while q("SELECT 1 FROM listings WHERE listing_id=?", (n,), one=True) or n in taken:
        n += 1
    return n
