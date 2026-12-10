"""Unit tests for Netatmo mapper."""

from datetime import UTC, datetime

from home_monitoring.core.mappers.netatmo import NetatmoMapper

EXPECTED_TOTAL_POINTS = 7
EXPECTED_BASE_POINTS = 5
EXPECTED_MODULE_POINTS = 2


def test_to_measurements_success() -> None:
    """Test successful mapping of valid data."""
    # Arrange
    timestamp = datetime.now(UTC)
    devices = [
        {
            "_id": "test-device",
            "module_name": "Test Device",
            "type": "NAMain",
            "dashboard_data": {
                "Temperature": 20.5,
                "Humidity": 50,
                "CO2": 800,
                "Pressure": 1015.2,
                "Noise": 45,
            },
            "modules": [
                {
                    "_id": "test-module",
                    "module_name": "Test Module",
                    "type": "NAModule1",
                    "dashboard_data": {
                        "Temperature": 18.5,
                        "Humidity": 55,
                    },
                }
            ],
        }
    ]

    # Act
    points = NetatmoMapper.to_measurements(timestamp, devices)

    # Assert
    assert len(points) == EXPECTED_TOTAL_POINTS

    # Split points by module_name for easier assertions
    base_points = [p for p in points if p.tags["module_name"] == "Test Device"]
    module_points = [p for p in points if p.tags["module_name"] == "Test Module"]

    assert len(base_points) == EXPECTED_BASE_POINTS
    assert len(module_points) == EXPECTED_MODULE_POINTS

    base_by_measurement = {p.measurement: p for p in base_points}
    module_by_measurement = {p.measurement: p for p in module_points}

    # Base station metrics
    temp_base = base_by_measurement["weather_temperature_celsius"]
    assert temp_base.tags == {
        "module_name": "Test Device",
        "device_id": "test-device",
        "type": "NAMain",
    }
    assert temp_base.timestamp == timestamp
    assert temp_base.fields == {"Temperature": 20.5}

    humidity_base = base_by_measurement["weather_humidity_percentage"]
    assert humidity_base.tags == {
        "module_name": "Test Device",
        "device_id": "test-device",
        "type": "NAMain",
    }
    assert humidity_base.timestamp == timestamp
    assert humidity_base.fields == {"Humidity": 50.0}

    co2_base = base_by_measurement["weather_co2_ppm"]
    assert co2_base.tags == {
        "module_name": "Test Device",
        "device_id": "test-device",
        "type": "NAMain",
    }
    assert co2_base.timestamp == timestamp
    assert co2_base.fields == {"CO2": 800.0}

    pressure_base = base_by_measurement["weather_pressure_mbar"]
    assert pressure_base.tags == {
        "module_name": "Test Device",
        "device_id": "test-device",
        "type": "NAMain",
    }
    assert pressure_base.timestamp == timestamp
    assert pressure_base.fields == {"Pressure": 1015.2}

    noise_base = base_by_measurement["weather_noise_db"]
    assert noise_base.tags == {
        "module_name": "Test Device",
        "device_id": "test-device",
        "type": "NAMain",
    }
    assert noise_base.timestamp == timestamp
    assert noise_base.fields == {"Noise": 45.0}

    # Module metrics
    temp_module = module_by_measurement["weather_temperature_celsius"]
    assert temp_module.tags == {
        "module_name": "Test Module",
        "device_id": "test-module",
        "type": "NAModule1",
    }
    assert temp_module.timestamp == timestamp
    assert temp_module.fields == {"Temperature": 18.5}

    humidity_module = module_by_measurement["weather_humidity_percentage"]
    assert humidity_module.tags == {
        "module_name": "Test Module",
        "device_id": "test-module",
        "type": "NAModule1",
    }
    assert humidity_module.timestamp == timestamp
    assert humidity_module.fields == {"Humidity": 55.0}


def test_to_measurements_missing_data() -> None:
    """Test handling of missing data."""
    # Arrange
    timestamp = datetime.now(UTC)
    devices = [
        {
            "_id": "test-device",
            "module_name": "Test Device",
            "type": "NAMain",
            # Missing dashboard_data
            "modules": [
                {
                    "_id": "test-module",
                    "module_name": "Test Module",
                    "type": "NAModule1",
                    # Missing dashboard_data
                }
            ],
        }
    ]

    # Act
    points = NetatmoMapper.to_measurements(timestamp, devices)

    # Assert
    assert len(points) == 0


def test_to_measurements_invalid_data() -> None:
    """Test handling of invalid data."""
    # Arrange
    timestamp = datetime.now(UTC)
    devices = [
        {
            # Missing required fields
            "dashboard_data": {
                "Temperature": "invalid",  # Invalid type
                "Humidity": None,  # Invalid value
            },
        }
    ]

    # Act
    points = NetatmoMapper.to_measurements(timestamp, devices)

    # Assert
    assert len(points) == 0


# Netatmo can deliver a module without a name (from 2025-12-30 on, the rain
# gauge); the mapper dropped such modules, so no rain value was stored for
# almost a year.
def _station_with_module(module: dict[str, object]) -> list[dict[str, object]]:
    return [
        {
            "_id": "station",
            "module_name": "Station",
            "type": "NAMain",
            "modules": [module],
        }
    ]


def test_to_measurements_unnamed_module_is_named_after_its_type() -> None:
    """A module without a name is stored under its type's name."""
    # Arrange
    timestamp = datetime.now(UTC)
    devices = _station_with_module(
        {"_id": "rain-1", "type": "NAModule3", "dashboard_data": {"Rain": 0.4}}
    )

    # Act
    points = NetatmoMapper.to_measurements(timestamp, devices)

    # Assert
    assert len(points) == 1
    assert points[0].measurement == "weather_rain_mm"
    assert points[0].tags == {
        "module_name": "Regenmesser",
        "device_id": "rain-1",
        "type": "NAModule3",
    }
    assert points[0].fields == {"Rain": 0.4}


def test_to_measurements_module_with_empty_name_is_named_after_its_type() -> None:
    """An empty name counts as no name."""
    # Arrange
    timestamp = datetime.now(UTC)
    devices = _station_with_module(
        {
            "_id": "wind-1",
            "module_name": "",
            "type": "NAModule2",
            "dashboard_data": {"WindStrength": 7},
        }
    )

    # Act
    points = NetatmoMapper.to_measurements(timestamp, devices)

    # Assert
    assert [p.tags["module_name"] for p in points] == ["Windmesser"]


def test_to_measurements_unnamed_module_of_unknown_type_uses_its_id() -> None:
    """Without a name and a known type, the module id is the name."""
    # Arrange
    timestamp = datetime.now(UTC)
    devices = _station_with_module(
        {"_id": "odd-1", "type": "NAModuleX", "dashboard_data": {"Temperature": 3.0}}
    )

    # Act
    points = NetatmoMapper.to_measurements(timestamp, devices)

    # Assert
    assert [p.tags["module_name"] for p in points] == ["odd-1"]


def test_to_measurements_module_without_id_or_type_is_still_skipped() -> None:
    """Id and type stay required: without them a point cannot be told apart."""
    # Arrange
    timestamp = datetime.now(UTC)
    devices = [
        {
            "_id": "station",
            "module_name": "Station",
            "type": "NAMain",
            "modules": [
                {"type": "NAModule3", "dashboard_data": {"Rain": 1.0}},
                {"_id": "rain-2", "dashboard_data": {"Rain": 1.0}},
            ],
        }
    ]

    # Act
    points = NetatmoMapper.to_measurements(timestamp, devices)

    # Assert
    assert points == []
