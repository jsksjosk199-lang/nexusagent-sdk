"""NEXUS server-side client. Use non-sensitive inputs only."""

import json
import math
from http.client import HTTPSConnection, HTTPException


_MAX_RESPONSE = 1024 * 1024


def _reject_nonfinite(_value):
    raise ValueError("Non-finite JSON number")


def _finite_float(value):
    parsed = float(value)
    if not math.isfinite(parsed):
        raise ValueError("Non-finite JSON number")
    return parsed


def _post(path, field, value, max_units, max_bytes):
    if not isinstance(value, str):
        raise TypeError(f"{field} must be a string")
    # The Node server measures text in JavaScript UTF-16 code units.
    if len(value) > max_units or not value.strip() or len(value.encode("utf-16-le")) > max_units * 2:
        raise ValueError(f"Invalid {field} length")
    if field == "csv" and ("\x00" in value or len(value.encode()) > 8192):
        raise ValueError("CSV must be valid text up to 8192 UTF-8 bytes")
    body = json.dumps({field: value}, ensure_ascii=False, separators=(",", ":")).encode()
    if len(body) > max_bytes:
        raise ValueError("Encoded request too large")
    conn = HTTPSConnection("www.nexusagent.link", timeout=10)
    try:
        conn.request("POST", "/v1/" + path, body,
                     {"Content-Type": "application/json", "Accept": "application/json"})
        res = conn.getresponse()
        if res.status != 200:
            raise RuntimeError(f"NEXUS HTTP {res.status}")
        # Reading with a limit can return a short body without IncompleteRead.
        expected = res.length if type(res.length) is int else None
        if expected is not None and expected > _MAX_RESPONSE:
            raise RuntimeError("NEXUS response too large")
        data = res.read(_MAX_RESPONSE + 1)
        if len(data) > _MAX_RESPONSE:
            raise RuntimeError("NEXUS response too large")
        if expected is not None and len(data) != expected:
            raise RuntimeError("NEXUS response interrupted")
        try:
            result = json.loads(data.decode("utf-8-sig"), parse_constant=_reject_nonfinite, parse_float=_finite_float)
        except (ValueError, RecursionError):
            raise ValueError("Invalid NEXUS JSON") from None
        if not isinstance(result, dict):
            raise ValueError("Invalid NEXUS response")
        return result
    except (OSError, HTTPException):
        raise RuntimeError("NEXUS connection or response failed") from None
    finally:
        conn.close()


def plan(objective: str) -> dict:
    """Propose a dependency graph for an objective."""
    return _post("plan", "objective", objective, 1000, 8192)


def clean(text: str) -> dict:
    """Deduplicate lines and count words in the result."""
    return _post("clean", "text", text, 4096, 16384)


def run_csv(csv: str) -> dict:
    """Send a CSV with headers and get a deduplicated column report."""
    return _post("run", "csv", csv, 8192, 16384)
