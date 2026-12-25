import unittest
from types import SimpleNamespace
from unittest.mock import Mock

from cli.membership import checkpoint, safe_change, vote


class MembershipSafety(unittest.TestCase):
    def test_minimum_and_duplicate(self):
        initial = set("abcd")
        with self.assertRaises(ValueError):
            safe_change(initial, "a", False)
        with self.assertRaises(ValueError):
            safe_change(initial, "a", True)
        expanded = safe_change(initial, "e", True)
        self.assertEqual(safe_change(expanded, "e", False), initial)

    def test_single_vote(self):
        args = SimpleNamespace(command="add-validator", node=5, voter=2, lab=False)
        rpc = Mock(side_effect=[{}]*5 + [True])
        vote(args, rpc, list("abcde"), list(range(5)), (set("abcd"), "0x1", "hash"))
        rpc.assert_called_with(1, "qbft_proposeValidatorVote", ["e", True])
        self.assertEqual(rpc.call_count, 6)

    def test_conflicting_proposal(self):
        args = SimpleNamespace(command="add-validator", node=5, lab=True)
        rpc = Mock(return_value={"e": False})
        with self.assertRaises(ValueError):
            vote(args, rpc, list("abcde"), list(range(5)), (set("abcd"), "0x1", "hash"))
        self.assertEqual(rpc.call_count, 5)

    def test_history_mismatch(self):
        response = [{"number": "0x2"}, ["a"]]
        rpc = Mock(side_effect=response*2 + [{"hash": "old"}, {"hash": "other"}])
        with self.assertRaisesRegex(ValueError, "Ledger mismatch"):
            checkpoint(rpc, [1, 2])
