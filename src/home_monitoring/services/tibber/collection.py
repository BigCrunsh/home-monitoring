"""Tibber data collection functions for all simple periods.

This module contains all simple data collection functions that make
direct API calls without complex aggregation logic.
"""

from datetime import UTC, datetime
from typing import Any

import structlog
from home_monitoring.core.mappers.tibber import TibberMapper
from home_monitoring.models.base import Measurement

logger = structlog.get_logger()

# Rank thresholds for price level classification
RANK_VERY_CHEAP_THRESHOLD = 0.1
RANK_CHEAP_THRESHOLD = 0.35
RANK_NORMAL_THRESHOLD = 0.65
RANK_EXPENSIVE_THRESHOLD = 0.85


PRICE_FORECAST_MEASUREMENT = "electricity_price_forecast_euro"
DECEMBER = 12


async def collect_price_forecast_data(home: Any) -> list[Measurement]:
    """Collect the hourly day-ahead price curve (today + tomorrow when published).

    Each forecast hour is stored at its own (possibly future) timestamp in a
    dedicated measurement, so "latest price" queries on
    ``electricity_prices_euro`` keep returning the current price. Rows for the
    same hour are overwritten on every run.

    Args:
        home: Tibber home object

    Returns:
        List of forecast measurements (empty on failure)
    """
    measurements: list[Measurement] = []

    try:
        await home.update_info_and_price_info()
        price_total = home.price_total or {}
        for ts_str, total in price_total.items():
            if total is None:
                continue
            measurements.append(
                Measurement(
                    timestamp=datetime.fromisoformat(ts_str),
                    measurement=PRICE_FORECAST_MEASUREMENT,
                    tags={},
                    fields={"total": float(total)},
                )
            )
        logger.debug("price_forecast_collected", hours=len(measurements))
    except Exception as e:
        logger.error(
            "failed_to_get_price_forecast",
            error=str(e),
            error_type=type(e).__name__,
        )

    return measurements


async def collect_price_data(
    home: Any, summary_timestamp: datetime
) -> list[Measurement]:
    """Collect current electricity price data.

    Args:
        home: Tibber home object
        summary_timestamp: Timestamp for measurements

    Returns:
        List of price measurements
    """
    measurements: list[Measurement] = []

    try:
        total, _, rank = home.current_price_data()

        # Validate that we have actual price data
        if total is None:
            logger.error(
                "price_data_missing",
                message="current_price_data returned None for total price",
            )
            return measurements

        # Convert rank to level string for mapper
        # Rank is 0.0-1.0, map it back to level strings
        if rank <= RANK_VERY_CHEAP_THRESHOLD:
            level = "VERY_CHEAP"
        elif rank <= RANK_CHEAP_THRESHOLD:
            level = "CHEAP"
        elif rank <= RANK_NORMAL_THRESHOLD:
            level = "NORMAL"
        elif rank <= RANK_EXPENSIVE_THRESHOLD:
            level = "EXPENSIVE"
        else:
            level = "VERY_EXPENSIVE"

        measurements.extend(
            TibberMapper.to_measurements(
                summary_timestamp,
                {"total": total, "level": level},
            )
        )
    except Exception as e:
        logger.error(
            "failed_to_get_price_data",
            error=str(e),
            error_type=type(e).__name__,
        )

    return measurements


async def collect_last_hour_data(
    home: Any, summary_timestamp: datetime
) -> list[Measurement]:
    """Collect last completed hour consumption data.

    Args:
        home: Tibber home object
        summary_timestamp: Timestamp for measurements

    Returns:
        List of measurements for last hour
    """
    measurements: list[Measurement] = []

    try:
        hourly_data = await home.get_historic_data(n_data=1, resolution="HOURLY")
        hourly_production = await home.get_historic_data(
            n_data=1, resolution="HOURLY", production=True
        )

        if hourly_data:
            node = hourly_data[0]
            cost = node.get("totalCost")
            consumption = node.get("consumption")

            if cost is None or consumption is None:
                logger.debug(
                    "last_hour_data_missing",
                    has_cost=cost is not None,
                    has_consumption=consumption is not None,
                )
            else:
                production = 0.0
                if hourly_production:
                    prod_node = hourly_production[0]
                    prod_value = prod_node.get("production")
                    if prod_value is not None:
                        production = prod_value

                logger.debug(
                    "last_hour_production_raw",
                    production_list=hourly_production,
                    has_data=bool(hourly_production),
                )

                grid_consumption = max(0.0, consumption - production)
                self_consumption = min(consumption, production)

                logger.debug(
                    "last_hour_data",
                    cost=cost,
                    consumption=consumption,
                    production=production,
                    grid_consumption=grid_consumption,
                    self_consumption=self_consumption,
                )

                measurements.extend(
                    TibberMapper.to_measurements(
                        summary_timestamp,
                        {"cost": cost, "period": "last_hour"},
                    )
                )
                measurements.extend(
                    TibberMapper.to_measurements(
                        summary_timestamp,
                        {"consumption": consumption, "period": "last_hour"},
                    )
                )
                measurements.extend(
                    TibberMapper.to_measurements(
                        summary_timestamp,
                        {
                            "consumption": grid_consumption,
                            "period": "last_hour",
                            "source": "grid",
                        },
                    )
                )
                if production > 0:
                    measurements.extend(
                        TibberMapper.to_measurements(
                            summary_timestamp,
                            {
                                "consumption": production,
                                "period": "last_hour",
                                "source": "solar",
                            },
                        )
                    )
    except Exception as e:
        logger.warning("failed_to_get_last_hour_data", error=str(e))

    return measurements


async def collect_last_day_data(
    home: Any, summary_timestamp: datetime
) -> list[Measurement]:
    """Collect last completed day (yesterday) consumption data.

    Args:
        home: Tibber home object
        summary_timestamp: Timestamp for measurements

    Returns:
        List of measurements for last day
    """
    measurements: list[Measurement] = []

    try:
        daily_data = await home.get_historic_data(n_data=1, resolution="DAILY")
        daily_production = await home.get_historic_data(
            n_data=1, resolution="DAILY", production=True
        )

        if daily_data:
            node = daily_data[0]
            # ``cost`` (without the base fee), as for the months it is shown beside
            cost = node.get("cost")
            consumption = node.get("consumption")

            if cost is None or consumption is None:
                logger.debug(
                    "last_day_data_missing",
                    has_cost=cost is not None,
                    has_consumption=consumption is not None,
                )
            else:
                production = 0.0
                if daily_production:
                    prod_node = daily_production[0]
                    prod_value = prod_node.get("production")
                    if prod_value is not None:
                        production = prod_value

                grid_consumption = max(0.0, consumption - production)

                measurements.extend(
                    TibberMapper.to_measurements(
                        summary_timestamp,
                        {"cost": cost, "period": "last_day"},
                    )
                )
                measurements.extend(
                    TibberMapper.to_measurements(
                        summary_timestamp,
                        {"consumption": consumption, "period": "last_day"},
                    )
                )
                measurements.extend(
                    TibberMapper.to_measurements(
                        summary_timestamp,
                        {
                            "consumption": grid_consumption,
                            "period": "last_day",
                            "source": "grid",
                        },
                    )
                )
                if production > 0:
                    measurements.extend(
                        TibberMapper.to_measurements(
                            summary_timestamp,
                            {
                                "consumption": production,
                                "period": "last_day",
                                "source": "solar",
                            },
                        )
                    )
    except Exception as e:
        logger.warning("failed_to_get_last_day_data", error=str(e))

    return measurements


async def collect_this_hour_data(
    home: Any, summary_timestamp: datetime
) -> list[Measurement]:
    """Collect current incomplete hour consumption data.

    Args:
        home: Tibber home object
        summary_timestamp: Timestamp for measurements

    Returns:
        List of measurements for this hour
    """
    measurements: list[Measurement] = []

    try:
        this_hour_data = await home.get_historic_data(n_data=1, resolution="HOURLY")
        this_hour_production = await home.get_historic_data(
            n_data=1, resolution="HOURLY", production=True
        )

        if this_hour_data:
            node = this_hour_data[0]
            cost = node.get("totalCost")
            consumption = node.get("consumption")

            if cost is not None and consumption is not None:
                production = 0.0
                if this_hour_production:
                    prod_node = this_hour_production[0]
                    prod_value = prod_node.get("production")
                    if prod_value is not None:
                        production = prod_value

                grid_consumption = max(0.0, consumption - production)

                measurements.extend(
                    TibberMapper.to_measurements(
                        summary_timestamp,
                        {"cost": cost, "period": "this_hour"},
                    )
                )
                measurements.extend(
                    TibberMapper.to_measurements(
                        summary_timestamp,
                        {"consumption": consumption, "period": "this_hour"},
                    )
                )
                measurements.extend(
                    TibberMapper.to_measurements(
                        summary_timestamp,
                        {
                            "consumption": grid_consumption,
                            "period": "this_hour",
                            "source": "grid",
                        },
                    )
                )
                if production > 0:
                    measurements.extend(
                        TibberMapper.to_measurements(
                            summary_timestamp,
                            {
                                "consumption": production,
                                "period": "this_hour",
                                "source": "solar",
                            },
                        )
                    )
    except Exception as e:
        logger.warning("failed_to_get_this_hour_data", error=str(e))

    return measurements


async def collect_last_month_data(
    home: Any, summary_timestamp: datetime
) -> list[Measurement]:
    """Collect last completed month consumption data.

    Args:
        home: Tibber home object
        summary_timestamp: Timestamp for measurements

    Returns:
        List of measurements for last month
    """
    measurements: list[Measurement] = []

    try:
        monthly_data = await home.get_historic_data(n_data=1, resolution="MONTHLY")
        monthly_production = await home.get_historic_data(
            n_data=1, resolution="MONTHLY", production=True
        )

        if monthly_data:
            node = monthly_data[0]
            # ``cost`` (energy, ex-tax) like this_month and last_year — ``totalCost``
            # made the previous month ~20 % dearer than the month it is compared with.
            cost = node.get("cost")
            consumption = node.get("consumption")

            if cost is None or consumption is None:
                logger.debug(
                    "last_month_data_missing",
                    has_cost=cost is not None,
                    has_consumption=consumption is not None,
                )
            else:
                production = 0.0
                if monthly_production:
                    prod_node = monthly_production[0]
                    prod_value = prod_node.get("production")
                    if prod_value is not None:
                        production = prod_value

                grid_consumption = max(0.0, consumption - production)

                measurements.extend(
                    TibberMapper.to_measurements(
                        summary_timestamp,
                        {"cost": cost, "period": "last_month"},
                    )
                )
                measurements.extend(
                    TibberMapper.to_measurements(
                        summary_timestamp,
                        {"consumption": consumption, "period": "last_month"},
                    )
                )
                measurements.extend(
                    TibberMapper.to_measurements(
                        summary_timestamp,
                        {
                            "consumption": grid_consumption,
                            "period": "last_month",
                            "source": "grid",
                        },
                    )
                )
                if production > 0:
                    measurements.extend(
                        TibberMapper.to_measurements(
                            summary_timestamp,
                            {
                                "consumption": production,
                                "period": "last_month",
                                "source": "solar",
                            },
                        )
                    )
    except Exception as e:
        logger.warning("failed_to_get_last_month_data", error=str(e))

    return measurements


def _following_month_start(node_from: str) -> datetime | None:
    try:
        start = datetime.fromisoformat(node_from)
    except (TypeError, ValueError):
        return None
    if start.month == DECEMBER:
        return datetime(start.year + 1, 1, 1, tzinfo=UTC)
    return datetime(start.year, start.month + 1, 1, tzinfo=UTC)


async def collect_monthly_history(
    home: Any, months: int, now: datetime
) -> list[Measurement]:
    """Collect completed months as last_month points for a one-off backfill.

    Each month is stored at 00:00 UTC on the first day of the following month —
    the window the Energie tab reads a month's last_month value from — so a month
    can be compared with the same month a year earlier.

    Args:
        home: Tibber home object
        months: How many months of history to request
        now: Current time; months not yet completed are left out

    Returns:
        Measurements for every completed month with an ex-tax cost
    """
    try:
        monthly_data = await home.get_historic_data(n_data=months, resolution="MONTHLY")
        monthly_production = await home.get_historic_data(
            n_data=months, resolution="MONTHLY", production=True
        )
    except Exception as e:
        logger.warning("failed_to_get_month_history", error=str(e))
        return []

    production_by_month = {
        node.get("from"): node.get("production") or 0.0
        for node in monthly_production or []
    }
    measurements: list[Measurement] = []
    for node in monthly_data or []:
        stored_at = _following_month_start(node.get("from"))
        cost, consumption = node.get("cost"), node.get("consumption")
        if stored_at is None or stored_at > now or cost is None or consumption is None:
            continue
        production = production_by_month.get(node.get("from"), 0.0)
        grid_consumption = max(0.0, consumption - production)
        rows: list[dict[str, Any]] = [
            {"cost": cost, "period": "last_month"},
            {"consumption": consumption, "period": "last_month"},
            {"consumption": grid_consumption, "period": "last_month", "source": "grid"},
        ]
        if production > 0:
            rows.append(
                {"consumption": production, "period": "last_month", "source": "solar"}
            )
        for row in rows:
            measurements.extend(TibberMapper.to_measurements(stored_at, row))
    return measurements


async def collect_last_year_data(
    home: Any, summary_timestamp: datetime
) -> list[Measurement]:
    """Collect last completed year consumption data.

    Args:
        home: Tibber home object
        summary_timestamp: Timestamp for measurements

    Returns:
        List of measurements for last year
    """
    measurements: list[Measurement] = []

    try:
        last_year_data = await home.get_historic_data(n_data=2, resolution="ANNUAL")
        last_year_production = await home.get_historic_data(
            n_data=2, resolution="ANNUAL", production=True
        )

        # Tibber's ANNUAL history returns only *completed* calendar years
        # (the current partial year is computed separately as this_year), so a
        # home with a single completed year gets exactly one node. The most
        # recent completed year — i.e. last_year — is always the last element.
        if last_year_data:
            node = last_year_data[-1]
            # Use ``cost`` (energy, ex-tax), not ``totalCost``: this_year is
            # built from MONTHLY ``cost`` fields, so this keeps the year-over-
            # year comparison apples-to-apples.
            cost = node.get("cost")
            consumption = node.get("consumption")

            if cost is None or consumption is None:
                logger.debug(
                    "last_year_data_missing",
                    has_cost=cost is not None,
                    has_consumption=consumption is not None,
                )
            else:
                production = 0.0
                if last_year_production:
                    prod_node = last_year_production[-1]
                    prod_value = prod_node.get("production")
                    if prod_value is not None:
                        production = prod_value

                grid_consumption = max(0.0, consumption - production)

                measurements.extend(
                    TibberMapper.to_measurements(
                        summary_timestamp,
                        {"cost": cost, "period": "last_year"},
                    )
                )
                measurements.extend(
                    TibberMapper.to_measurements(
                        summary_timestamp,
                        {"consumption": consumption, "period": "last_year"},
                    )
                )
                measurements.extend(
                    TibberMapper.to_measurements(
                        summary_timestamp,
                        {
                            "consumption": grid_consumption,
                            "period": "last_year",
                            "source": "grid",
                        },
                    )
                )
                if production > 0:
                    measurements.extend(
                        TibberMapper.to_measurements(
                            summary_timestamp,
                            {
                                "consumption": production,
                                "period": "last_year",
                                "source": "solar",
                            },
                        )
                    )
    except Exception as e:
        logger.warning("failed_to_get_last_year_data", error=str(e))

    return measurements
