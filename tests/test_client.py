import json
import unittest
from unittest.mock import patch

from nexusagent_link import clean, plan, run_csv


@patch("nexusagent_link.HTTPSConnection")
class ClientTests(unittest.TestCase):
    def test_requests(self, connection):
        conn = connection.return_value
        resp = conn.getresponse.return_value
        resp.status = 200
        resp.read.return_value = b'{"verified": true}'
        for client, path, field, value in [
            (plan, "plan", "objective", "Analyze CSV"),
            (clean, "clean", "text", "a\na\nb"),
            (run_csv, "run", "csv", 'city,revenue\n"Mostar",42\nNairobi,28'),
            (run_csv, "run", "csv", "x\n" + "€" * 2730),
        ]:
            with self.subTest(path=path, length=len(value)):
                self.assertEqual(client(value), {"verified": True})
                connection.assert_called_once_with("www.nexusagent.link", timeout=10)
                method, route, body, headers = conn.request.call_args.args
                self.assertEqual((method, route), ("POST", "/v1/" + path))
                self.assertEqual(json.loads(body), {field: value})
                self.assertEqual(headers["Content-Type"], "application/json")
                conn.close.assert_called_once()
                connection.reset_mock()

    def test_invalid_data_before_network(self, connection):
        for value in ["", " ", "x\0", "\ud800", "x"*8193, "€"*2731, '"'*8192]:
            with self.assertRaises(ValueError):
                run_csv(value)
        with self.assertRaises(TypeError):
            run_csv({"csv": "bad"})
        with self.assertRaises(ValueError):
            plan("a"*1001)
        with self.assertRaises(ValueError):
            clean("😃"*2049)
        connection.assert_not_called()

    def test_non_success_and_redirect(self, connection):
        conn = connection.return_value
        for code in [308, 400, 429]:
            conn.getresponse.return_value.status = code
            with self.assertRaisesRegex(RuntimeError, f"^NEXUS HTTP {code}$"):
                run_csv("a\n2")
            conn.close.assert_called_once()
            self.assertEqual(conn.request.call_count, 1)
            conn.getresponse.return_value.read.assert_not_called()
            connection.reset_mock()

    def test_bad_or_partial_responses(self, connection):
        conn = connection.return_value
        res = conn.getresponse.return_value
        res.status = 200
        for data in [b'[]', b'null', b'{"number":NaN}', b'{"number":1e999}', b'"\xff"', b'private-marker', b'x' * (1024**2 + 1)]:
            res.read.return_value = data
            with self.assertRaises((ValueError, RuntimeError)) as caught:
                run_csv("sku\n1")
            self.assertNotIn("private-marker", str(caught.exception))
            res.read.assert_called_once_with(1024**2 + 1)
            conn.close.assert_called_once()
            connection.reset_mock()
        res.length = 100
        res.read.return_value = b'{}'
        with self.assertRaisesRegex(RuntimeError, "interrupted"):
            run_csv("sku\n1")

    def test_response_length_limit_and_network_errors(self, connection):
        conn = connection.return_value
        res = conn.getresponse.return_value
        res.status = 200
        res.length = 1024**2 + 1
        with self.assertRaisesRegex(RuntimeError, "too large"):
            run_csv("sku\n1")
        res.read.assert_not_called()
        conn.request.side_effect = TimeoutError("private-marker")
        with self.assertRaisesRegex(RuntimeError, "^NEXUS connection or response failed$"):
            run_csv("sku\n1")
        self.assertEqual(conn.close.call_count, 2)
