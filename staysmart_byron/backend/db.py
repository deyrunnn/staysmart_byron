"""Database layer for StaySmart Byron.

Uses PostgreSQL (via DATABASE_URL, e.g. Neon / Supabase / Render Postgres) when configured,
and falls back to local SQLite (backend/data/staysmart.db) when DATABASE_URL is unset.
"""
import os
import json
import queue
import sqlite3
import hashlib
import secrets
import datetime
from urllib.parse import urlparse
import pandas as pd
import psycopg
from psycopg.rows import dict_row

BASE = os.path.dirname(os.path.abspath(__file__))
CSV_PATH = os.path.join(BASE, "data", "airbnb_listings.csv")


def _load_dotenv():
    env_path = os.path.join(BASE, ".env")
    if not os.path.exists(env_path):
        return
    with open(env_path, "r", encoding="utf-8") as f:
        for line in f:
            s = line.strip()
            if not s or s.startswith("#") or "=" not in s:
                continue
            k, v = s.split("=", 1)
            k, v = k.strip(), v.strip().strip('"').strip("'")
            if k and k not in os.environ:
                os.environ[k] = v


_load_dotenv()

DB_PATH = os.environ.get("STAYSMART_DB", os.path.join(BASE, "data", "staysmart.db"))

MONTH_KEYS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
MONTH_NAMES = dict(zip(MONTH_KEYS, [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
]))
# Southern Hemisphere seasons
SEASON_OF = {
    "dec": "Summer", "jan": "Summer", "feb": "Summer",
    "mar": "Autumn", "apr": "Autumn", "may": "Autumn",
    "jun": "Winter", "jul": "Winter", "aug": "Winter",
    "sep": "Spring", "oct": "Spring", "nov": "Spring",
}

IntegrityError = (sqlite3.IntegrityError, psycopg.IntegrityError)


def database_url():
    return os.environ.get("DATABASE_URL", "").strip()


def is_pg():
    return bool(database_url())


def db_info():
    if is_pg():
        parsed = urlparse(database_url())
        name = (parsed.path or "").lstrip("/") or "postgresql"
        return {"database": "PostgreSQL", "db_name": name}
    size_mb = round(os.path.getsize(DB_PATH) / 1e6, 2) if os.path.exists(DB_PATH) else 0.0
    return {"database": "SQLite", "db_file": os.path.basename(DB_PATH), "db_size_mb": size_mb}


PG_SCHEMA = """
CREATE TABLE IF NOT EXISTS users(
  id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
  password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS dataset_versions(
  id SERIAL PRIMARY KEY, label TEXT NOT NULL, note TEXT, revision INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS imports(
  id SERIAL PRIMARY KEY, filename TEXT, version_id INTEGER REFERENCES dataset_versions(id),
  user_id INTEGER REFERENCES users(id), uploaded INTEGER, accepted INTEGER, rejected INTEGER, duplicates INTEGER,
  missing_json TEXT, warnings_json TEXT, report_json TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS listings(
  id SERIAL PRIMARY KEY, listing_id BIGINT NOT NULL, name TEXT, snapshot TEXT, season TEXT,
  neighbourhood TEXT NOT NULL, property_type TEXT NOT NULL, room_type TEXT NOT NULL,
  accommodates INTEGER NOT NULL CHECK(accommodates >= 1), bedrooms DOUBLE PRECISION, bathrooms DOUBLE PRECISION,
  amenities_count INTEGER, host_is_superhost TEXT, number_of_reviews INTEGER,
  availability_365 INTEGER CHECK(availability_365 BETWEEN 0 AND 365),
  minimum_nights DOUBLE PRECISION, price DOUBLE PRECISION,
  source TEXT NOT NULL CHECK(source IN ('original','manual','import')),
  dataset_version_id INTEGER REFERENCES dataset_versions(id), import_id INTEGER REFERENCES imports(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS ux_listing_snap ON listings(listing_id, COALESCE(snapshot,''));
CREATE INDEX IF NOT EXISTS ix_listing_neigh ON listings(neighbourhood);
CREATE TABLE IF NOT EXISTS model_runs(
  id SERIAL PRIMARY KEY, task TEXT NOT NULL, version INTEGER NOT NULL, algorithm TEXT,
  dataset_version_id INTEGER REFERENCES dataset_versions(id), n_train INTEGER, n_test INTEGER,
  config_json TEXT, metrics_json TEXT, baseline_json TEXT, comparison_json TEXT, importance_json TEXT,
  confusion_json TEXT, checks_json TEXT, coverage_json TEXT, status TEXT NOT NULL DEFAULT 'candidate',
  artifact_path TEXT, user_id INTEGER REFERENCES users(id), trained_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS predictions(
  id SERIAL PRIMARY KEY, user_id INTEGER REFERENCES users(id), task TEXT NOT NULL,
  input_json TEXT, result_json TEXT, model_run_id INTEGER REFERENCES model_runs(id),
  status TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS bookings(
  id SERIAL PRIMARY KEY, reference TEXT NOT NULL, listing_ref TEXT, check_in TEXT NOT NULL,
  check_out TEXT NOT NULL, nights INTEGER, status TEXT NOT NULL, source TEXT, created_at TEXT NOT NULL,
  guest_name TEXT, guest_email TEXT, guest_contact TEXT,
  guest_count INTEGER CHECK(guest_count IS NULL OR guest_count >= 1),
  listing_name TEXT, neighbourhood TEXT, source_note TEXT,
  total_amount DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK(total_amount >= 0),
  amount_paid DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK(amount_paid >= 0),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK(payment_status IN ('unpaid','partial','paid')),
  notes TEXT, updated_at TEXT,
  CHECK(check_out > check_in),
  CHECK(amount_paid <= total_amount));
CREATE UNIQUE INDEX IF NOT EXISTS ux_booking_reference ON bookings(LOWER(reference));
CREATE INDEX IF NOT EXISTS ix_booking_listing ON bookings(listing_ref, check_in, check_out);
CREATE TABLE IF NOT EXISTS app_settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
"""

SQLITE_SCHEMA = """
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
CREATE UNIQUE INDEX IF NOT EXISTS ux_listing_snap ON listings(listing_id, COALESCE(snapshot,''));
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


def _adapt_sql(sql):
    return sql.replace("?", "%s") if is_pg() else sql


_pg_pool = queue.LifoQueue(maxsize=10)


class _PooledPgConn:
    def __init__(self, raw):
        self._raw = raw

    def __getattr__(self, name):
        return getattr(self._raw, name)

    def close(self):
        if self._raw is None:
            return
        try:
            if self._raw.closed:
                return
            if self._raw.info.transaction_status != psycopg.pq.TransactionStatus.IDLE:
                self._raw.rollback()
            _pg_pool.put_nowait(self._raw)
        except Exception:
            try:
                self._raw.close()
            except Exception:
                pass
        finally:
            self._raw = None


def conn():
    if is_pg():
        while True:
            try:
                raw = _pg_pool.get_nowait()
            except queue.Empty:
                raw = psycopg.connect(database_url(), row_factory=dict_row)
                break
            if not raw.closed:
                break
        return _PooledPgConn(raw)
    c = sqlite3.connect(DB_PATH, check_same_thread=False)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA foreign_keys=ON")
    return c


def q(sql, args=(), one=False):
    """Run a SELECT and return a list of dicts (or one dict)."""
    c = conn()
    try:
        cur = c.execute(_adapt_sql(sql), args)
        rows = [dict(r) for r in cur.fetchall()]
    finally:
        c.close()
    return (rows[0] if rows else None) if one else rows


def run(sql, args=()):
    """Run an INSERT/UPDATE/DELETE and return the new row id (for INSERTs)."""
    c = conn()
    try:
        adapted = _adapt_sql(sql)
        if is_pg():
            upper = adapted.lstrip().upper()
            has_id = not any(t in upper for t in ("INTO SESSIONS", "INTO APP_SETTINGS"))
            if upper.startswith("INSERT") and has_id and "RETURNING" not in upper and "ON CONFLICT" not in upper:
                cur = c.execute(adapted + " RETURNING id", args)
                row = cur.fetchone()
                c.commit()
                return row["id"] if row else None
            c.execute(adapted, args)
            c.commit()
            return None
        cur = c.execute(adapted, args)
        c.commit()
        return cur.lastrowid
    finally:
        c.close()


def exec_many(sql, rows):
    if not rows:
        return
    c = conn()
    try:
        cur = c.cursor()
        cur.executemany(_adapt_sql(sql), rows)
        c.commit()
    finally:
        c.close()


def df(sql, args=()):
    return pd.DataFrame(q(sql, args))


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
    c = conn()
    try:
        if is_pg():
            for stmt in [s.strip() for s in PG_SCHEMA.split(";") if s.strip()]:
                c.execute(stmt)
        else:
            os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
            c.executescript(SQLITE_SCHEMA)
        c.commit()
    finally:
        c.close()

    if not q("SELECT id FROM users LIMIT 1"):
        run("INSERT INTO users(email,name,password_hash,role,created_at) VALUES(?,?,?,?,?)",
            ("admin@staysmartbyron.com", "Admin", hash_pw("byron123"), "admin", now()))
    if not get_setting("min_price_obs"):
        set_setting("min_price_obs", 200)
    if not q("SELECT id FROM listings LIMIT 1") and os.path.exists(CSV_PATH):
        seed_original()
    if not is_pg():
        migrate_bookings()
    import ml
    ml.ensure_pretrained()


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
    """Add the manual-booking columns to an existing SQLite bookings table."""
    if is_pg():
        return
    c = conn()
    try:
        have = {r["name"] for r in c.execute("PRAGMA table_info(bookings)").fetchall()}
        for name, ddl in BOOKING_COLUMNS:
            if name not in have:
                c.execute(f"ALTER TABLE bookings ADD COLUMN {name} {ddl}")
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
        try:
            c.execute("CREATE UNIQUE INDEX IF NOT EXISTS ux_booking_reference ON bookings(reference COLLATE NOCASE)")
        except sqlite3.IntegrityError:
            pass
        c.execute("CREATE INDEX IF NOT EXISTS ix_booking_listing ON bookings(listing_ref, check_in, check_out)")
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
    cols = [
        "listing_id", "snapshot", "season", "neighbourhood", "property_type", "room_type", "accommodates",
        "bedrooms", "bathrooms", "amenities_count", "host_is_superhost", "number_of_reviews", "availability_365",
        "minimum_nights", "price", "source", "dataset_version_id", "created_at", "updated_at",
    ]
    d = d[cols].astype(object).where(d[cols].notna(), None)
    sql = f"INSERT INTO listings({','.join(cols)}) VALUES({','.join('?' * len(cols))})"
    rows = d.values.tolist()
    if is_pg():
        # PostgreSQL COPY is ~10x faster than executemany for 24k+ rows over network
        c = conn()
        try:
            with c.cursor() as cur:
                with cur.copy(f"COPY listings({','.join(cols)}) FROM STDIN") as copy:
                    for row in rows:
                        copy.write_row(row)
            c.commit()
        finally:
            c.close()
    else:
        exec_many(sql, rows)


def next_listing_id(taken=()):
    """New IDs for manual/imported rows live in the 900,000,000 range, far below the 19-digit
    Airbnb IDs in the original data, so the browser never rounds them."""
    r = q("SELECT MAX(listing_id) m FROM listings WHERE listing_id BETWEEN 900000000 AND 999999999", one=True)["m"]
    n = max((r or 899_999_999) + 1, max(taken, default=0) + 1)
    while q("SELECT 1 FROM listings WHERE listing_id=?", (n,), one=True) or n in taken:
        n += 1
    return n
