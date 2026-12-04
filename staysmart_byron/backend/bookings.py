"""Manual booking records for StaySmart Byron.

This module holds the rules for administrator-entered reservations: validation, overlap checks,
reference numbers and the SQL. main.py only turns it into HTTP endpoints.

Bookings are kept completely apart from the Airbnb dataset. Nothing here reads availability as a
booking, writes to the listings table, or feeds the models.
"""
import math
import re
import datetime

import db

SOURCES = ["Airbnb", "Direct Booking", "Other"]
STATUSES = ["confirmed", "completed", "cancelled"]
PAYMENT_STATUSES = ["unpaid", "partial", "paid"]
MAX_NIGHTS = 365
MAX_AMOUNT = 10_000_000

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$")
PHONE_RE = re.compile(r"^\+?[\d\s\-().]{7,25}$")
REF_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9\-_/]{2,39}$")


class BookingError(Exception):
    """Carries an HTTP status, a readable message and optional per-field messages."""

    def __init__(self, status, message, fields=None, **extra):
        super().__init__(message)
        self.status, self.message, self.fields, self.extra = status, message, fields or {}, extra


# ------------------------------------------------------------------ small parsers
def _s(v):
    return "" if v is None else str(v).strip()


def _int(v):
    """Whole numbers only. '2' and 2 and 2.0 pass; '2.5', True and 'abc' do not."""
    if isinstance(v, bool):
        return None
    try:
        f = float(str(v).strip())
    except ValueError:
        return None
    return int(f) if math.isfinite(f) and f == int(f) else None


def _money(v):
    """Returns the amount rounded to cents, or None when it is not a usable number."""
    if isinstance(v, bool) or v is None or str(v).strip() == "":
        return None
    try:
        f = float(str(v).replace(",", "").replace("$", "").strip())
    except ValueError:
        return None
    return round(f, 2) if math.isfinite(f) else None


def _date(v):
    try:
        return datetime.date.fromisoformat(_s(v))
    except ValueError:
        return None


def _cents(x):
    return int(round(x * 100))


def listing_label(r):
    return r.get("name") or f"{r['property_type']} in {r['neighbourhood']} #{r['listing_id']}"


# ------------------------------------------------------------------ listings (read only)
def search_listings(search="", listing_id="", limit=20):
    """One row per listing_id (the newest record for it), so the picker is not full of duplicates
    from the four monthly snapshots."""
    w, a = "", []
    if _s(listing_id):
        n = _int(listing_id)
        if n is None:
            return []
        w, a = " WHERE listing_id=?", [n]
    elif _s(search):
        like = f"%{_s(search)}%"
        w = (" WHERE (CAST(listing_id AS TEXT) LIKE ? OR LOWER(COALESCE(name,'')) LIKE LOWER(?) "
             "OR LOWER(neighbourhood) LIKE LOWER(?) OR LOWER(property_type) LIKE LOWER(?))")
        a = [like] * 4
    rows = db.q(f"SELECT l.listing_id, l.name, l.neighbourhood, l.property_type, l.room_type, l.accommodates "
                f"FROM listings l JOIN (SELECT listing_id, MAX(id) mid FROM listings{w} GROUP BY listing_id LIMIT ?) m "
                f"ON l.id=m.mid ORDER BY l.neighbourhood, l.name, l.listing_id", a + [max(1, min(int(limit), 50))])
    for r in rows:
        r["label"] = listing_label(r)
        r["listing_id"] = str(r["listing_id"])  # 19-digit ids would lose digits as JavaScript numbers
    return rows


def _listing(listing_id):
    r = search_listings(listing_id=listing_id, limit=1)
    return r[0] if r else None


# ------------------------------------------------------------------ validation
def validate(p):
    """Checks a booking payload and returns clean values. Raises BookingError(422) with a message
    for every field that is wrong, so the form can show them all at once."""
    f, out = {}, {}

    out["guest_name"] = _s(p.get("guest_name"))
    if not out["guest_name"]:
        f["guest_name"] = "Guest name is required."
    elif len(out["guest_name"]) > 120:
        f["guest_name"] = "Guest name must be 120 characters or fewer."

    out["guest_email"] = _s(p.get("guest_email")) or None
    if out["guest_email"] and (len(out["guest_email"]) > 160 or not EMAIL_RE.match(out["guest_email"])):
        f["guest_email"] = "Enter a valid email address, like name@example.com."

    out["guest_contact"] = _s(p.get("guest_contact")) or None
    if out["guest_contact"]:
        digits = re.sub(r"\D", "", out["guest_contact"])
        if not PHONE_RE.match(out["guest_contact"]) or not 7 <= len(digits) <= 15:
            f["guest_contact"] = "Enter a valid contact number, for example +61 412 345 678."

    out["guest_count"] = _int(p.get("guest_count"))
    if out["guest_count"] is None or out["guest_count"] < 1:
        f["guest_count"] = "Number of guests must be a whole number of 1 or more."
    elif out["guest_count"] > 50:
        f["guest_count"] = "Number of guests looks too high. Use 50 or fewer."

    lst = None
    if not _s(p.get("listing_id")):
        f["listing_id"] = "Choose a property from the list."
    else:
        lst = _listing(p.get("listing_id"))
        if not lst:
            f["listing_id"] = "This listing does not exist in the database. Choose a property from the list."
    out["listing"] = lst

    ci, co = _date(p.get("check_in")), _date(p.get("check_out"))
    if not ci:
        f["check_in"] = "Enter a valid check-in date."
    if not co:
        f["check_out"] = "Enter a valid check-out date."
    out["nights"] = None
    if ci and co:
        if co <= ci:
            f["check_out"] = "Check-out must be after check-in."
        elif (co - ci).days > MAX_NIGHTS:
            f["check_out"] = f"Stays longer than {MAX_NIGHTS} nights are not accepted."
        else:
            out["nights"] = (co - ci).days
    out["check_in"], out["check_out"] = ci, co

    ref = _s(p.get("reference"))
    if ref and not REF_RE.match(ref):
        f["reference"] = "Use 3 to 40 letters, numbers, dashes or slashes, starting with a letter or number."
    out["reference"] = ref

    src = {s.lower(): s for s in SOURCES}.get(_s(p.get("source")).lower())
    if not src:
        f["source"] = "Choose Airbnb, Direct Booking or Other."
    out["source"] = src
    out["source_note"] = _s(p.get("source_note")) or None
    if src != "Other":
        out["source_note"] = None
    elif out["source_note"] and len(out["source_note"]) > 120:
        f["source_note"] = "Keep the source description to 120 characters."

    status = _s(p.get("status")).lower()
    if status not in STATUSES:
        f["status"] = "Choose Confirmed, Completed or Cancelled."
    out["status"] = status

    out["notes"] = _s(p.get("notes")) or None
    if out["notes"] and len(out["notes"]) > 2000:
        f["notes"] = "Notes must be 2000 characters or fewer."

    total, paid = _money(p.get("total_amount")), _money(p.get("amount_paid"))
    if paid is None and _s(p.get("amount_paid")) == "":
        paid = 0.0
    if total is None:
        f["total_amount"] = "Enter the total booking amount in AUD."
    elif total < 0:
        f["total_amount"] = "The total amount cannot be negative."
    elif total > MAX_AMOUNT:
        f["total_amount"] = "The total amount is too large."
    if paid is None:
        f["amount_paid"] = "Enter the amount paid in AUD (use 0 if nothing has been paid)."
    elif paid < 0:
        f["amount_paid"] = "The amount paid cannot be negative."
    elif total is not None and total >= 0 and _cents(paid) > _cents(total):
        f["amount_paid"] = "The amount paid cannot be more than the total amount."
    out["total_amount"], out["amount_paid"] = total, paid

    ps = _s(p.get("payment_status")).lower()
    if ps not in PAYMENT_STATUSES:
        f["payment_status"] = "Choose Unpaid, Partially Paid or Paid."
    elif "amount_paid" not in f and "total_amount" not in f:
        t, a = _cents(total), _cents(paid)
        if ps == "unpaid" and a != 0:
            f["payment_status"] = "Unpaid means nothing has been paid. Set the amount paid to $0.00 or change the status."
        elif ps == "partial" and not (0 < a < t):
            f["payment_status"] = "Partially Paid needs an amount paid above $0.00 and below the total."
        elif ps == "paid" and (t <= 0 or a != t):
            f["payment_status"] = "Paid needs the full amount settled. A balance still remains."
    out["payment_status"] = ps

    if f:
        raise BookingError(422, "Please fix the highlighted fields.", f)
    return out


# ------------------------------------------------------------------ references and conflicts
def next_reference(c=None):
    """SSB-2026-0001, SSB-2026-0002 ... one higher than the largest number used this year."""
    prefix = f"SSB-{datetime.date.today().year}-"
    own = c is None
    c = c or db.conn()
    try:
        rows = c.execute(db._adapt_sql("SELECT reference FROM bookings WHERE LOWER(reference) LIKE LOWER(?)"),
                         (prefix + "%",)).fetchall()
        used = {r["reference"].upper() for r in rows}
        nums = [int(r["reference"][len(prefix):]) for r in rows if r["reference"][len(prefix):].isdigit()]
        n = max(nums, default=0) + 1
        while f"{prefix}{n:04d}".upper() in used:
            n += 1
        return f"{prefix}{n:04d}"
    finally:
        if own:
            c.close()


def find_conflicts(listing_id, check_in, check_out, exclude_id=None, c=None):
    """Confirmed bookings for the same listing whose dates overlap. A guest leaving on the day the
    next one arrives is fine, so the comparison is strict on both sides."""
    sql = ("SELECT id, reference, guest_name, check_in, check_out, status FROM bookings "
           "WHERE listing_ref=? AND status='confirmed' AND check_in < ? AND check_out > ?")
    args = [str(listing_id), str(check_out), str(check_in)]
    if exclude_id:
        sql += " AND id != ?"
        args.append(int(exclude_id))
    sql += " ORDER BY check_in"
    if c is not None:
        return [dict(r) for r in c.execute(db._adapt_sql(sql), args).fetchall()]
    return db.q(sql, args)


def conflicts_for(listing_id, check_in, check_out, exclude_id=None):
    ci, co = _date(check_in), _date(check_out)
    if not _s(listing_id) or not ci or not co or co <= ci:
        return []
    n = _int(listing_id)
    return find_conflicts(n, ci.isoformat(), co.isoformat(), exclude_id) if n is not None else []


def _overlap_message(conflicts):
    c = conflicts[0]
    more = f" and {len(conflicts) - 1} more" if len(conflicts) > 1 else ""
    return (f"These dates overlap confirmed booking {c['reference']} ({c['check_in']} to {c['check_out']}){more} "
            f"for the same property. Review the conflict before saving.")


# ------------------------------------------------------------------ reads
def _shape(r):
    r["listing_id"] = r.get("listing_ref")
    r["total_amount"] = round(r.get("total_amount") or 0, 2)
    r["amount_paid"] = round(r.get("amount_paid") or 0, 2)
    r["remaining_balance"] = round(r["total_amount"] - r["amount_paid"], 2)
    r["payment_status"] = r.get("payment_status") or "unpaid"
    return r


def _like(s):
    return "%" + s.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def list_bookings(search="", status="", payment_status="", source="", date_from="", date_to="",
                  sort="id", order="desc", page=1, page_size=10):
    w, a = [], []
    if _s(search):
        w.append("(LOWER(reference) LIKE LOWER(?) ESCAPE '\\' OR LOWER(COALESCE(guest_name,'')) LIKE LOWER(?) ESCAPE '\\' "
                 "OR LOWER(COALESCE(listing_name,'')) LIKE LOWER(?) ESCAPE '\\')")
        a += [_like(_s(search))] * 3
    for col, val in (("status", status), ("payment_status", payment_status), ("source", source)):
        if _s(val):
            w.append(f"LOWER({col})=?")
            a.append(_s(val).lower())
    for col_op, val, label in (("check_in>=?", date_from, "From"), ("check_in<=?", date_to, "To")):
        if _s(val):
            d = _date(val)
            if not d:
                raise BookingError(422, f"{label} date must look like 2026-12-24.")
            w.append(col_op)
            a.append(d.isoformat())
    where = " WHERE " + " AND ".join(w) if w else ""
    sort = sort if sort in {"id", "check_in", "check_out", "total_amount", "created_at"} else "id"
    order = "ASC" if str(order).lower() == "asc" else "DESC"
    page, page_size = max(1, int(page)), max(1, min(int(page_size), 100))
    total = db.q(f"SELECT COUNT(*) n FROM bookings{where}", a, one=True)["n"]
    rows = db.q(f"SELECT * FROM bookings{where} ORDER BY {sort} {order}, id DESC LIMIT ? OFFSET ?",
                a + [page_size, (page - 1) * page_size])
    return {"total": total, "page": page, "page_size": page_size, "rows": [_shape(r) for r in rows]}


def get_booking(bid):
    r = db.q("SELECT * FROM bookings WHERE id=?", (bid,), one=True)
    if not r:
        return None
    r = _shape(r)
    live = _listing(r["listing_ref"]) if _s(r.get("listing_ref")) else None
    r["listing"] = live or ({"listing_id": r["listing_ref"], "label": r.get("listing_name") or f"Listing #{r['listing_ref']}",
                             "name": r.get("listing_name"), "neighbourhood": r.get("neighbourhood"),
                             "removed": True} if _s(r.get("listing_ref")) else None)
    return r


def summary():
    r = db.q("""SELECT COUNT(*) total,
                 COALESCE(SUM(CASE WHEN LOWER(status)='confirmed' THEN 1 ELSE 0 END),0) confirmed,
                 COALESCE(SUM(CASE WHEN LOWER(status)='completed' THEN 1 ELSE 0 END),0) completed,
                 COALESCE(SUM(CASE WHEN LOWER(status)='cancelled' THEN 1 ELSE 0 END),0) cancelled,
                 COALESCE(SUM(CASE WHEN LOWER(status)!='cancelled' THEN total_amount ELSE 0 END),0) revenue,
                 COALESCE(SUM(CASE WHEN LOWER(status)!='cancelled' THEN amount_paid ELSE 0 END),0) collected
               FROM bookings""", one=True)
    r["revenue"], r["collected"] = round(float(r["revenue"]), 2), round(float(r["collected"]), 2)
    r["outstanding"] = round(r["revenue"] - r["collected"], 2)
    r["currency"] = "AUD"
    return r


# ------------------------------------------------------------------ writes
def _values(v, ref):
    lst = v["listing"]
    return (ref, str(lst["listing_id"]), lst["label"], lst["neighbourhood"], v["check_in"].isoformat(),
            v["check_out"].isoformat(), v["nights"], v["status"], v["source"], v["source_note"], v["guest_name"],
            v["guest_email"], v["guest_contact"], v["guest_count"], v["total_amount"], v["amount_paid"],
            v["payment_status"], v["notes"])


def _transaction(work):
    """Runs work(conn) inside one write transaction."""
    c = db.conn()
    try:
        if not db.is_pg():
            c.isolation_level = None
            c.execute("BEGIN IMMEDIATE")
        result = work(c)
        c.commit()
        return result
    except BookingError:
        c.rollback()
        raise
    except db.IntegrityError as e:
        c.rollback()
        if "reference" in str(e).lower():
            raise BookingError(409, "This booking reference is already in use.", {"reference": "This booking reference is already in use."})
        raise BookingError(422, f"The database rejected this booking: {e}")
    except Exception:
        c.rollback()
        raise
    finally:
        c.close()


def _ref_taken(c, ref, exclude_id=None):
    sql, a = "SELECT id FROM bookings WHERE LOWER(reference)=LOWER(?)", [ref]
    if exclude_id:
        sql, a = sql + " AND id != ?", a + [exclude_id]
    return c.execute(db._adapt_sql(sql), a).fetchone() is not None


def _check_overlap(c, v, exclude_id, allow):
    if v["status"] != "confirmed":
        return
    found = find_conflicts(v["listing"]["listing_id"], v["check_in"].isoformat(), v["check_out"].isoformat(), exclude_id, c)
    if found and not allow:
        raise BookingError(409, _overlap_message(found), code="overlap", conflicts=found)


COLS = ("reference,listing_ref,listing_name,neighbourhood,check_in,check_out,nights,status,source,source_note,guest_name,"
        "guest_email,guest_contact,guest_count,total_amount,amount_paid,payment_status,notes")


def create(p, allow_overlap=False):
    v = validate(p)

    def work(c):
        ref = v["reference"] or next_reference(c)
        if _ref_taken(c, ref):
            raise BookingError(409, "This booking reference is already in use.", {"reference": "This booking reference is already in use."})
        _check_overlap(c, v, None, allow_overlap)
        now = db.now()
        sql = f"INSERT INTO bookings({COLS},created_at,updated_at) VALUES({','.join('?' * 18)},?,?)"
        args = _values(v, ref) + (now, now)
        if db.is_pg():
            row = c.execute(db._adapt_sql(sql + " RETURNING id"), args).fetchone()
            return row["id"]
        cur = c.execute(sql, args)
        return cur.lastrowid

    return get_booking(_transaction(work))


def update(bid, p, allow_overlap=False):
    v = validate(p)

    def work(c):
        old = c.execute(db._adapt_sql("SELECT reference FROM bookings WHERE id=?"), (bid,)).fetchone()
        if not old:
            raise BookingError(404, "Booking not found. It may have been deleted already.")
        ref = v["reference"] or old["reference"]
        if _ref_taken(c, ref, bid):
            raise BookingError(409, "This booking reference is already in use.", {"reference": "This booking reference is already in use."})
        _check_overlap(c, v, bid, allow_overlap)
        sets = ",".join(f"{col}=?" for col in COLS.split(","))
        c.execute(db._adapt_sql(f"UPDATE bookings SET {sets},updated_at=? WHERE id=?"), _values(v, ref) + (db.now(), bid))
        return bid

    return get_booking(_transaction(work))


def delete(bid):
    def work(c):
        if not c.execute(db._adapt_sql("SELECT id FROM bookings WHERE id=?"), (bid,)).fetchone():
            raise BookingError(404, "Booking not found. It may have been deleted already.")
        c.execute(db._adapt_sql("DELETE FROM bookings WHERE id=?"), (bid,))
        return True

    return _transaction(work)
