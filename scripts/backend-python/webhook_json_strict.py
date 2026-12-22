"""Strict JSON parsing for webhooks — reject duplicate object keys (PVULN-8158)."""
import json
from typing import Any, Callable, Dict, List, Tuple, Union

JsonPairs = List[Tuple[str, Any]]


class DuplicateJsonKeyError(ValueError):
    pass


def _no_duplicate_pairs_hook(pairs: JsonPairs) -> Dict[str, Any]:
    out: Dict[str, Any] = {}
    for key, value in pairs:
        if key in out:
            raise DuplicateJsonKeyError(f"duplicate JSON object key: {key}")
        out[key] = value
    return out


def parse_json_reject_duplicate_keys(text: str) -> Any:
    """Parse JSON; raise DuplicateJsonKeyError on duplicate keys at any object level."""
    return json.loads(text, object_pairs_hook=_no_duplicate_pairs_hook)