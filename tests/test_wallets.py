import tempfile
import unittest
from pathlib import Path

from cli.accounts import address, create_wallets, identities


class WalletTests(unittest.TestCase):
    def test_invalid(self):
        for invalid in ("0x" + "0"*40, "abc", "0x123", "0x" + "z"*40):
            with self.assertRaises(ValueError):
                address(invalid)

    def test_wallets(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            create_wallets(root)
            self.assertEqual(len(set(identities(root).values())), 6)
            self.assertEqual((root / "wallet-password").stat().st_mode & 0o777, 0o600)
            with self.assertRaises(ValueError):
                create_wallets(root)
