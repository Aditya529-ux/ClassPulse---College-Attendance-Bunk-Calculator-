"""Unit and API tests for ClassPulse attendance calculations and endpoints."""

from __future__ import annotations

import pytest

from app import app
from attendance_logic import ValidationError, calculate_attendance


class TestAttendanceCalculations:
    """Verify mathematical accuracy and validation rules."""

    def test_exact_75_percent_60_of_80(self) -> None:
        result = calculate_attendance(attended=60, total_conducted=80, required_percentage=75)
        assert result["current_percentage"] == 75.0
        assert result["safe_bunks"] == 0
        assert result["classes_needed"] == 0
        assert result["classes_needed_possible"] is True
        assert result["classes_needed_message"] == "You're already meeting your attendance requirement."
        assert result["status"] == "WARNING"

    def test_below_required_40_of_60(self) -> None:
        result = calculate_attendance(attended=40, total_conducted=60, required_percentage=75)
        assert result["current_percentage"] == 66.67
        assert result["safe_bunks"] == 0
        assert result["classes_needed"] == 20
        assert result["classes_needed_possible"] is True
        assert result["status"] == "CRITICAL"

    def test_comfortably_above_threshold_safe_bunks(self) -> None:
        result = calculate_attendance(attended=70, total_conducted=80, required_percentage=75)
        assert result["current_percentage"] == 87.5
        assert result["safe_bunks"] == 13
        assert result["classes_needed"] == 0
        assert result["status"] == "SAFE"

    def test_100_percent_attendance_with_75_target(self) -> None:
        result = calculate_attendance(attended=30, total_conducted=30, required_percentage=75)
        assert result["current_percentage"] == 100.0
        assert result["safe_bunks"] == 10
        assert result["classes_needed"] == 0
        assert result["status"] == "SAFE"

    def test_100_percent_target_when_at_100(self) -> None:
        result = calculate_attendance(attended=20, total_conducted=20, required_percentage=100)
        assert result["current_percentage"] == 100.0
        assert result["safe_bunks"] == 0
        assert result["classes_needed"] == 0
        assert result["classes_needed_possible"] is True
        assert result["status"] == "SAFE"

    def test_100_percent_target_when_below_100(self) -> None:
        result = calculate_attendance(attended=19, total_conducted=20, required_percentage=100)
        assert result["current_percentage"] == 95.0
        assert result["safe_bunks"] == 0
        assert result["classes_needed"] is None
        assert result["classes_needed_possible"] is False
        assert "100%" in result["classes_needed_message"]
        assert result["status"] == "CRITICAL"

    def test_zero_attended_classes(self) -> None:
        result = calculate_attendance(attended=0, total_conducted=10, required_percentage=75)
        assert result["current_percentage"] == 0.0
        assert result["safe_bunks"] == 0
        assert result["classes_needed"] == 30
        assert result["status"] == "CRITICAL"

    def test_custom_threshold_change(self) -> None:
        result = calculate_attendance(attended=68, total_conducted=80, required_percentage=85)
        assert result["current_percentage"] == 85.0
        assert result["safe_bunks"] == 0
        assert result["classes_needed"] == 0
        assert result["status"] == "WARNING"

        higher = calculate_attendance(attended=68, total_conducted=80, required_percentage=90)
        assert higher["classes_needed"] == 40
        assert higher["status"] == "CRITICAL"

    def test_future_projection(self) -> None:
        result = calculate_attendance(
            attended=40,
            total_conducted=60,
            required_percentage=75,
            planned_attended=20,
            planned_missed=0,
        )
        assert result["projected_percentage"] == 75.0
        assert result["projected_meets_target"] is True
        assert result["projected_attended"] == 60
        assert result["projected_total"] == 80

        missed_more = calculate_attendance(
            attended=60,
            total_conducted=80,
            required_percentage=75,
            planned_attended=2,
            planned_missed=4,
        )
        # (60 + 2) / (80 + 2 + 4) = 62 / 86 = 72.09%
        assert missed_more["projected_percentage"] == 72.09
        assert missed_more["projected_meets_target"] is False
        assert missed_more["projected_status"] == "CRITICAL"

    @pytest.mark.parametrize(
        "kwargs",
        [
            {"attended": -1, "total_conducted": 10},
            {"attended": 10, "total_conducted": 0},
            {"attended": 0, "total_conducted": -5},
            {"attended": 12, "total_conducted": 10},
            {"attended": 5, "total_conducted": 10, "required_percentage": 0},
            {"attended": 5, "total_conducted": 10, "required_percentage": -10},
            {"attended": 5, "total_conducted": 10, "required_percentage": 105},
            {"attended": 5.5, "total_conducted": 10},
            {"attended": "abc", "total_conducted": 10},
            {"attended": True, "total_conducted": 10},
            {"attended": 5, "total_conducted": 10, "planned_attended": -1},
            {"attended": 5, "total_conducted": 10, "planned_missed": -2},
        ],
    )
    def test_invalid_inputs_raise_validation_error(self, kwargs: dict) -> None:
        with pytest.raises(ValidationError):
            calculate_attendance(**kwargs)


class TestFlaskAPI:
    """Verify Flask HTTP routes, JSON responses, and error handling."""

    def setup_method(self) -> None:
        app.config["TESTING"] = True
        self.client = app.test_client()

    def test_index_renders(self) -> None:
        response = self.client.get("/")
        assert response.status_code == 200
        assert b"ClassPulse" in response.data

    def test_health_endpoint(self) -> None:
        response = self.client.get("/api/health")
        assert response.status_code == 200
        data = response.get_json()
        assert data["status"] == "ok"
        assert data["service"] == "ClassPulse"

    def test_calculate_endpoint_success(self) -> None:
        response = self.client.post(
            "/api/calculate",
            json={
                "subject_name": "Data Structures",
                "attended": 60,
                "total_conducted": 80,
                "required_percentage": 75,
                "planned_attended": 4,
                "planned_missed": 1,
            },
        )
        assert response.status_code == 200
        data = response.get_json()
        assert data["subject_name"] == "Data Structures"
        assert data["current_percentage"] == 75.0
        assert data["safe_bunks"] == 0
        assert data["projected_percentage"] == 75.29

    def test_calculate_endpoint_invalid_values(self) -> None:
        response = self.client.post(
            "/api/calculate",
            json={"attended": 90, "total_conducted": 80, "required_percentage": 75},
        )
        assert response.status_code == 400
        data = response.get_json()
        assert "error" in data
        assert data["code"] == "VALIDATION_ERROR"

    def test_calculate_endpoint_malformed_json(self) -> None:
        response = self.client.post(
            "/api/calculate",
            data="not-json",
            content_type="application/json",
        )
        assert response.status_code == 400
        data = response.get_json()
        assert data["code"] == "INVALID_JSON"
