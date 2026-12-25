import unittest
from unittest.mock import Mock

from cli.validator import limits, membership


class MembershipTests(unittest.TestCase):
    def test_limits(self):
        for count, expected in [(4, (3, 1)), (7, (5, 2)), (8, (6, 2)), (10, (7, 3))]:
            self.assertEqual(limits(count), expected)

    def test_snapshot(self):
        rpc = Mock(side_effect=[{"number": "0xf"}, ["0xABC"]])
        _, validators = membership(rpc, 9545)
        self.assertEqual(validators, {"0xabc"})
        rpc.assert_called_with(9545, "qbft_getValidatorsByBlockNumber", ["0xf"])
