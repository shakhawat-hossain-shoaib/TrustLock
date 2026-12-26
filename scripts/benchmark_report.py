"""Publish only complete lab runs. No wallet or node files are exported."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs/experiments"
SIZES = [10, 50, 100, 500]


def read_runs():
    runs = []
    for name, n in [("benchfour", 4), ("benchseven", 7)]:
        pair = json.loads((ROOT / "networks" / name / "measurements.json").read_text())
        if len(pair) != 2 or pair[0]["token"] != pair[1]["token"]:
            raise ValueError("Expected two modes for the same deployment")
        for enabled, run in zip((False, True), pair, strict=True):
            if (
                run["validators"] != n
                or run["accounts"] is not enabled
                or [r["count"] for r in run["rows"]] != SIZES
            ):
                raise ValueError("Unexpected benchmark matrix")
            for r in run["rows"]:
                if not (
                    r["blocks"]
                    and r["seconds"] > 0
                    and r["tps"] > 0
                    and 0 < r["median"] <= r["p95"] <= r["seconds"]
                ):
                    raise ValueError("Invalid measurement")
            runs.append(run)
    return runs


def label(run):
    return f"{run['validators']} nodes · {'on' if run['accounts'] else 'off'}"


def chart(runs):
    svg = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 940 620" role="img">',
        "<title>Throughput and receipt latency by validator count and account permissioning</title>",
        '<rect width="940" height="620" rx="16" fill="#f4f7f6"/>',
        '<g font-family="system-ui,sans-serif" fill="#162b27" font-size="15">',
    ]

    def text(x, y, value, size=15):
        svg.append(f'<text x="{x}" y="{y}" font-size="{size}">{value}</text>')

    text(26, 34, "Simulated TLT transfers", 23)
    text(26, 61, "Validators · account permissioning")
    text(280, 96, "Transfers / second", 18)
    text(610, 96, "95th percentile latency (s)", 18)
    for i, count in enumerate(SIZES):
        top = 110 + 125 * i
        text(26, top + 54, f"{count} tx", 17)
        for j, run in enumerate(runs):
            y = top + 24 * j
            text(116, y + 14, label(run))
            for key, x in [("tps", 280), ("p95", 610)]:
                value = run["rows"][i][key]
                peak = max(r[key] for item in runs for r in item["rows"])
                width = 230 * value / peak
                color = ["#85bbae", "#08624d", "#96b6df", "#31558a"][j]
                svg.append(
                    f'<rect x="{x}" y="{y}" height="16" width="{width:.2f}" rx="3" fill="{color}"/>'
                )
                text(x + width + 7, y + 14, f"{value:.2f}")
    svg.append("</g></svg>")
    return "\n".join(svg)


def table(runs):
    lines = [
        "# QBFT measurements",
        "",
        "![Throughput and receipt latency](benchmark.svg)",
        "",
        "## Account permissioning",
        "",
        "Each percentage is the change in elapsed time when enabling account permissioning. Positive values indicate a longer run.",
        "",
        "| Validators | 10 tx | 50 tx | 100 tx | 500 tx |",
        "|---|---:|---:|---:|---:|",
    ]
    for off, on in [(runs[0], runs[1]), (runs[2], runs[3])]:
        changes = [
            100 * (b["seconds"] / a["seconds"] - 1)
            for a, b in zip(off["rows"], on["rows"], strict=True)
        ]
        lines.append(
            f"| {off['validators']} | "
            + " | ".join(f"{x:+.1f}%" for x in changes)
            + " |"
        )
    lines += [
        "",
        "## Workloads",
        "",
        "| Validators · accounts | Tx | Time (s) | Tx/s | Median (s) | p95 (s) | CPU % | MiB |",
        "|---|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for run in runs:
        for row in run["rows"]:
            lines.append(
                f"| {label(run)} | "
                + " | ".join(
                    str(row[k])
                    for k in ["count", "seconds", "tps", "median", "p95", "cpu", "mib"]
                )
                + " |"
            )
    lines += [
        "",
        "## Single validator restart",
        "",
        "| Validators · accounts | Target block | RPC ready (s) | Matching block (s) |",
        "|---|---:|---:|---:|",
    ]
    for run in runs:
        lines.append(
            f"| {label(run)} | {run['target']} | {run['rpcSeconds']} | {run['syncSeconds']} |"
        )
    lines += [
        "",
        "[Method and limitations](benchmark.md) · [Measured data](benchmark.json)",
        "",
    ]
    return "\n".join(lines)


if __name__ == "__main__":
    runs = read_runs()
    (OUT / "benchmark.json").write_text(json.dumps(runs, indent=2) + "\n")
    (OUT / "benchmark.svg").write_text(chart(runs))
    (OUT / "measurements.md").write_text(table(runs))
