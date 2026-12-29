"""Unit tests for the Tibber last-completed-day collection.

The Energie tab compares yesterday with the day before on a card that shows energy
costs without the base fee, so the day needs ``cost`` like the months around it;
``totalCost`` carries a share of the monthly base fee.
"""

from datetime import UTC, datetime
from unittest.mock import AsyncMock, MagicMock

import pytest
from home_monitoring.services.tibber.collection import collect_last_day_data

TS = datetime(2026, 12, 29, 1, 5, tzinfo=UTC)
MONDAY = {"totalCost": 1.61, "cost": 1.24, "consumption": 5.085}


def make_home(daily: object) -> MagicMock:
    home = MagicMock()
    home.get_historic_data = AsyncMock(side_effect=[daily, []])
    return home


def costs_of(measurements: list) -> list:
    return [m for m in measurements if m.measurement == "electricity_costs_euro"]


@pytest.mark.asyncio
async def test_day_cost_is_the_cost_without_the_base_fee() -> None:
    costs = costs_of(await collect_last_day_data(make_home([MONDAY]), TS))

    assert [c.tags for c in costs] == [{"period": "last_day"}]
    assert costs[0].fields["cost"] == pytest.approx(1.24)


@pytest.mark.asyncio
async def test_day_with_only_total_cost_is_skipped_rather_than_mixed() -> None:
    home = make_home([{**MONDAY, "cost": None}])

    assert await collect_last_day_data(home, TS) == []


@pytest.mark.asyncio
async def test_empty_day_history_yields_nothing() -> None:
    assert await collect_last_day_data(make_home([]), TS) == []
