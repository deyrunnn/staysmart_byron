"""Booking module checks against a throwaway SQLite file. Run from the backend folder:  python tests/test_bookings.py"""
import os, sys, sqlite3, tempfile
tmp = tempfile.mkdtemp()
os.environ["STAYSMART_DB"] = os.path.join(tmp, "t.db")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import db, bookings as B

# 1) build a DB the OLD way: old schema + listings, one legacy booking, then migrate
c = db.conn(); c.executescript(db.SCHEMA); c.commit(); c.close()
db.seed_original()
lid = db.q("SELECT listing_id, neighbourhood FROM listings WHERE name IS NULL LIMIT 1", one=True)
db.run("INSERT INTO bookings(reference,listing_ref,check_in,check_out,nights,status,source,created_at) VALUES(?,?,?,?,?,?,?,?)",
       ("LEGACY-1", str(lid["listing_id"]), "2026-12-24", "2026-12-28", 4, "confirmed", "phone", db.now()))
db.init_db()
db.init_db()  # second run must be harmless
cols = {r["name"] for r in db.q("PRAGMA table_info(bookings)")}
assert {"guest_name","total_amount","payment_status","updated_at","listing_name"} <= cols
old = B.get_booking(1)
print("legacy kept:", old["reference"], old["status"], old["source"], old["payment_status"], old["total_amount"], "|", old["listing_name"])
assert old["listing_name"] and old["neighbourhood"] == lid["neighbourhood"]

L = B.search_listings("Byron", limit=5)
assert len(L) == 5 and len({x["listing_id"] for x in L}) == 5
big = B.search_listings(listing_id=str(lid["listing_id"]))[0]
print("picker row:", big["label"], "| sleeps", big["accommodates"])

def good(**k):
    d = dict(guest_name="Jane Smith", guest_email="jane@example.com", guest_contact="+61 412 345 678", guest_count=2,
             listing_id=str(lid["listing_id"]), check_in="2027-02-01", check_out="2027-02-05", source="Airbnb",
             status="confirmed", total_amount="1200", payment_status="partial", amount_paid="400", notes="Late arrival")
    d.update(k); return d
def fails(fn, field=None, status=None, code=None):
    try: fn()
    except B.BookingError as e:
        if field: assert field in e.fields, (field, e.fields)
        if status: assert e.status == status, (e.status, e.message)
        if code: assert e.extra.get("code") == code
        return e
    raise AssertionError("expected BookingError")

# create + auto reference + nights
b1 = B.create(good())
print("created:", b1["reference"], b1["nights"], b1["remaining_balance"], b1["payment_status"])
assert b1["reference"].startswith("SSB-") and b1["nights"] == 4 and b1["remaining_balance"] == 800
b2 = B.create(good(check_in="2027-03-01", check_out="2027-03-03", payment_status="paid", amount_paid="1200"))
assert b2["reference"] != b1["reference"]
# custom reference + duplicate (case-insensitive)
B.create(good(reference="my-ref-001", check_in="2027-04-01", check_out="2027-04-02"))
fails(lambda: B.create(good(reference="MY-REF-001", check_in="2027-05-01", check_out="2027-05-02")), "reference", 409)
# validation
fails(lambda: B.create(good(guest_name=" ")), "guest_name", 422)
fails(lambda: B.create(good(guest_email="nope")), "guest_email")
fails(lambda: B.create(good(guest_contact="abc")), "guest_contact")
fails(lambda: B.create(good(guest_count=0)), "guest_count")
fails(lambda: B.create(good(guest_count="2.5")), "guest_count")
fails(lambda: B.create(good(listing_id="123")), "listing_id")
fails(lambda: B.create(good(listing_id="")), "listing_id")
fails(lambda: B.create(good(check_out="2027-02-01")), "check_out")
fails(lambda: B.create(good(check_in="2027-02-30")), "check_in")
fails(lambda: B.create(good(total_amount="-5")), "total_amount")
fails(lambda: B.create(good(amount_paid="1300")), "amount_paid")
fails(lambda: B.create(good(amount_paid="-1")), "amount_paid")
fails(lambda: B.create(good(payment_status="paid", amount_paid="400")), "payment_status")
fails(lambda: B.create(good(payment_status="unpaid", amount_paid="400")), "payment_status")
fails(lambda: B.create(good(source="Expedia")), "source")
fails(lambda: B.create(good(status="pending")), "status")
e = fails(lambda: B.create(good(guest_name="", guest_count=0, total_amount="x")))
print("multi-error:", sorted(e.fields))
# overlap: blocked, then allowed after review, back-to-back fine, non-confirmed fine
e = fails(lambda: B.create(good(check_in="2027-02-03", check_out="2027-02-06")), status=409, code="overlap")
print("overlap msg:", e.message)
B.create(good(check_in="2027-02-05", check_out="2027-02-07"))  # checkout day == checkin day is OK
B.create(good(check_in="2027-02-03", check_out="2027-02-06", status="cancelled"))
ov = B.create(good(check_in="2027-02-03", check_out="2027-02-06"), allow_overlap=True)
assert B.conflicts_for(lid["listing_id"], "2027-02-02", "2027-02-04")
# update: self does not conflict, reference stays, changes persist
edit = good(guest_name="Jane Q Smith", guest_count=3, check_in="2027-02-01", check_out="2027-02-04", amount_paid="1200", payment_status="paid")
fails(lambda: B.update(b1["id"], edit), status=409, code="overlap")   # still overlaps the reviewed Feb 3-6 booking
assert B.get_booking(b1["id"])["guest_name"] == "Jane Smith"            # blocked edit changed nothing
u = B.update(b1["id"], edit, allow_overlap=True)
assert u["guest_name"] == "Jane Q Smith" and u["nights"] == 3 and u["reference"] == b1["reference"] and u["remaining_balance"] == 0 and u["updated_at"]
fails(lambda: B.update(b1["id"], good(reference="my-ref-001")), "reference", 409)
fails(lambda: B.update(99999, good()), status=404)
# editing a legacy booking (needs the new fields supplied)
lu = B.update(1, good(reference="LEGACY-1", check_in="2026-12-24", check_out="2026-12-28", source="Other"))
assert lu["source"] == "Other" and lu["reference"] == "LEGACY-1"
# list / filter / search / summary
r = B.list_bookings(search="jane"); print("search jane:", r["total"])
assert r["total"] >= 3
assert B.list_bookings(search=b2["reference"])["total"] == 1
assert B.list_bookings(search="100%")["total"] == 0            # LIKE wildcards are escaped
assert B.list_bookings(status="cancelled")["total"] == 1
assert B.list_bookings(payment_status="paid")["total"] >= 2
assert B.list_bookings(source="Other")["total"] == 1
assert B.list_bookings(date_from="2027-03-01", date_to="2027-03-31")["total"] == 1
assert B.list_bookings(search=big["label"][:12])["total"] >= 1   # listing name search
fails(lambda: B.list_bookings(date_from="bad"), status=422)
p = B.list_bookings(page=1, page_size=2); assert len(p["rows"]) == 2 and p["total"] > 2
s = B.summary(); print("summary:", s)
tot = db.q("SELECT COUNT(*) n FROM bookings", one=True)["n"]
assert s["total"] == tot and s["confirmed"]+s["completed"]+s["cancelled"] == tot
# delete
n0 = B.summary()["total"]; B.delete(b2["id"])
assert B.get_booking(b2["id"]) is None and B.summary()["total"] == n0 - 1
fails(lambda: B.delete(b2["id"]), status=404)
# DB-level guards (bypassing the API)
for sql in ["INSERT INTO bookings(reference,check_in,check_out,status,created_at) VALUES('X1','2027-01-05','2027-01-05','confirmed','n')",
            "INSERT INTO bookings(reference,check_in,check_out,status,created_at,total_amount,amount_paid) VALUES('X2','2027-01-05','2027-01-06','confirmed','n',10,20)",
            "INSERT INTO bookings(reference,check_in,check_out,status,created_at,payment_status) VALUES('X3','2027-01-05','2027-01-06','confirmed','n','weird')",
            "INSERT INTO bookings(reference,check_in,check_out,status,created_at) VALUES('legacy-1','2027-01-05','2027-01-06','confirmed','n')"]:
    try: db.run(sql); raise AssertionError("db accepted: "+sql)
    except sqlite3.IntegrityError as ex: print("db guard ok:", str(ex)[:60])
# dataset untouched
assert db.q("SELECT COUNT(*) n FROM listings WHERE source!='original'", one=True)["n"] == 0
assert db.q("SELECT revision FROM dataset_versions", one=True)["revision"] == 0
print("ALL OK")
