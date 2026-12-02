# StaySmart Byron

**Smarter Decisions. Greater Stays**

Northern Rivers Airbnb Predictive Analytics: minimum-stay classification, nightly price regression and seasonal demand modelling for Byron Bay hosts.

## Stack

| Layer | Technology |
| --- | --- |
| Frontend | React, Vite, Tailwind CSS, Recharts, Lucide icons |
| Backend | Python, FastAPI (internal endpoints for the React app only) |
| Database | SQLite (one file, `backend/data/staysmart.db`) |
| Data | Pandas, NumPy |
| Machine learning | scikit-learn, Joblib |

No external APIs, third-party data services or Airbnb APIs are used. Everything is computed by the project's own Python backend from the bundled dataset.

## Run it in VS Code

You need Python 3.10 or newer and Node.js 18 or newer.

1. Unzip and open the `staysmart_byron` folder in VS Code (File, Open Folder).
2. Open a terminal (Terminal, New Terminal) and start the backend:

```bash
cd backend
python -m venv .venv
# Windows:      .venv\Scripts\activate
# Mac / Linux:  source .venv/bin/activate
pip install -r requirements.txt
python -m uvicorn main:app --reload --port 8000
```

The first start creates the SQLite database and loads the 24,037 bundled records. That takes a few seconds.

3. Open a second terminal and start the frontend:

```bash
cd frontend
npm install
npm run dev
```

4. Open http://localhost:5173 and sign in with `admin@staysmartbyron.com` / `byron123`. You can also create your own account on the sign-in screen.

Shortcut: Terminal, Run Task, then **Run StaySmart Byron** starts both servers (run the two "install packages" tasks once first). If you use a virtual environment, select it as the VS Code interpreter first.

## First-time model setup (about 2 minutes)

No model exists until you train one, and a trained model is never switched on automatically.

1. Go to **Model Training** and train each of the three tasks.
2. Go to **Model Performance**, open each new model, check it beats the baseline, and press **Activate**.
3. Smart Pricing, Minimum Stay Analysis and Seasonal Occupancy can now make predictions.

## Pages

Workspace: Overview. Market Intelligence: Market Analytics, Smart Pricing, Minimum Stay Analysis, Seasonal Occupancy. Property Management: Listing Management, Booking Records. Data Management: Manual Data Entry, Dataset Import, Master Dataset. Machine Learning: Model Training, Model Performance, Prediction History. System: Settings.

## What the data looks like (found by inspecting the CSV)

| Snapshot | Records | Records with a price |
| --- | --- | --- |
| March | 4,930 | 4,774 |
| June | 6,367 | 5,562 |
| September | 6,336 | 5,492 |
| December | 6,404 | **0** |

7,598 unique listings. Most appear in several monthly snapshots. Availability exists for every month, but December has no price values at all.

## December peak-season pricing limitation

December peak-season price prediction is currently outside the validated data coverage because representative December nightly price observations are unavailable in the training dataset.

What the project does about it:

- No December prices are generated, scaled, randomly assigned or borrowed from unrelated data.
- The price model trains only on months with at least 200 valid price records (March, June, September). The threshold can be changed by an admin in Settings.
- Selecting December (or any other unsupported month) in Smart Pricing shows the agreed message and blocks the estimate. The API enforces the same rule.
- Seasonal analysis stays separate. The seasonal demand model uses availability, which exists for all four months, and is labelled an availability-derived demand estimate, never occupancy.
- Data Coverage cards on Overview and Smart Pricing show which months exist, which have valid prices, and the record counts.

Future improvement (not yet a working feature): if December price observations are collected, import them through Dataset Import with the month set to December, check they are comparable to the existing data, retrain the price model, compare it with the previous version in Model Performance, and only then consider activating December predictions. The December block is lifted automatically only when the month reaches the minimum number of valid price records, and the model is retrained.

Defense explanation: see `docs/METHODOLOGY.md`.

## Model safeguards

Before training, the app checks required columns, target availability, missing values, duplicates, data types, enough usable targets, target leakage and the dataset version. Training is blocked if a check fails. Highlights:

- Minimum stay: `minimum_nights` creates the label (2 or fewer = Short-Stay-Friendly), so it is never an input.
- Price: rows without a valid price are excluded, and the top 1% of prices are trimmed as outliers.
- Demand: target is `availability_365`; demand estimate = (365 - availability) / 365.
- Listings are split by listing ID so one listing is never in both train and test sets.
- Each training run is saved with a version number, dataset version, metrics, baseline and joblib artifact. New runs are candidates until an admin activates them.

## Project structure

```
staysmart_byron/
  backend/
    main.py        FastAPI endpoints (internal)
    db.py          SQLite schema, seeding, helpers
    ml.py          coverage, validation, training, prediction
    analytics.py   dashboard and analysis numbers
    importer.py    CSV mapping, validation, cleaning, saving
    bookings.py    manual booking rules: validation, overlap check, references, queries
    data/airbnb_listings.csv   bundled dataset
  frontend/src/
    App.jsx, components/ (components/bookings/ for the booking form, detail and picker), pages/ (14 pages), lib/api.js
  docs/METHODOLOGY.md
```

## SQLite tables

users, sessions, dataset_versions, listings (with source: original / manual / import), imports, model_runs (training history, evaluation results, model versions), predictions, bookings, app_settings.

## Booking Records

Booking fields: reference, listing, guest name, email, contact, guest count, dates, nights, source (Airbnb, Direct Booking, Other with an optional description), status (confirmed, completed, cancelled), total amount, amount paid, payment status (unpaid, partial, paid), notes.

- The listing is chosen from the listings already in the database, so a listing that does not exist cannot be saved.
- References are generated as SSB-year-number and must be unique (case-insensitive). You can type your own.
- Nights are calculated from the dates. Check-out must be after check-in.
- Two confirmed bookings for the same listing cannot overlap unless the administrator reviews the conflict and confirms. Same-day check-out and check-in is allowed.
- Amount paid cannot exceed the total, and the payment status must match the amounts.
- Existing database files are upgraded automatically on the next backend start. The migration only adds columns, so old booking rows are kept.
- KPI revenue adds up total amounts of confirmed and completed bookings. Cancelled bookings are excluded.

API (all under /api/bookings, sign-in required): GET list (search, status, payment_status, source, date_from, date_to, page), GET /summary, GET /listings, GET /conflicts, GET /next-reference, GET /{id}, POST, PUT /{id}, DELETE /{id}.

## Notes

- Booking Records is a manual booking manager for reservations your team enters (add, view, edit, delete, search, filter, payment tracking in AUD). It starts empty by design. The bookings table is separate from the Airbnb dataset: bookings are never added to listings, never used for training and never treated as occupancy. See the Booking Records section above.
- To reset everything, stop the backend and delete `backend/data/staysmart.db` and the files in `backend/models/`.
