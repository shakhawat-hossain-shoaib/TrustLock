import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import trustlock as cli


class PolicyTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.enterContext(patch.object(cli, "NETWORK", root))
        for i in range(1, 5):
            data = root / "nodes" / f"node{i}" / "data"
            data.mkdir(parents=True)
            (data / "key.pub").write_text(f"0x{i:0128x}")
        cli.generate_peers(4)
        cli.generate_compose(4, 202613)
        self.compose = root / "docker-compose.yml"
        self.policy = data / "permissions_config.toml"

    def test_rollback(self):
        original = self.compose.read_bytes()
        with patch.object(cli, "docker_command", side_effect=RuntimeError):
            with self.assertRaises(RuntimeError):
                cli.permissions(4, "nodes")
        self.assertEqual(self.compose.read_bytes(), original)
        self.assertFalse(self.policy.exists())

    def test_preserve_accounts_and_detect_drift(self):
        with patch.object(cli, "docker_command") as validate:
            cli.permissions(4, "nodes")
            self.policy.write_text(self.policy.read_text() + "accounts-allowlist = []\n")
            original = self.policy.read_bytes()
            cli.permissions(4, "nodes")
            validate.assert_called_once_with("config", "--quiet")
            self.assertEqual(self.policy.read_bytes(), original)
            self.policy.write_text("nodes-allowlist = []")
            with self.assertRaises(ValueError):
                cli.permissions(4, "nodes")

    def test_account_changes(self):
        from cli.policy import manage, read_accounts
        from unittest.mock import Mock

        def load():
            return cli.permission_plan(4)

        with patch.object(cli, "docker_command"):
            cli.permissions(4, "nodes")
        accounts = {"buyer": "0x" + "1"*40, "seller": "0x" + "2"*40,
                    "unauthorized": "0x" + "3"*40}
        with patch("cli.policy.identities", return_value=accounts):
            manage(cli.NETWORK, load, Mock(), "accounts")
        self.assertEqual(len(read_accounts(load()[3])), 2)
        extra = accounts["unauthorized"]
        with self.assertRaises(RuntimeError):
            manage(cli.NETWORK, load, Mock(side_effect=RuntimeError), "allow-account", extra)
        self.assertNotIn(extra, read_accounts(load()[3]))
        manage(cli.NETWORK, load, Mock(), "allow-account", extra)
        with self.assertRaises(ValueError):
            manage(cli.NETWORK, load, Mock(), "allow-account", extra)
        manage(cli.NETWORK, load, Mock(), "remove-account", extra)
        with self.assertRaises(SystemExit):
            manage(cli.NETWORK, load, Mock(), "check-account", extra)
        self.assertNotIn(extra, read_accounts(load()[3]))
