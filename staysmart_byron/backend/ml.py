"""Machine learning for StaySmart Byron (pandas + scikit-learn + joblib only).

Three tasks:
  classification  short-stay-friendly (minimum_nights <= 2) vs restrictive
  price           nightly price regression (AUD)
  demand          availability-derived demand estimate (NOT real occupancy)

December note: the dataset has no December price values, so the price model
is trained only on months that have enough real price observations and the
API refuses price predictions for any other month. No prices are invented.
"""
import os
import numpy as np
import pandas as pd
import joblib
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyClassifier, DummyRegressor
from sklearn.ensemble import GradientBoostingRegressor, RandomForestClassifier, RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LinearRegression, LogisticRegression
from sklearn.metrics import (accuracy_score, confusion_matrix, f1_score, mean_absolute_error,
                             mean_squared_error, precision_score, r2_score, recall_score)
from sklearn.model_selection import GroupShuffleSplit
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor

import db

MODEL_DIR = os.path.join(db.BASE, "models")
NUM = ["accommodates", "bedrooms", "bathrooms", "amenities_count", "number_of_reviews", "availability_365"]
CAT = ["neighbourhood", "property_type", "room_type", "host_is_superhost", "snapshot"]
BASE_F = ["neighbourhood", "property_type", "room_type", "accommodates", "bedrooms", "bathrooms",
          "amenities_count", "host_is_superhost", "number_of_reviews"]

TASKS = {
    "classification": {"title": "Minimum Stay Classification", "target": "short_stay",
                       # minimum_nights makes the label, so it can never be an input
                       "features": BASE_F + ["availability_365"], "kind": "classification"},
    "price": {"title": "Nightly Price Regression", "target": "price",
              "features": BASE_F + ["availability_365", "snapshot"], "kind": "regression"},
    "demand": {"title": "Seasonal Demand Regression", "target": "availability_365",
               "features": BASE_F + ["snapshot"], "kind": "regression"},
}
ALGOS = {
    "classification": ["Logistic Regression", "Decision Tree", "Random Forest"],
    "price": ["Linear Regression", "Decision Tree Regressor", "Random Forest Regressor"],
    "demand": ["Linear Regression", "Decision Tree Regressor", "Random Forest Regressor", "Gradient Boosting"],
}
DEC_MESSAGE = ("December peak-season pricing is not currently supported by the available training data. The model "
               "requires representative December price observations before making a reliable seasonal price estimate.")
LIMITATION_NOTE = ("December peak-season price prediction is currently outside the validated data coverage because "
                   "representative December nightly price observations are unavailable in the training dataset.")


def min_obs():
    return int(db.get_setting("min_price_obs", 200))


# ------------------------------------------------------------------ data
def load(version_id=None):
    """Listings that belong to a dataset version (version N includes everything added up to N)."""
    if version_id:
        d = db.df("SELECT * FROM listings WHERE dataset_version_id <= ?", (int(version_id),))
    else:
        d = db.df("SELECT * FROM listings")
    d["short_stay"] = (d["minimum_nights"] <= 2).astype(float).where(d["minimum_nights"].notna())
    return d


def coverage(d=None):
    """Inspect the real dataset: which months exist, which have prices, which are usable."""
    d = load() if d is None else d
    thr = min_obs()
    months = []
    for m in db.MONTH_KEYS:
        s = d[d["snapshot"] == m]
        valid = int(((s["price"] > 0)).sum())
        months.append({"month": m, "name": db.MONTH_NAMES[m], "season": db.SEASON_OF[m],
                       "represented": bool(len(s)), "records": int(len(s)),
                       "price_records": int(s["price"].notna().sum()), "valid_price_records": valid,
                       "availability_records": int(s["availability_365"].notna().sum()),
                       "price_missing_pct": round(float(s["price"].isna().mean() * 100), 1) if len(s) else None,
                       "price_supported": valid >= thr})
    rep = [m for m in months if m["represented"]]
    per_listing = d.groupby("listing_id")["snapshot"].nunique()
    return {
        "months": months,
        "represented_months": [m["name"] for m in rep],
        "missing_months": [m["name"] for m in months if not m["represented"]],
        "price_supported_months": [m["month"] for m in months if m["price_supported"]],
        "months_without_prices": [m["name"] for m in rep if m["valid_price_records"] == 0],
        "total_records": int(len(d)), "price_records": int(d["price"].notna().sum()),
        "valid_training_records": int(sum(m["valid_price_records"] for m in months if m["price_supported"])),
        "min_price_obs": thr,
        "inspection": {"unique_listings": int(d["listing_id"].nunique()),
                       "listings_in_multiple_snapshots": int((per_listing > 1).sum()),
                       "snapshot_is_observation_month": True,
                       "note": ("Each row carries a snapshot month. Prices are treated as observed in that snapshot "
                                "month only. A monthly snapshot is not a full booking-price history.")},
        "limitation": LIMITATION_NOTE,
    }


def check_month_for_price(month, cov=None):
    """Return (ok, message). Used by the price predictor before any estimate is made."""
    cov = cov or coverage()
    if month == "dec" or month not in cov["price_supported_months"]:
        if month == "dec":
            return False, DEC_MESSAGE
        return False, (f"{db.MONTH_NAMES.get(month, month)} has too few valid price observations in the training data "
                       f"(at least {cov['min_price_obs']} are needed). Supported months: "
                       f"{', '.join(db.MONTH_NAMES[m] for m in cov['price_supported_months']) or 'none'}.")
    return True, ""


# ------------------------------------------------------------------ pre-training validation
def prepare(task, d, cov=None):
    """Return the exact rows used for training (after safeguards) for a task."""
    cov = cov or coverage(d)
    if task == "classification":
        return d.dropna(subset=["short_stay"]).reset_index(drop=True)
    if task == "price":
        r = d[d["snapshot"].isin(cov["price_supported_months"])].dropna(subset=["price"])
        r = r[r["price"] > 0]
        return r[r["price"] <= r["price"].quantile(0.99)].reset_index(drop=True)
    return d.dropna(subset=["availability_365", "snapshot"]).reset_index(drop=True)


def validate(task, version_id=None):
    """Safeguard checks shown on the Model Training page. Training is blocked if any check fails."""
    t = TASKS[task]
    d = load(version_id)
    cov = coverage(d)
    checks = []

    def add(name, status, detail):
        checks.append({"name": name, "status": status, "detail": detail})

    missing_cols = [c for c in t["features"] + ["listing_id"] if c not in d.columns]
    add("Required columns", "fail" if missing_cols else "ok",
        f"Missing: {', '.join(missing_cols)}" if missing_cols else f"All {len(t['features'])} input columns are present.")
    rows = prepare(task, d, cov)
    n = len(rows)
    add("Target availability", "fail" if n < 300 else "ok",
        f"{n:,} records have a valid {t['target']} target." + (" At least 300 are needed." if n < 300 else ""))
    if task == "price":
        add("Valid price targets", "ok" if n else "fail",
            "Records without a valid price are excluded. Months used: "
            f"{', '.join(db.MONTH_NAMES[m] for m in cov['price_supported_months']) or 'none'}.")
        if cov["months_without_prices"]:
            add("Months without prices", "warn",
                f"{', '.join(cov['months_without_prices'])}: no price values at all. These months are left out and "
                "price predictions for them are blocked. " + LIMITATION_NOTE)
    if task == "classification":
        leak = "minimum_nights" in t["features"] or "short_stay" in t["features"]
        add("Target leakage", "fail" if leak else "ok",
            "minimum_nights is not used as an input because it creates the label." if not leak else "Leakage found.")
    if task == "demand":
        add("Demand proxy", "ok", "Target is availability_365. Demand estimate = (365 - availability) / 365. "
                                  "This is an availability-derived estimate, not real bookings.")
    feats = [f for f in t["features"] if f in rows.columns]
    miss = rows[feats].isna().mean() * 100 if n else pd.Series(dtype=float)
    worst = miss.sort_values(ascending=False).head(3)
    add("Missing values", "warn" if (miss > 5).any() else "ok",
        "; ".join(f"{k}: {v:.1f}% missing" for k, v in worst.items() if v > 0) or "No missing values in inputs.")
    add("Missing values handling", "ok", "Numbers are filled with the median and categories with the most common value.")
    dup = int(rows.duplicated(subset=["listing_id", "snapshot"]).sum()) if n else 0
    add("Duplicate records", "warn" if dup else "ok", f"{dup} duplicate listing/month rows." if dup else "No duplicates.")
    bad = [c for c in feats if c in NUM and n and not pd.api.types.is_numeric_dtype(rows[c])]
    add("Data types", "fail" if bad else "ok", f"Non-numeric columns: {', '.join(bad)}" if bad else "Column types are correct.")
    if n and task == "classification":
        share = float(rows["short_stay"].mean())
        add("Class balance", "warn" if min(share, 1 - share) < 0.1 else "ok",
            f"{share * 100:.1f}% short-stay-friendly, {(1 - share) * 100:.1f}% restrictive.")
    ver = db.q("SELECT * FROM dataset_versions WHERE id=?", (version_id,), one=True) if version_id else db.current_version()
    add("Dataset version", "ok", f"{ver['label']} (revision {ver['revision']}), {n:,} training records.")
    return {"task": task, "title": t["title"], "target": t["target"], "features": t["features"], "records": n,
            "can_train": all(c["status"] != "fail" for c in checks), "checks": checks, "coverage": cov,
            "algorithms": ALGOS[task]}


# ------------------------------------------------------------------ training
def _pre(features):
    num = [c for c in features if c in NUM]
    cat = [c for c in features if c in CAT]
    return ColumnTransformer([
        ("num", Pipeline([("i", SimpleImputer(strategy="median")), ("s", StandardScaler())]), num),
        ("cat", Pipeline([("i", SimpleImputer(strategy="most_frequent")),
                          ("o", OneHotEncoder(handle_unknown="ignore"))]), cat)])


def _importance(pipe, top=10):
    m = pipe.named_steps["model"]
    imp = getattr(m, "feature_importances_", None)
    if imp is None:
        return {}
    names = pipe.named_steps["pre"].get_feature_names_out()
    s = pd.Series(imp, index=[n.split("__", 1)[1] for n in names])
    parent = s.groupby(lambda n: next((c for c in CAT if n.startswith(c + "_")), n)).sum()
    return parent.sort_values(ascending=False).head(top).round(4).to_dict()


def _models(task, names, seed):
    pool = {
        "Logistic Regression": lambda: LogisticRegression(max_iter=1000),
        "Decision Tree": lambda: DecisionTreeClassifier(random_state=seed, max_depth=12),
        "Random Forest": lambda: RandomForestClassifier(random_state=seed, n_jobs=-1, n_estimators=150),
        "Linear Regression": lambda: LinearRegression(),
        "Decision Tree Regressor": lambda: DecisionTreeRegressor(random_state=seed, max_depth=12),
        "Random Forest Regressor": lambda: RandomForestRegressor(random_state=seed, n_jobs=-1, n_estimators=150),
        "Gradient Boosting": lambda: GradientBoostingRegressor(random_state=seed),
    }
    return {n: pool[n]() for n in names if n in pool}


def train(task, version_id=None, cfg=None, user_id=None, progress=None):
    """Train every chosen algorithm, keep the best as a CANDIDATE (never auto-activated)."""
    log = progress or (lambda m: None)
    cfg = {"test_size": 0.2, "seed": 42, "algorithms": ALGOS[task], **(cfg or {})}
    v = validate(task, version_id)
    if not v["can_train"]:
        raise ValueError("Training blocked: " + "; ".join(c["detail"] for c in v["checks"] if c["status"] == "fail"))
    t = TASKS[task]
    d = prepare(task, load(version_id), v["coverage"])
    X, y = d[t["features"]], d[t["target"]]
    tr, te = next(GroupShuffleSplit(n_splits=1, test_size=float(cfg["test_size"]), random_state=int(cfg["seed"]))
                  .split(X, y, d["listing_id"]))
    Xtr, Xte, ytr, yte = X.iloc[tr], X.iloc[te], y.iloc[tr], y.iloc[te]
    clf = t["kind"] == "classification"
    base = DummyClassifier(strategy="most_frequent") if clf else DummyRegressor(strategy="mean")
    log("Fitting baseline")
    bp = Pipeline([("pre", _pre(t["features"])), ("model", base)]).fit(Xtr, ytr)

    def score(p):
        pr = p.predict(Xte)
        if clf:
            return {"accuracy": accuracy_score(yte, pr), "precision": precision_score(yte, pr, zero_division=0),
                    "recall": recall_score(yte, pr, zero_division=0), "f1": f1_score(yte, pr, zero_division=0)}
        mse = mean_squared_error(yte, pr)
        return {"mae": mean_absolute_error(yte, pr), "rmse": float(np.sqrt(mse)), "r2": r2_score(yte, pr)}

    baseline = {k: float(v) for k, v in score(bp).items()}
    rows, fitted = [], {}
    for name, m in _models(task, cfg["algorithms"], int(cfg["seed"])).items():
        log(f"Training {name}")
        p = Pipeline([("pre", _pre(t["features"])), ("model", m)]).fit(Xtr, ytr)
        rows.append({"model": name, **{k: float(v) for k, v in score(p).items()}})
        fitted[name] = p
    if not rows:
        raise ValueError("Select at least one algorithm.")
    key, asc = ("f1", False) if clf else ("rmse", True)
    best_row = sorted(rows, key=lambda r: r[key], reverse=not asc)[0]
    best = fitted[best_row["model"]]
    conf = confusion_matrix(yte, best.predict(Xte)).tolist() if clf else None
    prev = db.q("SELECT MAX(version) v FROM model_runs WHERE task=?", (task,), one=True)["v"] or 0
    ver = prev + 1
    ver_row = db.q("SELECT * FROM dataset_versions WHERE id=?", (version_id,), one=True) if version_id else db.current_version()
    path = os.path.join(MODEL_DIR, f"{task}_v{ver}.joblib")
    os.makedirs(MODEL_DIR, exist_ok=True)
    seen = {c: sorted(Xtr[c].dropna().astype(str).unique().tolist()) for c in CAT if c in t["features"]}
    joblib.dump({"pipeline": best, "features": t["features"], "seen": seen,
                 "max_accommodates": int(Xtr["accommodates"].max()),
                 "supported_months": v["coverage"]["price_supported_months"] if task == "price" else
                 sorted(d["snapshot"].dropna().unique().tolist())}, path)
    metrics = {k: v for k, v in best_row.items() if k != "model"}
    run_id = db.run(
        "INSERT INTO model_runs(task,version,algorithm,dataset_version_id,n_train,n_test,config_json,metrics_json,"
        "baseline_json,comparison_json,importance_json,confusion_json,checks_json,coverage_json,status,artifact_path,"
        "user_id,trained_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (task, ver, best_row["model"], ver_row["id"], len(tr), len(te), db.js(cfg), db.js(metrics), db.js(baseline),
         db.js(rows), db.js(_importance(best)), db.js(conf), db.js(v["checks"]),
         db.js({"supported_months": v["coverage"]["price_supported_months"], "records": len(d)}),
         "candidate", path, user_id, db.now()))
    log("Done")
    return run_id


def activate(run_id):
    r = db.q("SELECT * FROM model_runs WHERE id=?", (run_id,), one=True)
    if not r:
        raise ValueError("Model run not found.")
    db.run("UPDATE model_runs SET status='retired' WHERE task=? AND status='active'", (r["task"],))
    db.run("UPDATE model_runs SET status='active' WHERE id=?", (run_id,))


# ------------------------------------------------------------------ prediction
_cache = {}


def active_run(task):
    return db.q("SELECT * FROM model_runs WHERE task=? AND status='active' ORDER BY id DESC LIMIT 1", (task,), one=True)


def _bundle(run):
    if run["id"] not in _cache:
        _cache[run["id"]] = joblib.load(run["artifact_path"])
    return _cache[run["id"]]


def predict(task, inp):
    """Return (status, result, run). status is 'ok' or 'blocked'."""
    run = active_run(task)
    if not run:
        return "blocked", {"message": "No active model for this task. Train a model, then activate it in Model Performance."}, None
    t = TASKS[task]
    month = db.normalise_month(inp.get("snapshot")) or inp.get("snapshot")
    inp = {**inp, "snapshot": month}
    if task == "price":
        ok, msg = check_month_for_price(month)
        if not ok:
            return "blocked", {"message": msg, "limitation": LIMITATION_NOTE}, run
        if month not in _bundle(run)["supported_months"]:
            return "blocked", {"message": "The active price model was not trained on this month. Retrain and activate a new model."}, run
    b = _bundle(run)
    row = {f: inp.get(f) for f in t["features"]}
    if task == "demand" and month not in b["supported_months"]:
        return "blocked", {"message": "No availability observations exist for that month in the training data."}, run
    X = pd.DataFrame([row])
    for c in NUM:
        if c in X:
            X[c] = pd.to_numeric(X[c], errors="coerce")
    warns = []
    for c, vals in b["seen"].items():
        if row.get(c) is not None and str(row[c]) not in vals:
            warns.append(f"{c} '{row[c]}' was not in the training data, so the model has no direct evidence for it.")
    if (X["accommodates"].iloc[0] or 0) > b["max_accommodates"]:
        warns.append(f"Accommodates is above the largest value seen in training ({b['max_accommodates']}).")
    pipe = b["pipeline"]
    if t["kind"] == "classification":
        label = int(pipe.predict(X)[0])
        prob = float(pipe.predict_proba(X)[0][list(pipe.classes_).index(1)]) if hasattr(pipe, "predict_proba") and 1 in pipe.classes_ else None
        res = {"label": "Short-Stay-Friendly" if label == 1 else "Restrictive", "probability_short_stay": prob,
               "explanation": "Short-Stay-Friendly means minimum nights of 2 or fewer. Restrictive means 3 or more."}
    elif task == "price":
        val = max(float(pipe.predict(X)[0]), 0)
        res = {"price_aud": round(val, 2), "explanation": "Estimate based on similar listings in the same observation month. "
               "It is a model estimate, not a guaranteed Airbnb selling price."}
    else:
        av = float(np.clip(pipe.predict(X)[0], 0, 365))
        res = {"availability_365": round(av, 1), "demand_estimate_pct": round((365 - av) / 365 * 100, 1),
               "explanation": "Availability-derived demand estimate = (365 - predicted availability) / 365. "
                              "It is a proxy, not confirmed bookings or occupancy."}
    res["warnings"] = warns
    return "ok", res, run
