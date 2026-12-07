"""Validate the public aggregate export for encounter-to-submission timing."""

import json
from collections import Counter
from hashlib import sha256

from dashboard.model import Claim, ExportError


def claims_digest(payload: dict) -> str:
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), allow_nan=False)
    return sha256(canonical.encode("utf-8")).hexdigest()


def parse_workflow(payload: dict, claims_payload: dict, claims: tuple[Claim, ...]) -> list[dict]:
    """Require one aggregate per encounter type from the same claim export."""
    if not isinstance(payload, dict) or payload.keys() != {
        "schema_version", "source_sha256", "claims_sha256", "groups",
    }:
        raise ExportError("Unexpected workflow export fields.")
    if (
        type(payload["schema_version"]) is not int
        or payload["schema_version"] != 1
        or payload["source_sha256"] != claims_payload["metadata"]["source_sha256"]
        or payload["claims_sha256"] != claims_digest(claims_payload)
    ):
        raise ExportError("Workflow provenance differs from the validated claims export.")

    expected = Counter(claim.encounter_type for claim in claims)
    found = set()
    groups = payload["groups"]
    numeric_fields = ("claim_count", "submitted_before_discharge", "p50_seconds", "p90_seconds")
    if not isinstance(groups, list):
        raise ExportError("Workflow groups must be a list.")
    for row in groups:
        if not isinstance(row, dict) or row.keys() != {"encounter_type", *numeric_fields}:
            raise ExportError("Unexpected fields in a workflow group.")
        kind = row["encounter_type"]
        if not isinstance(kind, str) or kind in found or kind not in expected:
            raise ExportError("Unexpected or repeated workflow encounter type.")
        found.add(kind)
        if any(type(row[field]) is not int for field in numeric_fields):
            raise ExportError("Workflow counts and durations must be integers.")
        if (
            row["claim_count"] != expected[kind]
            or not 0 <= row["submitted_before_discharge"] <= row["claim_count"]
            or not 0 <= row["p50_seconds"] <= row["p90_seconds"]
        ):
            raise ExportError("Invalid workflow count or duration.")
    if found != expected.keys():
        raise ExportError("Workflow groups do not cover all published claims.")
    return groups
