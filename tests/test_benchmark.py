import json
import tempfile
import tomllib
import unittest
from pathlib import Path
from unittest.mock import patch
from xml.etree import ElementTree

from scripts import benchmark_report as report
from scripts.benchmark import account_policy, run


class BenchmarkTests(unittest.TestCase):
    def test_devnet_refused_before_io(self):
        with self.assertRaises(KeyError):
            run("devnet")

    def test_preserve_node_policy(self):
        old = 'nodes-allowlist = [\n "peer"\n]\n'
        first = account_policy(old, ["a"])
        second = account_policy(first, ["b"])
        self.assertEqual(
            tomllib.loads(second),
            {"nodes-allowlist": ["peer"], "accounts-allowlist": ["b"]},
        )
        with self.assertRaises(ValueError):
            account_policy("", ["a"])

    def test_incomplete_matrix_cannot_publish(self):
        with (
            tempfile.TemporaryDirectory() as tmp,
            patch.object(report, "ROOT", Path(tmp)),
        ):
            folder = Path(tmp) / "networks/benchfour"
            folder.mkdir(parents=True)
            (folder / "measurements.json").write_text("[]")
            with self.assertRaises(ValueError):
                report.read_runs()

    def test_published_report_matches_data(self):
        runs = json.loads((report.OUT / "benchmark.json").read_text())
        self.assertEqual(
            [(r["validators"], r["accounts"]) for r in runs],
            [(4, False), (4, True), (7, False), (7, True)],
        )
        for item in runs:
            self.assertEqual([r["count"] for r in item["rows"]], report.SIZES)
            self.assertGreaterEqual(item["syncSeconds"], item["rpcSeconds"])
            for row in item["rows"]:
                self.assertAlmostEqual(
                    row["count"] / row["seconds"], row["tps"], delta=0.03
                )
        svg = report.chart(runs)
        ElementTree.fromstring(svg)
        self.assertEqual(svg, (report.OUT / "benchmark.svg").read_text())
        self.assertEqual(
            report.table(runs), (report.OUT / "measurements.md").read_text()
        )
