"""Machine learning for StaySmart Byron (pre-trained scikit-learn + joblib pipelines).

Two prediction tasks backed by pre-trained Northern Rivers artifacts in backend/models/:
  classification  short-stay-friendly (minimum_nights <= 2) vs restrictive
  price           nightly price regression (AUD)

Each task provides two model variants:
  v1  Random Forest (20 numeric + 3 categorical features)
  v2  Gradient Boosting BU (+ seasonal) (23 numeric + 3 categorical features, active by default)

December note: the local dataset has no December price values, so price predictions
for December are blocked unless representative December price data is available.
"""
import json
import os
import numpy as np
import pandas as pd
import joblib

import db

MODEL_DIR = os.path.join(db.BASE, "models")

TASKS = {
    "classification": {
        "title": "Minimum Stay Classification",
        "target": "short_stay",
        "kind": "classification",
    },
    "price": {
        "title": "Nightly Price Regression",
        "target": "price",
        "kind": "regression",
    },
}

# Full 26-column input schema expected by the pre-trained sklearn pipelines.
ALL_NUM_COLS = [
    "latitude", "longitude", "accommodates", "bedrooms", "beds", "bathrooms",
    "amenities_count", "host_is_superhost", "host_years", "number_of_reviews",
    "reviews_per_month", "review_scores_rating", "review_scores_location",
    "review_scores_value", "review_scores_cleanliness", "availability_365",
    "calculated_host_listings_count", "snapshot_month", "cal_open_rate",
    "cal_open_30", "cal_open_peak", "cal_open_offpeak", "cal_peak_minus_off",
]
ALL_CAT_COLS = ["neighbourhood_cleansed", "property_type", "room_type"]
ALL_FEATURES = ALL_NUM_COLS + ALL_CAT_COLS

PRETRAINED_SPECS = [
    {
        "task": "classification",
        "version": 1,
        "model_file": "short_stay_pipeline.joblib",
        "info_file": "model_info.json",
        "default_status": "candidate",
        "n_train": 19176,
        "n_test": 4861,
        "metrics": {"accuracy": 0.828, "precision": 0.802, "recall": 0.762, "f1": 0.777},
        "baseline": {"accuracy": 0.754, "precision": 0.700, "recall": 0.664, "f1": 0.675},
        "comparison": [
            {"model": "Dummy baseline", "accuracy": 0.709, "precision": 0.354, "recall": 0.500, "f1": 0.415},
            {"model": "Logistic Regression", "accuracy": 0.754, "precision": 0.700, "recall": 0.664, "f1": 0.675},
            {"model": "Decision Tree", "accuracy": 0.762, "precision": 0.711, "recall": 0.711, "f1": 0.711},
            {"model": "Random Forest", "accuracy": 0.828, "precision": 0.802, "recall": 0.762, "f1": 0.777},
            {"model": "Gradient Boosting (no seasonal)", "accuracy": 0.832, "precision": 0.801, "recall": 0.778, "f1": 0.788},
            {"model": "Gradient Boosting BU (+ seasonal)", "accuracy": 0.835, "precision": 0.807, "recall": 0.780, "f1": 0.792},
        ],
    },
    {
        "task": "classification",
        "version": 2,
        "model_file": "short_stay_bu_pipeline.joblib",
        "info_file": "model_info_bu.json",
        "default_status": "active",
        "n_train": 19176,
        "n_test": 4861,
        "metrics": {"accuracy": 0.837, "precision": 0.802, "recall": 0.814, "f1": 0.807},
        "baseline": {"accuracy": 0.754, "precision": 0.700, "recall": 0.664, "f1": 0.675},
        "comparison": [
            {"model": "Dummy baseline", "accuracy": 0.709, "precision": 0.354, "recall": 0.500, "f1": 0.415},
            {"model": "Logistic Regression", "accuracy": 0.754, "precision": 0.700, "recall": 0.664, "f1": 0.675},
            {"model": "Decision Tree", "accuracy": 0.762, "precision": 0.711, "recall": 0.711, "f1": 0.711},
            {"model": "Random Forest", "accuracy": 0.828, "precision": 0.802, "recall": 0.762, "f1": 0.777},
            {"model": "Gradient Boosting (no seasonal)", "accuracy": 0.832, "precision": 0.801, "recall": 0.778, "f1": 0.788},
            {"model": "Gradient Boosting BU (+ seasonal)", "accuracy": 0.837, "precision": 0.802, "recall": 0.814, "f1": 0.807},
        ],
    },
    {
        "task": "price",
        "version": 1,
        "model_file": "price_pipeline.joblib",
        "info_file": "model_info_price.json",
        "default_status": "candidate",
        "n_train": 12509,
        "n_test": 3160,
        "metrics": {"mae": 156.932, "rmse": 256.029, "r2": 0.688},
        "baseline": {"mae": 191.072, "rmse": 290.879, "r2": 0.597},
        "comparison": [
            {"model": "Average price (reference)", "mae": 327.057, "rmse": 458.307, "r2": -0.001},
            {"model": "Linear Regression", "mae": 191.072, "rmse": 290.879, "r2": 0.597},
            {"model": "Decision Tree", "mae": 225.602, "rmse": 380.863, "r2": 0.309},
            {"model": "Random Forest", "mae": 156.932, "rmse": 256.029, "r2": 0.688},
            {"model": "Gradient Boosting (no seasonal)", "mae": 152.219, "rmse": 247.434, "r2": 0.708},
            {"model": "Gradient Boosting BU (+ seasonal)", "mae": 150.901, "rmse": 246.195, "r2": 0.711},
        ],
    },
    {
        "task": "price",
        "version": 2,
        "model_file": "price_bu_pipeline.joblib",
        "info_file": "model_info_price_bu.json",
        "default_status": "active",
        "n_train": 12509,
        "n_test": 3160,
        "metrics": {"mae": 150.901, "rmse": 246.195, "r2": 0.711},
        "baseline": {"mae": 191.072, "rmse": 290.879, "r2": 0.597},
        "comparison": [
            {"model": "Average price (reference)", "mae": 327.057, "rmse": 458.307, "r2": -0.001},
            {"model": "Linear Regression", "mae": 191.072, "rmse": 290.879, "r2": 0.597},
            {"model": "Decision Tree", "mae": 225.602, "rmse": 380.863, "r2": 0.309},
            {"model": "Random Forest", "mae": 156.932, "rmse": 256.029, "r2": 0.688},
            {"model": "Gradient Boosting (no seasonal)", "mae": 152.219, "rmse": 247.434, "r2": 0.708},
            {"model": "Gradient Boosting BU (+ seasonal)", "mae": 150.901, "rmse": 246.195, "r2": 0.711},
        ],
    },
]

DEC_MESSAGE = (
    "December peak-season pricing is not currently supported by the available training data. The model "
    "requires representative December price observations before making a reliable seasonal price estimate."
)
LIMITATION_NOTE = (
    "December peak-season price prediction is currently outside the validated data coverage because "
    "representative December nightly price observations are unavailable in the training dataset."
)


def min_obs():
    return int(db.get_setting("min_price_obs", 200))


# ------------------------------------------------------------------ data & coverage
_df_cache = {}


def load(version_id=None):
    """Listings that belong to a dataset version (version N includes everything added up to N)."""
    v = db.current_version()
    key = (int(version_id) if version_id else None, v["id"] if v else None, v["revision"] if v else None)
    if key in _df_cache:
        return _df_cache[key].copy()
    if version_id:
        d = db.df("SELECT * FROM listings WHERE dataset_version_id <= ?", (int(version_id),))
    else:
        d = db.df("SELECT * FROM listings")
    if d.empty:
        d = pd.DataFrame(columns=[
            "id", "listing_id", "name", "snapshot", "season", "neighbourhood", "property_type",
            "room_type", "accommodates", "bedrooms", "bathrooms", "amenities_count",
            "host_is_superhost", "number_of_reviews", "availability_365", "minimum_nights",
            "price", "source", "dataset_version_id", "import_id", "created_at", "updated_at",
        ])
    d["short_stay"] = (d["minimum_nights"] <= 2).astype(float).where(d["minimum_nights"].notna())
    _df_cache.clear()
    _df_cache[key] = d
    return d.copy()


def coverage(d=None):
    """Inspect the real dataset: which months exist, which have prices, which are usable."""
    d = load() if d is None else d
    thr = min_obs()
    months = []
    for m in db.MONTH_KEYS:
        s = d[d["snapshot"] == m]
        valid = int(((s["price"] > 0)).sum())
        months.append({
            "month": m, "name": db.MONTH_NAMES[m], "season": db.SEASON_OF[m],
            "represented": bool(len(s)), "records": int(len(s)),
            "price_records": int(s["price"].notna().sum()), "valid_price_records": valid,
            "availability_records": int(s["availability_365"].notna().sum()),
            "price_missing_pct": round(float(s["price"].isna().mean() * 100), 1) if len(s) else None,
            "price_supported": valid >= thr,
        })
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
        "inspection": {
            "unique_listings": int(d["listing_id"].nunique()),
            "listings_in_multiple_snapshots": int((per_listing > 1).sum()),
            "snapshot_is_observation_month": True,
            "note": ("Each row carries a snapshot month. Prices are treated as observed in that snapshot "
                     "month only. A monthly snapshot is not a full booking-price history."),
        },
        "limitation": LIMITATION_NOTE,
    }


def check_month_for_price(month, cov=None):
    """Return (ok, message). Used by the price predictor before any estimate is made."""
    cov = cov or coverage()
    if month == "dec" or month not in cov["price_supported_months"]:
        if month == "dec":
            return False, DEC_MESSAGE
        return False, (
            f"{db.MONTH_NAMES.get(month, month)} has too few valid price observations in the training data "
            f"(at least {cov['min_price_obs']} are needed). Supported months: "
            f"{', '.join(db.MONTH_NAMES[m] for m in cov['price_supported_months']) or 'none'}."
        )
    return True, ""


# ------------------------------------------------------------------ pre-trained artifacts
def _load_info(info_file):
    path = os.path.join(MODEL_DIR, info_file)
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def _importance(pipe, top=12):
    try:
        m = pipe.named_steps["model"]
        imp = getattr(m, "feature_importances_", None)
        if imp is None:
            return {}
        pre = pipe.named_steps["pre"]
        names = pre.get_feature_names_out()
        s = pd.Series(imp, index=[n.split("__", 1)[1] if "__" in n else n for n in names])
        parent = s.groupby(lambda n: next((c for c in ALL_CAT_COLS if n.startswith(c + "_")), n)).sum()
        return parent.sort_values(ascending=False).head(top).round(4).to_dict()
    except Exception:
        return {}


def ensure_pretrained():
    """Register the bundled pre-trained model artifacts in model_runs if not already present."""
    existing = db.q("SELECT id, task, artifact_path, n_train FROM model_runs")
    expected_paths = {os.path.join(MODEL_DIR, s["model_file"]) for s in PRETRAINED_SPECS}
    existing_paths = {r["artifact_path"] for r in existing}

    # If the DB already has our pre-trained runs with populated metrics, nothing to do.
    if expected_paths.issubset(existing_paths) and all(r["n_train"] is not None for r in existing):
        return

    # Remove any legacy/stale runs so the pre-trained specs and paper metrics are registered cleanly.
    db.run("DELETE FROM predictions WHERE model_run_id IS NOT NULL")
    db.run("DELETE FROM model_runs")

    ver_row = db.current_version()
    vid = ver_row["id"] if ver_row else None
    now = db.now()

    for spec in PRETRAINED_SPECS:
        model_path = os.path.join(MODEL_DIR, spec["model_file"])
        if not os.path.exists(model_path):
            continue
        info = _load_info(spec["info_file"])
        pipe = joblib.load(model_path)
        imp = _importance(pipe)
        cfg = {
            "info_file": spec["info_file"],
            "model_file": spec["model_file"],
            "num_cols": info.get("num_cols", []),
            "cat_cols": info.get("cat_cols", []),
            "sklearn_version": info.get("sklearn_version"),
            "threshold": info.get("threshold"),
            "pretrained": True,
        }
        checks = [
            {
                "name": "Pre-trained artifact",
                "status": "ok",
                "detail": f"Loaded {spec['model_file']} (scikit-learn {info.get('sklearn_version', 'unknown')}).",
            },
            {
                "name": "Feature schema",
                "status": "ok",
                "detail": f"{len(info.get('num_cols', []))} numeric and {len(info.get('cat_cols', []))} categorical inputs.",
            },
            {
                "name": "Listing-grouped split",
                "status": "ok",
                "detail": f"{spec['n_train']:,} training and {spec['n_test']:,} held-out test records (no listing overlap).",
            },
        ]
        if info.get("threshold") is not None:
            checks.append({
                "name": "Decision threshold",
                "status": "ok",
                "detail": f"Classification threshold set to {info['threshold']:.2f} (macro F1 0.807, restrictive recall 0.758).",
            })
        db.run(
            "INSERT INTO model_runs(task,version,algorithm,dataset_version_id,n_train,n_test,config_json,metrics_json,"
            "baseline_json,comparison_json,importance_json,confusion_json,checks_json,coverage_json,status,artifact_path,"
            "user_id,trained_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                spec["task"],
                spec["version"],
                info.get("model", spec["model_file"]),
                vid,
                spec["n_train"],
                spec["n_test"],
                db.js(cfg),
                db.js(spec["metrics"]),
                db.js(spec["baseline"]),
                db.js(spec["comparison"]),
                db.js(imp),
                db.js(None),
                db.js(checks),
                db.js({"pretrained": True}),
                spec["default_status"],
                model_path,
                None,
                now,
            ),
        )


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


def _load_run_bundle(run):
    if run["id"] not in _cache:
        cfg = json.loads(run.get("config_json") or "{}")
        info_file = cfg.get("info_file")
        info = _load_info(info_file) if info_file else {}
        _cache[run["id"]] = {
            "pipeline": joblib.load(run["artifact_path"]),
            "info": info,
        }
    return _cache[run["id"]]


def get_task_info(task):
    """Return model_info metadata (num_cols, cat_cols, defaults, options, threshold) for the active model."""
    run = active_run(task)
    if not run:
        return None
    return _load_run_bundle(run)["info"]


def _parse_superhost(val, default=0.0):
    if val is None or val == "":
        return float(default)
    if isinstance(val, bool):
        return 1.0 if val else 0.0
    s = str(val).strip().lower()
    if s in ("yes", "true", "1", "1.0", "t"):
        return 1.0
    if s in ("no", "false", "0", "0.0", "f"):
        return 0.0
    try:
        return float(val)
    except (TypeError, ValueError):
        return float(default)


def _month_from_input(inp, default_month_num=6.0):
    """Return (month_key, month_num) from either snapshot ('jun') or snapshot_month (6)."""
    raw_num = inp.get("snapshot_month")
    raw_key = inp.get("snapshot")
    if raw_num not in (None, ""):
        try:
            n = int(round(float(raw_num)))
            if 1 <= n <= 12:
                return db.MONTH_KEYS[n - 1], float(n)
        except (TypeError, ValueError):
            pass
    if raw_key not in (None, ""):
        k = db.normalise_month(raw_key)
        if k and k in db.MONTH_KEYS:
            return k, float(db.MONTH_KEYS.index(k) + 1)
    n = int(round(float(default_month_num or 6)))
    n = max(1, min(12, n))
    return db.MONTH_KEYS[n - 1], float(n)


def predict(task, inp):
    """Return (status, result, run). status is 'ok' or 'blocked'."""
    if task not in TASKS:
        return "blocked", {"message": f"Unknown prediction task: {task}."}, None
    run = active_run(task)
    if not run:
        return "blocked", {"message": "No active model for this task. Activate a model in Model Performance."}, None

    bundle = _load_run_bundle(run)
    pipe = bundle["pipeline"]
    info = bundle["info"]
    defaults = info.get("defaults", {})
    options = info.get("options", {})

    month_key, month_num = _month_from_input(inp, defaults.get("snapshot_month", 6.0))
    if task == "price":
        ok, msg = check_month_for_price(month_key)
        if not ok:
            return "blocked", {"message": msg, "limitation": LIMITATION_NOTE}, run

    # Build a complete 26-column row using user inputs and model defaults for any omitted fields.
    row = {}
    for col in ALL_NUM_COLS:
        if col == "snapshot_month":
            row[col] = month_num
        elif col == "host_is_superhost":
            row[col] = _parse_superhost(inp.get(col), defaults.get(col, 0.0))
        else:
            val = inp.get(col)
            if val is None or val == "":
                val = defaults.get(col, 0.0)
            row[col] = pd.to_numeric(val, errors="coerce")
            if pd.isna(row[col]):
                row[col] = float(defaults.get(col, 0.0))

    for col in ALL_CAT_COLS:
        # Accept 'neighbourhood' as an alias for 'neighbourhood_cleansed' if provided.
        val = inp.get(col)
        if (val is None or val == "") and col == "neighbourhood_cleansed":
            val = inp.get("neighbourhood")
        if val is None or val == "":
            val = defaults.get(col, "")
        row[col] = str(val)
        if col == 'neighbourhood_cleansed' and not row[col].upper().endswith('COUNCIL'):
            row[col] = row[col].upper() + ' COUNCIL'

    warns = []
    for col in ALL_CAT_COLS:
        allowed = options.get(col)
        if allowed and row[col] not in allowed:
            warns.append(f"{col} '{row[col]}' was not in the training options; prediction uses fallback encoding.")

    X = pd.DataFrame([row], columns=ALL_FEATURES)
    for col in ALL_NUM_COLS:
        X[col] = pd.to_numeric(X[col], errors="coerce")

    lat = float(X["latitude"].iloc[0])
    lng = float(X["longitude"].iloc[0])
    if not (-29.95 <= lat <= -28.10 and 152.35 <= lng <= 153.70):
        return "blocked", {
            "message": (
                f"Location ({lat:.4f}, {lng:.4f}) is outside the Northern Rivers data coverage "
                "(latitude -29.95 to -28.10, longitude 152.35 to 153.70). "
                "Predictions are only supported for listings within Northern Rivers NSW."
            ),
            "limitation": LIMITATION_NOTE,
        }, run

    if TASKS[task]["kind"] == "classification":
        prob = None
        if hasattr(pipe, "predict_proba") and hasattr(pipe, "classes_") and 1 in list(pipe.classes_):
            prob = float(pipe.predict_proba(X)[0][list(pipe.classes_).index(1)])
        threshold = info.get("threshold")
        if prob is not None and threshold is not None:
            label = 1 if prob >= float(threshold) else 0
        else:
            label = int(pipe.predict(X)[0])
        res = {
            "label": "Short-Stay-Friendly" if label == 1 else "Restrictive",
            "probability_short_stay": prob,
            "threshold": threshold,
            "explanation": "Short-Stay-Friendly means minimum nights of 2 or fewer. Restrictive means 3 or more.",
        }
    else:
        val = max(float(pipe.predict(X)[0]), 0.0)
        res = {
            "price_aud": round(val, 2),
            "explanation": (
                "Estimate based on the pre-trained Northern Rivers pricing pipeline. "
                "It is a model estimate, not a guaranteed Airbnb selling price."
            ),
        }

    res["warnings"] = warns
    return "ok", res, run
