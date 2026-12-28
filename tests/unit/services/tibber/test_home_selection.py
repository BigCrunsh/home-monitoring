"""Which Tibber home the collector reads.

The library's active homes are those whose contract status is "running". Tibber
sets a cancelled contract to "ended" as soon as the end date is known, weeks
before the last day of delivery (2026-12-28: ended, valid to 2027-01-10), and
keeps serving prices until then.
"""

from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from home_monitoring.config import Settings
from home_monitoring.services.tibber import TibberService
from home_monitoring.services.tibber.service import select_home


def make_connection(active: list[object], every: list[object]) -> AsyncMock:
    connection = AsyncMock()
    connection.get_homes = MagicMock(
        side_effect=lambda only_active=True: active if only_active else every
    )
    return connection


def test_the_home_with_a_running_contract_is_read() -> None:
    old, current = MagicMock(), MagicMock()

    assert select_home(make_connection([current], [old, current])) is current


def test_a_cancelled_contract_is_still_read() -> None:
    home = MagicMock()

    assert select_home(make_connection([], [home])) is home


def test_an_account_without_any_home_has_nothing_to_read() -> None:
    assert select_home(make_connection([], [])) is None


@pytest.mark.asyncio
async def test_collecting_from_a_cancelled_contract_reads_the_home(
    mock_influxdb: AsyncMock, mock_settings: Settings
) -> None:
    home = MagicMock()
    home.update_info = AsyncMock(side_effect=RuntimeError("stop after selection"))
    connection = make_connection([], [home])
    with patch("tibber.Tibber", return_value=connection):
        service = TibberService(settings=mock_settings, repository=mock_influxdb)

        with pytest.raises(Exception, match="Tibber API request failed"):
            await service.collect_and_store()

    home.update_info.assert_awaited_once()


@pytest.mark.asyncio
async def test_collecting_without_any_home_writes_nothing(
    mock_influxdb: AsyncMock, mock_settings: Settings
) -> None:
    with patch("tibber.Tibber", return_value=make_connection([], [])):
        service = TibberService(settings=mock_settings, repository=mock_influxdb)

        await service.collect_and_store()

    mock_influxdb.write_measurements.assert_not_called()
