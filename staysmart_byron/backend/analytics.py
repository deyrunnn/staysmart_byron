"""All dashboard and analysis numbers are calculated here from the stored listings."""
import json
import numpy as np
import pandas as pd
import db, ml


def clean(o):
    """Make pandas/numpy values safe for JSON (NaN becomes None)."""
    if isinstance(o, dict):
        return {str(k): clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [clean(v) for v in o]
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, (float, np.floating)):
        return None if (np.isnan(o) or np.isinf(o)) else round(float(o), 2)
    return o


def apply_filters(d, f):
    if f.get("neighbourhood"):
        d = d[d["neighbourhood"] == f["neighbourhood"]]
    if f.get("room_type"):
        d = d[d["room_type"] == f["room_type"]]
    if f.get("snapshot"):
        d = d[d["snapshot"] == f["snapshot"]]
    if f.get("price_min") not in (None, ""):
        d = d[d["price"] >= float(f["price_min"])]
    if f.get("price_max") not in (None, ""):
        d = d[d["price"] <= float(f["price_max"])]
    return d


def _group(d, col):
    g = d.groupby(col)
    out = pd.DataFrame({"records": g.size(), "listings": g["listing_id"].nunique(),
                        "avg_price": g["price"].mean(), "median_price": g["price"].median(),
                        "avg_availability": g["availability_365"].mean()}).reset_index()
    return out.sort_values("records", ascending=False)


def _hist(s, bins):
    s = s.dropna()
    if s.empty:
        return []
    cut = pd.cut(s, bins=bins, include_lowest=True)
    vc = cut.value_counts(sort=False)
    return [{"range": f"{int(i.left) if i.left > 0 else 0}-{int(i.right)}", "count": int(n)} for i, n in vc.items()]


def _bins(s, n=12):
    s = s.dropna()
    if s.empty:
        return [0, 1]
    top = float(s.quantile(0.99))
    return np.unique(np.linspace(0, max(top, 1), n + 1).round(0))


def market(f):
    d = apply_filters(ml.load(), f)
    if d.empty:
        return clean({"empty": True, "records": 0})
    by_n = _group(d, "neighbourhood")
    share = by_n["records"] / by_n["records"].sum()
    p = d[d["price"].notna()]
    return clean({
        "empty": False, "records": int(len(d)), "listings": int(d["listing_id"].nunique()),
        "by_neighbourhood": by_n.to_dict("records"),
        "by_room_type": _group(d, "room_type").to_dict("records"),
        "by_property_type": _group(d, "property_type").head(12).to_dict("records"),
        "price_histogram": _hist(p["price"], _bins(p["price"])),
        "priced_records": int(len(p)),
        "concentration": {"top_share_pct": float(share.max() * 100), "top_area": by_n.iloc[0]["neighbourhood"],
                          "hhi": float((share ** 2).sum() * 10000),
                          "note": "HHI near 10,000 means one area holds almost all listings. Under 1,500 means spread out."},
        "density": [{"neighbourhood": r["neighbourhood"], "share_pct": float(s * 100)}
                    for (_, r), s in zip(by_n.iterrows(), share)],
    })


def minstay(f):
    d = apply_filters(ml.load(), f).dropna(subset=["minimum_nights"])
    if d.empty:
        return clean({"empty": True})
    d = d.assign(cls=np.where(d["minimum_nights"] <= 2, "Short-Stay-Friendly", "Restrictive"))
    tot = len(d)
    vc = d["cls"].value_counts()

    def by(col):
        t = d.groupby([col, "cls"]).size().unstack(fill_value=0)
        for c in ("Short-Stay-Friendly", "Restrictive"):
            if c not in t:
                t[c] = 0
        t["total"] = t.sum(axis=1)
        t["short_pct"] = t["Short-Stay-Friendly"] / t["total"] * 100
        return t.reset_index().sort_values("total", ascending=False).to_dict("records")
    mn = d["minimum_nights"].clip(upper=8).astype(int).astype(str).replace("8", "8+")
    dist = mn.value_counts().rename_axis("nights").reset_index(name="count")
    dist["order"] = dist["nights"].str.replace("+", "", regex=False).astype(int)
    return clean({
        "empty": False, "total": tot, "short": int(vc.get("Short-Stay-Friendly", 0)), "restrictive": int(vc.get("Restrictive", 0)),
        "short_pct": float(vc.get("Short-Stay-Friendly", 0) / tot * 100),
        "restrictive_pct": float(vc.get("Restrictive", 0) / tot * 100),
        "distribution": dist.sort_values("order")[["nights", "count"]].to_dict("records"),
        "by_neighbourhood": by("neighbourhood"), "by_room_type": by("room_type"),
        "rule": "Minimum nights of 2 or fewer is Short-Stay-Friendly. Minimum nights above 2 is Restrictive."})


def seasonal(f):
    d = apply_filters(ml.load(), {**f, "snapshot": None})
    d = d.dropna(subset=["availability_365", "snapshot"])
    if d.empty:
        return clean({"empty": True})
    cov = ml.coverage(d)
    m = d.groupby("snapshot")["availability_365"].agg(["mean", "count"]).reset_index()
    m["order"] = m["snapshot"].map(db.MONTH_KEYS.index)
    m = m.sort_values("order")
    monthly = [{"month": db.MONTH_NAMES[r.snapshot], "key": r.snapshot, "season": db.SEASON_OF[r.snapshot],
                "avg_availability": r["mean"], "demand_proxy_pct": (365 - r["mean"]) / 365 * 100, "records": int(r["count"])}
               for _, r in m.iterrows()]
    pv = d.pivot_table(index="neighbourhood", columns="snapshot", values="availability_365", aggfunc="mean")
    by_n = [{"neighbourhood": n, **{db.MONTH_NAMES[k]: v for k, v in row.items()}} for n, row in pv.iterrows()]
    seasons = d.groupby("season")["availability_365"].mean()
    return clean({
        "empty": False, "months_included": [db.MONTH_NAMES[k] for k in m["snapshot"]],
        "avg_availability": float(d["availability_365"].mean()),
        "demand_proxy_pct": float((365 - d["availability_365"].mean()) / 365 * 100),
        "distribution": _hist(d["availability_365"], [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 365]),
        "monthly": monthly, "by_neighbourhood": by_n,
        "neighbourhood_months": [db.MONTH_NAMES[k] for k in pv.columns],
        "seasons": [{"season": s, "avg_availability": v, "demand_proxy_pct": (365 - v) / 365 * 100} for s, v in seasons.items()],
        "season_comparison_ok": bool(len(seasons) >= 2), "records": int(len(d)),
        "coverage_months": cov["months"],
        "label_note": ("Availability is not occupancy. The demand estimate is (365 - availability_365) / 365, an "
                       "availability-derived proxy. It does not use confirmed bookings.")})


def overview():
    d = ml.load()
    cov = ml.coverage(d)
    v = db.current_version()
    ms = d.dropna(subset=["minimum_nights"])
    by_n = _group(d, "neighbourhood")
    stay = ms.assign(cls=np.where(ms["minimum_nights"] <= 2, "Short-Stay-Friendly", "Restrictive"))["cls"].value_counts()
    m = d.groupby("snapshot")["availability_365"].mean().reset_index()
    m["order"] = m["snapshot"].map(db.MONTH_KEYS.index)
    m = m.sort_values("order")
    last_imp = db.q("SELECT * FROM imports ORDER BY id DESC LIMIT 1", one=True)
    def ids(rows):
        return [{**r, "listing_id": str(r["listing_id"])} for r in rows]
    acts = {
        "listings": ids(db.q("SELECT id,listing_id,neighbourhood,room_type,source,created_at FROM listings "
                             "WHERE source<>'original' ORDER BY id DESC LIMIT 5")),
        "imports": db.q("SELECT id,filename,accepted,rejected,created_at FROM imports ORDER BY id DESC LIMIT 5"),
        "predictions": db.q("SELECT id,task,status,created_at FROM predictions ORDER BY id DESC LIMIT 5"),
        "training": db.q("SELECT id,task,version,algorithm,status,trained_at FROM model_runs ORDER BY id DESC LIMIT 5"),
    }
    return clean({
        "dataset": {"version": v["label"], "revision": v["revision"], "note": v["note"], "records": int(len(d)),
                    "listings": int(d["listing_id"].nunique()), "months": cov["represented_months"],
                    "last_update": d["updated_at"].max() if len(d) else None,
                    "last_import": last_imp["created_at"] if last_imp else None},
        "kpis": {"total_listings": int(d["listing_id"].nunique()), "total_records": int(len(d)),
                 "median_price": float(d["price"].median()) if d["price"].notna().any() else None,
                 "short_stay": int(stay.get("Short-Stay-Friendly", 0)),
                 "short_stay_pct": float(stay.get("Short-Stay-Friendly", 0) / max(len(ms), 1) * 100),
                 "avg_availability": float(d["availability_365"].mean())},
        "by_neighbourhood": by_n.to_dict("records"),
        "by_room_type": _group(d, "room_type").to_dict("records"),
        "stay_split": [{"name": k, "value": int(x)} for k, x in stay.items()],
        "availability_trend": [{"month": db.MONTH_NAMES[r.snapshot], "avg_availability": r.availability_365,
                                "demand_proxy_pct": (365 - r.availability_365) / 365 * 100} for r in m.itertuples()],
        "activities": acts, "coverage": cov,
        "active_models": {t: (lambda r: r and {"version": r["version"], "algorithm": r["algorithm"]})(ml.active_run(t))
                          for t in ml.TASKS}})
