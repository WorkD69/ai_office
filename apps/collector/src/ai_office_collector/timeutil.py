"""Timestamp helpers. Hermes stores epoch floats in SQLite and ISO strings in JSON."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta, tzinfo


def parse_ts(value: object) -> datetime | None:
    """Parse an epoch number or ISO-8601 string into an aware UTC datetime."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, int | float):
        if value <= 0:
            return None
        try:
            return datetime.fromtimestamp(float(value), tz=UTC)
        except (OverflowError, OSError, ValueError):
            return None
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return None
        try:
            return parse_ts(float(text))
        except ValueError:
            pass
        try:
            dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
        except ValueError:
            return None
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=UTC)
        return dt.astimezone(UTC)
    return None


def iso(dt: datetime | None) -> str | None:
    """Format as ``2026-11-19T10:00:00.000Z`` (accepted by zod ``datetime({offset:true})``)."""
    if dt is None:
        return None
    return dt.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _midnight(day: date, tz: tzinfo | None) -> datetime:
    """00:00 of the local calendar ``day`` in ``tz``, as UTC.

    With ``tz`` None the offset is the system zone's for that day (a naive datetime is local
    time to ``astimezone``), not today's offset: a daylight-saving change in between would
    otherwise move the start by an hour.
    """
    naive = datetime(day.year, day.month, day.day)
    local = naive.astimezone() if tz is None else naive.replace(tzinfo=tz)
    return local.astimezone(UTC)


def _local_today(now: datetime, tz: tzinfo | None) -> date:
    return (now.astimezone(tz) if tz is not None else now.astimezone()).date()


def local_midnight(now: datetime, tz: tzinfo | None) -> datetime:
    """Start of the current day in ``tz`` (system local time when None), as UTC."""
    return _midnight(_local_today(now, tz), tz)


#: The card's "week" is today plus this many local days before it (7 days in all).
WEEK_DAYS_BEFORE = 6


def local_week_start(now: datetime, tz: tzinfo | None) -> datetime:
    """Local midnight six days before today in ``tz`` (system local time when None), as UTC.

    Counted in local calendar days, so a daylight-saving change inside the week still starts
    it at 00:00 local time.
    """
    return _midnight(_local_today(now, tz) - timedelta(days=WEEK_DAYS_BEFORE), tz)
