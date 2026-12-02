# Methodology notes for StaySmart Byron

## Prediction tasks

1. Minimum Stay Classification: Short-Stay-Friendly (minimum nights 2 or fewer) versus Restrictive (3 or more). Algorithms compared: Logistic Regression, Decision Tree, Random Forest, against a most-common-class baseline.
2. Nightly Price Regression (AUD): Linear Regression, Decision Tree and Random Forest regressors, against an average-price baseline.
3. Seasonal Demand Regression: predicts availability_365. The demand estimate is (365 - availability) / 365. This is an availability-derived proxy, not occupancy, because the dataset has no confirmed bookings.

## Dataset inspection result

The CSV holds four monthly snapshots (March, June, September, December). Each row carries a snapshot month, and the price is treated as observed in that month. The December snapshot has availability and listing attributes but no price values. A monthly snapshot is not a complete booking-price history, so the app never treats it as one.

## December peak-season pricing limitation

Our dataset does not contain sufficient December nightly price observations to reliably train and validate a model for Australia's summer peak season. Rather than generating artificial price values or combining unrelated data, we decided to keep our prediction within the coverage of the available dataset. This prevents the model from producing unsupported estimates. December pricing can be included in future improvements once representative observations are collected and validated.

This is a deliberate research limitation, not a software defect.

Short form shown in the app: December peak-season price prediction is currently outside the validated data coverage because representative December nightly price observations are unavailable in the training dataset.

## What the project does not do

- It does not generate artificial December prices.
- It does not apply a summer percentage to existing prices.
- It does not add unrelated price records to the dataset.
- It does not claim to have learned December pricing behaviour.
- It does not return an ordinary prediction labelled as a December price.

## Future improvement (not yet implemented as a working feature)

1. Collect representative December nightly price observations.
2. Import them with Dataset Import, setting the observation month to December.
3. Validate the values and confirm they belong to the right period and are comparable to the existing records.
4. Retrain the price model, evaluate it, and compare it with the previous version in Model Performance.
5. Only then consider activating December-specific price predictions.

## Metrics in plain language

- Accuracy: share of test listings classified correctly.
- Precision: when the model says Short-Stay-Friendly, how often it is right.
- Recall: of the truly Short-Stay-Friendly listings, how many it found.
- F1: a single score balancing precision and recall.
- MAE: average size of the miss. RMSE: like MAE but big misses count more. R squared: share of variation explained.

## Evaluation setup

Listings are split by listing ID (80/20 by default) so the same listing is never in both train and test sets. Missing numbers are filled with the median and missing categories with the most common value inside the model pipeline.
