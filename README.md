# TEST LAB Dashboard

Public, read-only web viewer for SCALPER53 TEST_LAB result snapshots.

This deployment never imports the live collector, VPS/MT5 settings, or production
dashboard. It contains only selected `summary.json` and `*_trades.jsonl`
artifacts copied from a local TEST_LAB run.

## Local update flow

1. Run the TEST_LAB backtest locally.
2. Copy the selected result snapshot into `test_data/test_lab_results/`.
3. Commit and push the snapshot.
4. Vercel automatically redeploys the read-only dashboard.

No secrets, parquet market data, runtime files, or VPS credentials belong in this repository.

## Vercel

The app uses Vercel's native Python runtime with FastAPI. The public page is
`/test`; the root redirects there.
