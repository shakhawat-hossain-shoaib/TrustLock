import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from cli.config import Layout, allocate
from cli.monitor import report


class ConfigTests(unittest.TestCase):
    def test_invalid_names(self):
        for name in ("../prod", ".", "lab/child", "", "-x"):
            with self.assertRaises(ValueError):
                Layout(name)

    @patch("cli.config.subprocess.check_output")
    def test_subnet_conflict(self, docker):
        docker.side_effect = ["id", '[{"IPAM":{"Config":[{"Subnet":"172.29.0.0/16"}]}}]']
        with tempfile.TemporaryDirectory() as tmp:
            layout = allocate(Path(tmp), "lab", 4)
            self.assertNotEqual(layout.prefix, "172.29.0")
            self.assertNotEqual(layout.base, 9544)

    def test_offline(self):
        with patch("cli.monitor.node_address", return_value="address"):
            result = report(Layout(), {"nodes": 1, "chainId": 1}, ["peer"],
                            Mock(side_effect=ValueError))
        self.assertFalse(result["healthy"])
