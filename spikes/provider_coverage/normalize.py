# normalize.py
# Shared types and helpers for provider results. Each provider client fills a
# Finding; run.py writes per-provider CSVs; report.py joins them by VIN.

from dataclasses import dataclass, field
from typing import Any


@dataclass
class Finding:
    vin: str
    provider: str
    found: bool = False
    status: str = ""          # active | sold | missing | error | not_found
    price: int | None = None
    miles: int | None = None
    seller_type: str = ""
    listing_url: str = ""
    first_seen: str = ""
    last_seen: str = ""
    http_status: int | None = None
    latency_ms: int | None = None
    extra: dict[str, Any] = field(default_factory=dict)


def not_found(vin: str, provider: str, http_status: int, latency_ms: int) -> Finding:
    return Finding(
        vin=vin, provider=provider, found=False, status="not_found",
        http_status=http_status, latency_ms=latency_ms,
    )


def error(vin: str, provider: str, http_status: int | None, latency_ms: int, message: str) -> Finding:
    return Finding(
        vin=vin, provider=provider, found=False, status="error",
        http_status=http_status, latency_ms=latency_ms,
        extra={"error": message},
    )
