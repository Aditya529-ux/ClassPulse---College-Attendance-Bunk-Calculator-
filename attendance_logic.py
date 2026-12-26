"""Core attendance calculation and validation logic for ClassPulse."""

from __future__ import annotations

import math
from typing import Any

WARNING_BUFFER_PERCENT = 5.0
FLOAT_TOLERANCE = 1e-9


class ValidationError(ValueError):
    """Raised when attendance calculation inputs fail validation."""


def _parse_non_negative_int(value: Any, field_name: str) -> int:
    """Validate and parse an integer >= 0 (rejecting booleans and floats)."""
    if isinstance(value, bool):
        raise ValidationError(f"{field_name} must be a whole number, not a boolean.")
    if isinstance(value, int):
        parsed = value
    elif isinstance(value, float):
        if not math.isfinite(value) or not value.is_integer():
            raise ValidationError(f"{field_name} must be a whole number.")
        parsed = int(value)
    elif isinstance(value, str) and value.strip() != "":
        try:
            numeric = float(value.strip())
        except ValueError as exc:
            raise ValidationError(f"{field_name} must be a valid whole number.") from exc
        if not math.isfinite(numeric) or not numeric.is_integer():
            raise ValidationError(f"{field_name} must be a whole number.")
        parsed = int(numeric)
    else:
        raise ValidationError(f"{field_name} is required and must be a whole number.")

    if parsed < 0:
        raise ValidationError(f"{field_name} cannot be negative.")
    return parsed


def _parse_required_percentage(value: Any) -> float:
    """Validate and parse the required attendance percentage (0 < p <= 100)."""
    if value is None or (isinstance(value, str) and value.strip() == ""):
        return 75.0
    if isinstance(value, bool):
        raise ValidationError("Required attendance percentage must be a valid number.")
    try:
        parsed = float(value)
    except (TypeError, ValueError) as exc:
        raise ValidationError("Required attendance percentage must be a valid number.") from exc

    if not math.isfinite(parsed):
        raise ValidationError("Required attendance percentage must be a finite number.")
    if parsed <= 0 or parsed > 100:
        raise ValidationError(
            "Required attendance percentage must be greater than 0% and at most 100%."
        )
    return round(parsed, 2)


def determine_status(current_percentage: float, required_percentage: float) -> dict[str, str]:
    """Determine attendance status (SAFE, WARNING, CRITICAL) with clear reasoning."""
    margin = round(current_percentage - required_percentage, 2)
    if current_percentage + FLOAT_TOLERANCE < required_percentage:
        return {
            "status": "CRITICAL",
            "status_label": "Critical",
            "status_reason": (
                f"Attendance is {abs(margin):.2f}% below the {required_percentage:.2f}% requirement."
            ),
        }

    if current_percentage >= 100.0 - FLOAT_TOLERANCE or (
        current_percentage + FLOAT_TOLERANCE >= required_percentage + WARNING_BUFFER_PERCENT
    ):
        return {
            "status": "SAFE",
            "status_label": "Safe",
            "status_reason": (
                "Perfect 100% attendance meets the requirement."
                if current_percentage >= 100.0 - FLOAT_TOLERANCE
                else f"Attendance is {margin:.2f}% above the {required_percentage:.2f}% requirement (5%+ safety buffer)."
            ),
        }

    return {
        "status": "WARNING",
        "status_label": "Warning",
        "status_reason": (
            f"Attendance meets the requirement but is within {WARNING_BUFFER_PERCENT:.0f}% of the {required_percentage:.2f}% threshold."
        ),
    }


def calculate_attendance(
    attended: Any,
    total_conducted: Any,
    required_percentage: Any = 75.0,
    subject_name: str = "Subject",
    planned_attended: Any = 0,
    planned_missed: Any = 0,
) -> dict[str, Any]:
    """Validate inputs and compute attendance metrics, safe bunks, target recovery, and projections."""
    attended_int = _parse_non_negative_int(attended, "Classes attended")
    total_int = _parse_non_negative_int(total_conducted, "Total classes conducted")
    planned_att_int = _parse_non_negative_int(planned_attended, "Planned classes to attend")
    planned_miss_int = _parse_non_negative_int(planned_missed, "Planned classes to miss")
    req_pct = _parse_required_percentage(required_percentage)

    if total_int <= 0:
        raise ValidationError("Total classes conducted must be greater than zero.")
    if attended_int > total_int:
        raise ValidationError("Classes attended cannot exceed total classes conducted.")

    clean_subject = (subject_name or "Subject").strip() if isinstance(subject_name, str) else "Subject"
    if not clean_subject:
        clean_subject = "Subject"

    current_raw = (attended_int / total_int) * 100.0
    current_pct = round(current_raw, 2)

    # Safe bunks formula: floor((attended * 100 / required_percentage) - total_conducted)
    bunk_raw = (attended_int * 100.0 / req_pct) - total_int
    safe_bunks = max(0, math.floor(round(bunk_raw, 9)))

    # Classes needed to reach target
    classes_needed_possible = True
    classes_needed: int | None = 0
    if current_raw + FLOAT_TOLERANCE >= req_pct:
        classes_needed = 0
        classes_needed_message = "You're already meeting your attendance requirement."
    elif req_pct >= 100.0 - FLOAT_TOLERANCE:
        classes_needed = None
        classes_needed_possible = False
        classes_needed_message = (
            "A student below 100% cannot reach exactly 100% by attending a finite number of additional classes."
        )
    else:
        needed_raw = (req_pct * total_int - 100.0 * attended_int) / (100.0 - req_pct)
        classes_needed = max(0, math.ceil(round(needed_raw, 9)))
        classes_needed_message = (
            f"Attend {classes_needed} consecutive {'class' if classes_needed == 1 else 'classes'} to reach {req_pct:.2f}%."
        )

    status_info = determine_status(current_raw, req_pct)

    # Interactive projection calculation
    projected_attended = attended_int + planned_att_int
    projected_total = total_int + planned_att_int + planned_miss_int
    projected_raw = (projected_attended / projected_total) * 100.0
    projected_pct = round(projected_raw, 2)
    projected_meets_target = projected_raw + FLOAT_TOLERANCE >= req_pct
    projected_status_info = determine_status(projected_raw, req_pct)

    return {
        "subject_name": clean_subject,
        "attended": attended_int,
        "total_conducted": total_int,
        "required_percentage": req_pct,
        "current_percentage": current_pct,
        "safe_bunks": safe_bunks,
        "classes_needed": classes_needed,
        "classes_needed_possible": classes_needed_possible,
        "classes_needed_message": classes_needed_message,
        "status": status_info["status"],
        "status_label": status_info["status_label"],
        "status_reason": status_info["status_reason"],
        "margin_percentage": round(current_raw - req_pct, 2),
        "planned_attended": planned_att_int,
        "planned_missed": planned_miss_int,
        "projected_attended": projected_attended,
        "projected_total": projected_total,
        "projected_percentage": projected_pct,
        "projected_meets_target": projected_meets_target,
        "projected_status": projected_status_info["status"],
        "projected_status_label": projected_status_info["status_label"],
    }
