"""Read-only index and detail API for local TEST_LAB/backtest artifacts."""

from __future__ import annotations

from collections import defaultdict
from pathlib import Path
import json
import math
import re
from typing import Any


def _root(path: str | None, default: Path) -> Path:
    value = Path(path) if path else default
    return value.resolve()


class TestLabStore:
    def __init__(self, backtests: Path, test_lab_results: Path):
        self.roots = {
            "backtests": _root(str(backtests), backtests),
            "test_lab": _root(str(test_lab_results), test_lab_results),
        }

    @staticmethod
    def _read_json(path: Path) -> dict[str, Any]:
        try:
            value = json.loads(path.read_text(encoding="utf-8"))
            return value if isinstance(value, dict) else {}
        except (OSError, json.JSONDecodeError):
            return {}

    @staticmethod
    def _read_trades(path: Path) -> list[dict[str, Any]]:
        trades: list[dict[str, Any]] = []
        try:
            lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            return trades
        for line in lines:
            try:
                value = json.loads(line)
            except json.JSONDecodeError:
                continue
            if isinstance(value, dict):
                trades.append(value)
        return trades

    def _summary_paths(self) -> list[tuple[str, Path]]:
        paths: list[tuple[str, Path]] = []
        for source, root in self.roots.items():
            if not root.is_dir():
                continue
            paths.extend((source, path) for path in root.rglob("summary.json"))
        # Run names begin with an ISO date (YYYY-MM-DD). Use that date first,
        # then mtime for multiple runs created on the same day, so the newest
        # completed run is shown first even when symbols sort differently.
        def sort_key(item: tuple[str, Path]) -> tuple[str, float, str]:
            source, path = item
            relative = str(path.relative_to(self.roots[source])).lower()
            return (relative[:10], path.stat().st_mtime if path.exists() else 0, relative)
        return sorted(paths, key=sort_key, reverse=True)

    def _resolve(self, source: str, relative: str) -> Path:
        if source not in self.roots:
            raise ValueError("Unknown test source")
        root = self.roots[source]
        path = (root / relative).resolve()
        if root not in path.parents or path.name != "summary.json":
            raise ValueError("Invalid test path")
        if not path.is_file():
            raise FileNotFoundError(relative)
        return path

    @staticmethod
    def _summary_metrics(summary: dict[str, Any], trades: list[dict[str, Any]]) -> dict[str, Any]:
        symbols = summary.get("symbols")
        if isinstance(symbols, list):
            symbol_rows = symbols
        elif isinstance(symbols, dict):
            symbol_rows = [dict(row, symbol=name) for name, row in symbols.items() if isinstance(row, dict)]
        else:
            symbol_rows = []
        if symbol_rows:
            closed = sum(int(row.get("closed_trades", 0) or 0) for row in symbol_rows)
            wins = sum(int(row.get("wins", 0) or 0) for row in symbol_rows)
            losses = sum(int(row.get("losses", 0) or 0) for row in symbol_rows)
            net = sum(float(row.get("net_pips", 0) or 0) for row in symbol_rows)
            total_r = sum(float(row.get("total_r", row.get("average_r", 0) * row.get("closed_trades", 0)) or 0) for row in symbol_rows)
            gross_profit = sum(float(row.get("gross_profit_pips", 0) or 0) for row in symbol_rows)
            gross_loss = sum(float(row.get("gross_loss_pips", 0) or 0) for row in symbol_rows)
        else:
            values = [float(row.get("pip_result", row.get("net_pips", 0)) or 0) for row in trades]
            rs = [float(row.get("r_result", 0) or 0) for row in trades]
            closed, wins, losses = len(values), sum(value > 0 for value in values), sum(value < 0 for value in values)
            net, total_r = sum(values), sum(rs)
            gross_profit, gross_loss = sum(value for value in values if value > 0), sum(value for value in values if value < 0)
        direct_pf = symbol_rows[0].get("profit_factor") if len(symbol_rows) == 1 else None
        pf = gross_profit / abs(gross_loss) if gross_loss < 0 else direct_pf
        return {
            "closed_trades": closed,
            "wins": wins,
            "losses": losses,
            "win_rate_percent": (wins / closed * 100) if closed else None,
            "net_pips": net,
            "total_r": total_r,
            "profit_factor": pf,
        }

    def _trade_paths(self, summary_path: Path) -> list[Path]:
        return sorted(summary_path.parent.rglob("*_trades.jsonl"))

    @staticmethod
    def _summary_symbols(summary: dict[str, Any]) -> list[str]:
        symbols = summary.get("symbols")
        if isinstance(symbols, list):
            return sorted({
                str(row.get("symbol"))
                for row in symbols
                if isinstance(row, dict) and row.get("symbol")
            })
        if isinstance(symbols, dict):
            return sorted(str(symbol) for symbol in symbols if symbol)
        symbol = summary.get("symbol")
        return [str(symbol)] if symbol else []

    def _run(self, source: str, summary_path: Path, include_trades: bool = False, variant: str | None = None) -> dict[str, Any]:
        summary = self._read_json(summary_path)
        trade_paths = self._trade_paths(summary_path)
        if variant:
            trade_paths = [path for path in trade_paths if path.stem == f"{variant}_trades"]
            variant_metrics = (summary.get("variants") or {}).get(variant, {})
            if isinstance(variant_metrics, dict):
                summary = {"symbol": summary.get("symbol"), "data": summary.get("data"), "variant": variant, "symbols": {summary.get("symbol", "—"): variant_metrics}}
        trades: list[dict[str, Any]] = []
        for path in trade_paths:
            rows = self._read_trades(path)
            for row in rows:
                row.setdefault("symbol", path.stem.removesuffix("_trades"))
                row["_source_file"] = str(path.relative_to(summary_path.parent))
            trades.extend(rows)
        symbols = set(self._summary_symbols(summary))
        symbols.update(str(row["symbol"]) for row in trades if row.get("symbol"))
        relative = str(summary_path.relative_to(self.roots[source]))
        run_id = f"{source}:{relative}"
        label = str(summary_path.parent.relative_to(self.roots[source])) + (f" · {variant}" if variant else "")
        date_match = re.match(r"^(\d{4}-\d{2}-\d{2})", relative)
        return {
            "id": run_id,
            "source": source,
            "path": relative,
            "label": label,
            "run_date": date_match.group(1) if date_match else None,
            "symbols": sorted(symbols),
            "summary": summary,
            "metrics": self._summary_metrics(summary, trades),
            "trade_count": len(trades),
            "trades": trades if include_trades else None,
        }

    def runs(self) -> list[dict[str, Any]]:
        result = []
        for source, path in self._summary_paths():
            summary = self._read_json(path)
            variants = summary.get("variants") if isinstance(summary.get("variants"), dict) else {}
            entries = [(None,)] if not variants else [(name,) for name in sorted(variants)]
            for (variant,) in entries:
                item = self._run(source, path, variant=variant)
                if variant:
                    item["path"] = item["path"] + "#" + variant
                result.append({key: value for key, value in item.items() if key not in {"summary", "trades"}})
        return result

    def get(self, source: str, relative: str) -> dict[str, Any]:
        base, separator, variant = relative.partition("#")
        item = self._run(source, self._resolve(source, base), include_trades=True, variant=variant or None)
        item["path"] = relative
        return item
