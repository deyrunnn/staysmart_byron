"""StaySmart Byron - internal FastAPI backend (used only by the React frontend).

Run from the backend folder:  uvicorn main:app --reload --port 8000
No external APIs are called anywhere in this project.
"""
import io, os, json, secrets, sys, threading
from typing import Optional
import pandas as pd
from fastapi import FastAPI, Body, Depends, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field

import db, ml, analytics, importer, bookings
from analytics import clean

app = FastAPI(title="StaySmart Byron API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup():
    db.init_db()


# ------------------------------------------------------------------ auth
def user(authorization: Optional[str] = Header(None)):
    token = (authorization or "").replace("Bearer ", "").strip()
    u = db.q("SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?", (token,), one=True)
    if not u:
        raise HTTPException(401, "Please sign in again.")
    return u


def admin(u=Depends(user)):
    if u["role"] != "admin":
        raise HTTPException(403, "Only administrators can do this.")
    return u


def public(u):
    return {"id": u["id"], "email": u["email"], "name": u["name"], "role": u["role"]}


class Login(BaseModel):
    email: str
    password: str


class Register(Login):
    name: str = Field(min_length=2)


@app.post("/api/auth/login")
def login(b: Login):
    u = db.q("SELECT * FROM users WHERE email=?", (b.email.strip().lower(),), one=True)
    if not u or not db.check_pw(b.password, u["password_hash"]):
        raise HTTPException(401, "Email or password is incorrect.")
    token = secrets.token_hex(24)
    db.run("INSERT INTO sessions(token,user_id,created_at) VALUES(?,?,?)", (token, u["id"], db.now()))
    return {"token": token, "user": public(u)}


@app.post("/api/auth/register")
def register(b: Register):
    if len(b.password) < 6:
        raise HTTPException(422, "Password must be at least 6 characters.")
    if db.q("SELECT id FROM users WHERE email=?", (b.email.strip().lower(),), one=True):
        raise HTTPException(409, "That email is already registered.")
    db.run("INSERT INTO users(email,name,password_hash,role,created_at) VALUES(?,?,?,?,?)",
           (b.email.strip().lower(), b.name.strip(), db.hash_pw(b.password), "user", db.now()))
    return login(Login(email=b.email, password=b.password))


@app.get("/api/auth/me")
def me(u=Depends(user)):
    return public(u)


class Profile(BaseModel):
    name: str = Field(min_length=2)


@app.put("/api/auth/me")
def update_me(b: Profile, u=Depends(user)):
    db.run("UPDATE users SET name=? WHERE id=?", (b.name.strip(), u["id"]))
    return public({**u, "name": b.name.strip()})


class Password(BaseModel):
    current: str
    new: str = Field(min_length=6)


@app.post("/api/auth/password")
def change_password(b: Password, u=Depends(user)):
    if not db.check_pw(b.current, u["password_hash"]):
        raise HTTPException(401, "Current password is incorrect.")
    db.run("UPDATE users SET password_hash=? WHERE id=?", (db.hash_pw(b.new), u["id"]))
    return {"ok": True}


@app.post("/api/auth/logout")
def logout(authorization: Optional[str] = Header(None)):
    db.run("DELETE FROM sessions WHERE token=?", ((authorization or "").replace("Bearer ", ""),))
    return {"ok": True}


# ------------------------------------------------------------------ meta + overview
@app.get("/api/meta")
def meta(u=Depends(user)):
    d = db.df("SELECT neighbourhood, property_type, room_type FROM listings")
    return {"neighbourhoods": sorted(d["neighbourhood"].unique().tolist()),
            "property_types": sorted(d["property_type"].unique().tolist()),
            "room_types": sorted(d["room_type"].unique().tolist()),
            "months": [{"key": k, "name": db.MONTH_NAMES[k], "season": db.SEASON_OF[k]} for k in db.MONTH_KEYS],
            "version": db.current_version(), "limitation": ml.LIMITATION_NOTE, "december_message": ml.DEC_MESSAGE}


@app.get("/api/overview")
def overview(u=Depends(user)):
    return analytics.overview()


@app.get("/api/coverage")
def coverage(u=Depends(user)):
    return clean(ml.coverage())


def filters(neighbourhood: str = "", room_type: str = "", snapshot: str = "", price_min: str = "", price_max: str = ""):
    return {"neighbourhood": neighbourhood, "room_type": room_type, "snapshot": snapshot,
            "price_min": price_min, "price_max": price_max}


@app.get("/api/analytics/market")
def a_market(f=Depends(filters), u=Depends(user)):
    return analytics.market(f)


@app.get("/api/analytics/min-stay")
def a_min(f=Depends(filters), u=Depends(user)):
    return analytics.minstay(f)


@app.get("/api/analytics/seasonal")
def a_seasonal(f=Depends(filters), u=Depends(user)):
    return analytics.seasonal(f)


# ------------------------------------------------------------------ listings
class ListingIn(BaseModel):
    listing_id: Optional[int] = None
    name: Optional[str] = None
    snapshot: Optional[str] = None
    neighbourhood: str = Field(min_length=1)
    property_type: str = Field(min_length=1)
    room_type: str = Field(min_length=1)
    accommodates: int = Field(ge=1, le=50)
    bedrooms: Optional[float] = Field(default=None, ge=0, le=50)
    bathrooms: Optional[float] = Field(default=None, ge=0, le=50)
    amenities_count: Optional[int] = Field(default=None, ge=0)
    host_is_superhost: Optional[str] = None
    number_of_reviews: Optional[int] = Field(default=None, ge=0)
    availability_365: Optional[int] = Field(default=None, ge=0, le=365)
    minimum_nights: Optional[float] = Field(default=None, ge=1)
    price: Optional[float] = Field(default=None, gt=0)


COLS = ["listing_id", "name", "snapshot", "season", "neighbourhood", "property_type", "room_type", "accommodates",
        "bedrooms", "bathrooms", "amenities_count", "host_is_superhost", "number_of_reviews", "availability_365",
        "minimum_nights", "price"]
SORTABLE = {"id", "listing_id", "neighbourhood", "room_type", "price", "minimum_nights", "availability_365",
            "source", "snapshot", "accommodates", "created_at"}


def where(neighbourhood="", room_type="", source="", snapshot="", search="", price_min="", price_max=""):
    w, a = [], []
    for col, val in (("neighbourhood", neighbourhood), ("room_type", room_type), ("source", source), ("snapshot", snapshot)):
        if val:
            w.append(f"{col}=?")
            a.append(val)
    if search:
        w.append("(CAST(listing_id AS TEXT) LIKE ? OR IFNULL(name,'') LIKE ? OR property_type LIKE ? OR neighbourhood LIKE ?)")
        a += [f"%{search}%"] * 4
    if price_min:
        w.append("price>=?")
        a.append(float(price_min))
    if price_max:
        w.append("price<=?")
        a.append(float(price_max))
    return (" WHERE " + " AND ".join(w) if w else ""), a


@app.get("/api/listings")
def list_listings(neighbourhood: str = "", room_type: str = "", source: str = "", snapshot: str = "", search: str = "",
                  price_min: str = "", price_max: str = "", sort: str = "id", order: str = "desc",
                  page: int = 1, page_size: int = Query(25, le=200), u=Depends(user)):
    sort = sort if sort in SORTABLE else "id"
    order = "ASC" if order.lower() == "asc" else "DESC"
    w, a = where(neighbourhood, room_type, source, snapshot, search, price_min, price_max)
    total = (db.q(f"SELECT COUNT(*) n FROM listings{w}", a, one=True) or {}).get("n", 0)
    rows = db.q(f"SELECT id,{','.join(COLS)},source,dataset_version_id,created_at FROM listings{w} "
                f"ORDER BY {sort} {order} LIMIT ? OFFSET ?", a + [page_size, (page - 1) * page_size])
    for r in rows:
        r["listing_id"] = str(r["listing_id"])  # 19-digit IDs would lose digits in JavaScript numbers
        r["display_name"] = r["name"] or f"{r['property_type']} in {r['neighbourhood']} #{r['listing_id']}"
    return {"total": total, "page": page, "page_size": page_size, "rows": rows, "version": db.current_version()}


@app.get("/api/listings/export")
def export_listings(neighbourhood: str = "", room_type: str = "", source: str = "", snapshot: str = "", search: str = "",
                    price_min: str = "", price_max: str = "", u=Depends(user)):
    w, a = where(neighbourhood, room_type, source, snapshot, search, price_min, price_max)
    d = db.df(f"SELECT {','.join(COLS)},source,dataset_version_id FROM listings{w}", a)
    return Response(d.to_csv(index=False), media_type="text/csv",
                    headers={"Content-Disposition": "attachment; filename=master_dataset.csv"})


@app.get("/api/listings/{rid}")
def get_listing(rid: int, u=Depends(user)):
    r = db.q("SELECT * FROM listings WHERE id=?", (rid,), one=True)
    if not r:
        raise HTTPException(404, "Listing not found.")
    r["listing_id"] = str(r["listing_id"])
    return r


def _values(b: ListingIn):
    snap = db.normalise_month(b.snapshot) if b.snapshot else None
    if b.snapshot and not snap:
        raise HTTPException(422, "Observation month is not recognised.")
    if b.price and not snap:
        raise HTTPException(422, "Choose the observation month the price belongs to, or leave the price empty.")
    return snap


@app.post("/api/listings")
def add_listing(b: ListingIn, u=Depends(user)):
    snap = _values(b)
    lid = b.listing_id or db.next_listing_id()
    if db.q("SELECT id FROM listings WHERE listing_id=? AND IFNULL(snapshot,'')=?", (lid, snap or ""), one=True):
        raise HTTPException(409, "A record with this listing ID and month already exists.")
    v = db.current_version()
    rid = db.run("INSERT INTO listings(listing_id,name,snapshot,season,neighbourhood,property_type,room_type,accommodates,"
                 "bedrooms,bathrooms,amenities_count,host_is_superhost,number_of_reviews,availability_365,minimum_nights,"
                 "price,source,dataset_version_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                 (lid, b.name, snap, db.SEASON_OF.get(snap), b.neighbourhood, b.property_type, b.room_type, b.accommodates,
                  b.bedrooms, b.bathrooms, b.amenities_count, b.host_is_superhost, b.number_of_reviews, b.availability_365,
                  b.minimum_nights, b.price, "manual", v["id"], db.now(), db.now()))
    db.bump_revision()
    return {"id": rid, "listing_id": lid}


@app.put("/api/listings/{rid}")
def edit_listing(rid: int, b: ListingIn, u=Depends(user)):
    if not db.q("SELECT id FROM listings WHERE id=?", (rid,), one=True):
        raise HTTPException(404, "Listing not found.")
    snap = _values(b)
    db.run("UPDATE listings SET name=?,snapshot=?,season=?,neighbourhood=?,property_type=?,room_type=?,accommodates=?,"
           "bedrooms=?,bathrooms=?,amenities_count=?,host_is_superhost=?,number_of_reviews=?,availability_365=?,"
           "minimum_nights=?,price=?,updated_at=? WHERE id=?",
           (b.name, snap, db.SEASON_OF.get(snap), b.neighbourhood, b.property_type, b.room_type, b.accommodates,
            b.bedrooms, b.bathrooms, b.amenities_count, b.host_is_superhost, b.number_of_reviews, b.availability_365,
            b.minimum_nights, b.price, db.now(), rid))
    db.bump_revision()
    return {"ok": True}


@app.delete("/api/listings/{rid}")
def delete_listing(rid: int, u=Depends(user)):
    db.run("DELETE FROM listings WHERE id=?", (rid,))
    db.bump_revision()
    return {"ok": True}


# ------------------------------------------------------------------ bookings (administrator-entered reservations)
# These are real reservations typed in by the team. They live in their own table and are never
# added to the listings dataset or used by any model.
def booking_error(e: bookings.BookingError):
    return HTTPException(e.status, detail={"message": e.message, "fields": e.fields, **e.extra})


def booking_call(fn, *a, **k):
    try:
        return fn(*a, **k)
    except bookings.BookingError as e:
        raise booking_error(e)


# The fixed paths below are declared before /api/bookings/{bid} so they are not read as an id.
@app.get("/api/bookings/summary")
def booking_summary(u=Depends(user)):
    return bookings.summary()


@app.get("/api/bookings/next-reference")
def booking_next_reference(u=Depends(user)):
    return {"reference": bookings.next_reference()}


@app.get("/api/bookings/listings")
def booking_listings(search: str = "", listing_id: str = "", limit: int = Query(20, ge=1, le=50), u=Depends(user)):
    return {"rows": bookings.search_listings(search, listing_id, limit)}


@app.get("/api/bookings/conflicts")
def booking_conflicts(listing_id: str = "", check_in: str = "", check_out: str = "", exclude_id: Optional[int] = None,
                      u=Depends(user)):
    return {"conflicts": bookings.conflicts_for(listing_id, check_in, check_out, exclude_id)}


@app.get("/api/bookings")
def list_bookings(search: str = "", status: str = "", payment_status: str = "", source: str = "",
                  date_from: str = "", date_to: str = "", sort: str = "id", order: str = "desc",
                  page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=100), u=Depends(user)):
    return booking_call(bookings.list_bookings, search, status, payment_status, source, date_from, date_to,
                        sort, order, page, page_size)


@app.get("/api/bookings/{bid}")
def get_booking(bid: int, u=Depends(user)):
    r = bookings.get_booking(bid)
    if not r:
        raise HTTPException(404, detail={"message": "Booking not found. It may have been deleted already.", "fields": {}})
    return r


@app.post("/api/bookings")
def add_booking(payload: dict = Body(...), u=Depends(user)):
    return booking_call(bookings.create, payload, bool(payload.get("allow_overlap")))


@app.put("/api/bookings/{bid}")
def edit_booking(bid: int, payload: dict = Body(...), u=Depends(user)):
    return booking_call(bookings.update, bid, payload, bool(payload.get("allow_overlap")))


@app.delete("/api/bookings/{bid}")
def del_booking(bid: int, u=Depends(user)):
    booking_call(bookings.delete, bid)
    return {"ok": True}


# ------------------------------------------------------------------ import
class ImportIn(BaseModel):
    filename: str = "upload.csv"
    content: str
    mapping: dict = {}
    default_month: Optional[str] = None
    confirm: bool = False


@app.get("/api/import/template")
def template(u=Depends(user)):
    return Response(importer.TEMPLATE_ROW, media_type="text/csv",
                    headers={"Content-Disposition": "attachment; filename=staysmart_import_template.csv"})


@app.post("/api/import/preview")
def import_preview(b: ImportIn, u=Depends(user)):
    try:
        return importer.preview(b.content)
    except Exception as e:
        raise HTTPException(422, f"Could not read this CSV file: {e}")


@app.post("/api/import/validate")
def import_validate(b: ImportIn, u=Depends(user)):
    _, rep = importer.process(b.content, b.mapping, db.normalise_month(b.default_month))
    rep["rejected_rows"] = rep["rejected_rows"][:50]
    return clean(rep)


@app.post("/api/import/confirm")
def import_confirm(b: ImportIn, u=Depends(user)):
    acc, rep = importer.process(b.content, b.mapping, db.normalise_month(b.default_month))
    if rep["accepted"] == 0:
        raise HTTPException(422, "No valid rows to import. Fix the problems in the validation report first.")
    imp, vid = importer.save(acc, rep, b.filename, u["id"])
    rep["rejected_rows"] = rep["rejected_rows"][:50]
    return clean({**rep, "import_id": imp, "version_id": vid})


@app.get("/api/import/history")
def import_history(u=Depends(user)):
    rows = db.q("SELECT i.id,i.filename,i.uploaded,i.accepted,i.rejected,i.duplicates,i.created_at,v.label version "
                "FROM imports i LEFT JOIN dataset_versions v ON v.id=i.version_id ORDER BY i.id DESC")
    return rows


@app.get("/api/import/{iid}/report")
def import_report(iid: int, u=Depends(user)):
    r = db.q("SELECT * FROM imports WHERE id=?", (iid,), one=True)
    if not r:
        raise HTTPException(404, "Import not found.")
    lines = [f"Validation report for {r['filename']}", f"Imported at,{r['created_at']}", f"Uploaded rows,{r['uploaded']}",
             f"Accepted rows,{r['accepted']}", f"Rejected rows,{r['rejected']}", f"Duplicate rows,{r['duplicates']}", "",
             "Missing values (column,count)"]
    lines += [f"{k},{v}" for k, v in json.loads(r["missing_json"] or "{}").items()]
    lines += ["", "Warnings"] + ['"' + w.replace('"', "'") + '"' for w in json.loads(r["warnings_json"] or "[]")]
    lines += ["", "Rejected or duplicate rows (CSV row number,reason)"]
    lines += [f'{x["row"]},"{x["reason"]}"' for x in json.loads(r["report_json"] or "[]")]
    return Response("\n".join(lines), media_type="text/csv",
                    headers={"Content-Disposition": f"attachment; filename=validation_report_{iid}.csv"})


@app.get("/api/datasets/versions")
def versions(u=Depends(user)):
    return db.q("SELECT v.*, (SELECT COUNT(*) FROM listings l WHERE l.dataset_version_id<=v.id) cumulative_records, "
                "(SELECT COUNT(*) FROM listings l WHERE l.dataset_version_id=v.id) added_records "
                "FROM dataset_versions v ORDER BY v.id DESC")


# ------------------------------------------------------------------ training + models
JOB = {"running": False, "messages": [], "error": None, "run_ids": []}


@app.get("/api/training/validate")
def training_validate(task: str, version_id: Optional[int] = None, u=Depends(admin)):
    if task not in ml.TASKS:
        raise HTTPException(404, "Unknown task.")
    return clean(ml.validate(task, version_id))


class TrainIn(BaseModel):
    task: str
    version_id: Optional[int] = None
    algorithms: Optional[list] = None
    test_size: float = Field(default=0.2, ge=0.1, le=0.4)
    seed: int = 42


@app.post("/api/training/start")
def training_start(b: TrainIn, u=Depends(admin)):
    if JOB["running"]:
        raise HTTPException(409, "A training job is already running.")
    if b.task not in ml.TASKS:
        raise HTTPException(404, "Unknown task.")
    v = ml.validate(b.task, b.version_id)
    if not v["can_train"]:
        raise HTTPException(422, "This dataset cannot support the model: " +
                            "; ".join(c["detail"] for c in v["checks"] if c["status"] == "fail"))
    JOB.update(running=True, messages=[f"Starting {ml.TASKS[b.task]['title']}"], error=None, run_ids=[])

    def work():
        try:
            cfg = {"test_size": b.test_size, "seed": b.seed}
            if b.algorithms:
                cfg["algorithms"] = b.algorithms
            rid = ml.train(b.task, b.version_id, cfg, u["id"], lambda m: JOB["messages"].append(m))
            JOB["run_ids"].append(rid)
        except Exception as e:
            JOB["error"] = str(e)
        finally:
            JOB["running"] = False
    threading.Thread(target=work, daemon=True).start()
    return {"started": True}


@app.get("/api/training/status")
def training_status(u=Depends(user)):
    return JOB


def _run(r):
    for k in ("config", "metrics", "baseline", "comparison", "importance", "confusion", "checks", "coverage"):
        r[k] = json.loads(r.pop(k + "_json") or "null")
    r.pop("artifact_path", None)
    r["title"] = ml.TASKS[r["task"]]["title"]
    return r


@app.get("/api/models")
def models(task: str = "", u=Depends(user)):
    rows = db.q("SELECT r.*, v.label dataset_version FROM model_runs r LEFT JOIN dataset_versions v "
                "ON v.id=r.dataset_version_id" + (" WHERE r.task=?" if task else "") + " ORDER BY r.id DESC",
                (task,) if task else ())
    return {"runs": [_run(r) for r in rows], "tasks": {k: v["title"] for k, v in ml.TASKS.items()},
            "limitation": ml.LIMITATION_NOTE}


@app.post("/api/models/{rid}/activate")
def activate(rid: int, u=Depends(admin)):
    try:
        ml.activate(rid)
    except ValueError as e:
        raise HTTPException(404, str(e))
    return {"ok": True}


# ------------------------------------------------------------------ predictions
class PredictIn(BaseModel):
    task: str
    inputs: dict


@app.post("/api/predict")
def predict(b: PredictIn, u=Depends(user)):
    if b.task not in ml.TASKS:
        raise HTTPException(404, "Unknown task.")
    status, res, run = ml.predict(b.task, b.inputs)
    pid = db.run("INSERT INTO predictions(user_id,task,input_json,result_json,model_run_id,status,created_at) "
                 "VALUES(?,?,?,?,?,?,?)", (u["id"], b.task, db.js(b.inputs), db.js(res), run["id"] if run else None,
                                          status, db.now()))
    return clean({"status": status, "result": res, "prediction_id": pid,
                  "model": run and {"id": run["id"], "version": run["version"], "algorithm": run["algorithm"],
                                    "trained_at": run["trained_at"]}})


@app.get("/api/predictions")
def predictions(task: str = "", u=Depends(user)):
    rows = db.q("SELECT p.*, r.version model_version, r.algorithm FROM predictions p LEFT JOIN model_runs r "
                "ON r.id=p.model_run_id" + (" WHERE p.task=?" if task else "") + " ORDER BY p.id DESC LIMIT 200",
                (task,) if task else ())
    for r in rows:
        r["inputs"], r["result"] = json.loads(r.pop("input_json") or "{}"), json.loads(r.pop("result_json") or "{}")
    return rows


# ------------------------------------------------------------------ settings + system
@app.get("/api/settings")
def get_settings(u=Depends(user)):
    return {"min_price_obs": int(db.get_setting("min_price_obs", 200))}


class SettingsIn(BaseModel):
    min_price_obs: int = Field(ge=50, le=5000)


@app.put("/api/settings")
def put_settings(b: SettingsIn, u=Depends(admin)):
    db.set_setting("min_price_obs", b.min_price_obs)
    return {"ok": True}


@app.get("/api/system")
def system(u=Depends(user)):
    import sklearn, fastapi
    c = lambda t: (db.q(f"SELECT COUNT(*) n FROM {t}", one=True) or [{"n": 0}])[0]["n"]
    return {"python": sys.version.split()[0], "pandas": pd.__version__, "scikit_learn": sklearn.__version__,
            "fastapi": fastapi.__version__, "database": "SQLite", "db_file": os.path.basename(db.DB_PATH),
            "db_size_mb": round(os.path.getsize(db.DB_PATH) / 1e6, 2),
            "counts": {t: c(t) for t in ("listings", "users", "imports", "model_runs", "predictions", "bookings")}}