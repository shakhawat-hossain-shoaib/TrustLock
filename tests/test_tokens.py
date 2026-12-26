import argparse
import unittest
from types import SimpleNamespace
from unittest.mock import Mock

from cli.tokens import register, request, run

SENDER = "0x" + "11" * 20
RECEIVER = "0x" + "22" * 20


class TokenCommands(unittest.TestCase):
    def setUp(self):
        self.parser = argparse.ArgumentParser()
        register(self.parser.add_subparsers(dest="command", required=True))
        self.wallets = {"deployer": SENDER}

    def test_read_only(self):
        for cmd in [["token-balance", RECEIVER], ["list-token-balances"]]:
            data = request(self.parser.parse_args(cmd), self.wallets, [])
            self.assertNotIn("amount", data)
            self.assertEqual(data.get("to"), RECEIVER if len(cmd) == 2 else None)

    def test_reject_missing_permission(self):
        args = self.parser.parse_args(
            ["transfer-token", "--amount", "1000", "--to", RECEIVER]
        )
        for allowed in [None, [], [SENDER], [RECEIVER]]:
            with self.assertRaises(ValueError):
                request(args, self.wallets, allowed)
        self.assertEqual(
            request(args, self.wallets, [SENDER, RECEIVER])["amount"], "1000"
        )

    def test_invalid_recipient(self):
        for value in [SENDER, "0x" + "00" * 20, "invalid"]:
            args = self.parser.parse_args(
                ["transfer-token", "--amount", "1", "--to", value]
            )
            with self.assertRaises(ValueError):
                request(args, self.wallets, [SENDER, value])

    def test_fail_closed_before_accessing_wallet(self):
        for name, chain, base in [
            ("lab", 202613, 9544),
            ("devnet", 1, 9544),
            ("devnet", 202613, 8544),
        ]:
            plan = Mock()
            with self.assertRaises(ValueError):
                run(
                    SimpleNamespace(name=name),
                    None,
                    {"chainId": chain, "base": base},
                    plan,
                )
            plan.assert_not_called()
