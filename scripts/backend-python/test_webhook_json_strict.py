"""Tests for strict webhook JSON parsing (PVULN-8158)."""
import unittest

from webhook_json_strict import DuplicateJsonKeyError, parse_json_reject_duplicate_keys


class TestWebhookJsonStrict(unittest.TestCase):
    def test_rejects_duplicate_keys(self):
        with self.assertRaises(DuplicateJsonKeyError):
            parse_json_reject_duplicate_keys('{"body":1,"body":2}')

    def test_accepts_valid_json(self):
        v = parse_json_reject_duplicate_keys('{"orderId":"a","status":"TXN_SUCCESS"}')
        self.assertEqual(v["orderId"], "a")


if __name__ == "__main__":
    unittest.main()