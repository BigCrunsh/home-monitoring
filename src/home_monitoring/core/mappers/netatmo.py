"""Netatmo data mapping utilities."""

from collections.abc import Mapping, Sequence
from datetime import datetime
from typing import Any, ClassVar

from home_monitoring.core.mappers.base import BaseMapper
from home_monitoring.models.base import Measurement


class NetatmoMapper(BaseMapper):
    """Mapper for Netatmo weather station data to InfluxDB measurements."""

    # Mapping from dashboard data fields to measurement names and units
    FIELD_MAPPING: ClassVar[dict[str, tuple[str, str]]] = {
        "Temperature": ("weather_temperature_celsius", "Temperature"),
        "Humidity": ("weather_humidity_percentage", "Humidity"),
        "CO2": ("weather_co2_ppm", "CO2"),
        "Noise": ("weather_noise_db", "Noise"),
        "Pressure": ("weather_pressure_mbar", "Pressure"),
        "Rain": ("weather_rain_mm", "Rain"),
        "WindStrength": ("weather_windstrength_kph", "WindStrength"),
        "WindAngle": ("weather_windangle_angles", "WindAngle"),
        "GustStrength": ("weather_guststrength_kph", "GustStrength"),
        "GustAngle": ("weather_gustangle_angles", "GustAngle"),
    }

    # Netatmo may deliver a module without a name (the rain gauge from 2025-12-30
    # on); it is then stored under its type's name, which keeps the series the
    # module was named into before
    TYPE_NAMES: ClassVar[dict[str, str]] = {
        "NAMain": "Basisstation",
        "NAModule1": "Außenmodul",
        "NAModule2": "Windmesser",
        "NAModule3": "Regenmesser",
        "NAModule4": "Innenmodul",
    }

    @staticmethod
    def to_measurements(
        timestamp: datetime,
        devices: Sequence[Mapping[str, Any]],
    ) -> list[Measurement]:
        """Map Netatmo weather station data to InfluxDB measurements.

        Creates separate measurements for each sensor type (temperature,
        humidity, pressure, rain, wind, etc.) using the mapping defined in
        :data:`FIELD_MAPPING`.

        Args:
            timestamp: Measurement timestamp applied to all created points.
            devices: Sequence of Netatmo device mappings as returned by the
                Netatmo API. Each device is expected to provide:

                * base keys: ``"_id"``, ``"type"``, ``"module_name"``;
                * optional ``"dashboard_data"`` mapping with numeric sensor
                  values;
                * optional ``"modules"`` list containing additional module
                  dicts with the same shape.

        Returns:
            List of InfluxDB :class:`Measurement` instances for all recognised
            sensor fields.
        """
        measurements = []

        for device in devices:
            # Process base station data
            measurements.extend(NetatmoMapper._process_device_data(device, timestamp))

            # Process module data
            for module in device.get("modules", []):
                measurements.extend(
                    NetatmoMapper._process_device_data(module, timestamp)
                )

        return measurements

    @staticmethod
    def _process_device_data(
        device: Mapping[str, Any], timestamp: datetime
    ) -> list[Measurement]:
        """Process individual device/module data into measurements."""
        measurements: list[Measurement] = []

        if "_id" not in device or "type" not in device:
            return measurements
        module_name = NetatmoMapper._module_name(device)

        # Process dashboard data (sensor readings)
        if "dashboard_data" in device:
            dashboard_data = device["dashboard_data"]

            for field_name, value in dashboard_data.items():
                if not isinstance(value, int | float):
                    continue

                if field_name in NetatmoMapper.FIELD_MAPPING:
                    measurement_name, field_key = NetatmoMapper.FIELD_MAPPING[
                        field_name
                    ]
                    measurements.append(
                        Measurement(
                            measurement=measurement_name,
                            tags={
                                "module_name": module_name,
                                "device_id": device["_id"],
                                "type": device["type"],
                            },
                            timestamp=timestamp,
                            fields={field_key: float(value)},
                        )
                    )

        # Process battery data if available
        if "battery_percent" in device:
            measurements.append(
                Measurement(
                    measurement="weather_system_battery_percentage",
                    tags={
                        "module_name": module_name,
                        "device_id": device["_id"],
                        "type": device["type"],
                    },
                    timestamp=timestamp,
                    fields={"Battery": float(device["battery_percent"])},
                )
            )

        return measurements

    @staticmethod
    def _module_name(device: Mapping[str, Any]) -> str:
        """The module's own name, else its type's name, else its id."""
        name = device.get("module_name")
        if name:
            return str(name)
        return NetatmoMapper.TYPE_NAMES.get(device["type"], str(device["_id"]))
