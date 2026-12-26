"""Flask web application and JSON API for ClassPulse."""

from __future__ import annotations

import os
from datetime import datetime, timezone

from flask import Flask, jsonify, render_template, request

from attendance_logic import ValidationError, calculate_attendance

app = Flask(__name__)


@app.route("/", methods=["GET"])
def index() -> str:
    """Serve the main single-page dashboard application."""
    return render_template("index.html")


@app.route("/api/health", methods=["GET"])
def health_check():
    """Return service health metadata for monitoring and diagnostics."""
    return (
        jsonify(
            {
                "status": "ok",
                "service": "ClassPulse",
                "version": "1.0.0",
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
        ),
        200,
    )


@app.route("/api/calculate", methods=["POST"])
def api_calculate():
    """Validate attendance payload and return calculated attendance metrics."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return (
            jsonify(
                {
                    "error": "Invalid JSON request body. Please submit valid JSON parameters.",
                    "code": "INVALID_JSON",
                }
            ),
            400,
        )

    try:
        result = calculate_attendance(
            attended=payload.get("attended"),
            total_conducted=payload.get("total_conducted"),
            required_percentage=payload.get("required_percentage", 75.0),
            subject_name=payload.get("subject_name", "Subject"),
            planned_attended=payload.get("planned_attended", 0),
            planned_missed=payload.get("planned_missed", 0),
        )
    except ValidationError as exc:
        return jsonify({"error": str(exc), "code": "VALIDATION_ERROR"}), 400

    return jsonify(result), 200


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    debug = os.environ.get("FLASK_DEBUG", "false").lower() == "true"
    app.run(host="127.0.0.1", port=port, debug=debug)
