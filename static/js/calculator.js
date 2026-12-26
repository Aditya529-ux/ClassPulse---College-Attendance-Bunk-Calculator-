/**
 * ClassPulse — Attendance Calculator & Projection Module
 */
(function (global) {
  "use strict";

  const WARNING_BUFFER = 5.0;
  const FLOAT_EPS = 1e-9;

  const ClassPulse = (global.ClassPulse = global.ClassPulse || {});

  let lastCalculatedContext = null;

  /**
   * Check whether reduced motion is preferred by the user.
   */
  function prefersReducedMotion() {
    return (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  /**
   * Animate a numeric text value smoothly using requestAnimationFrame.
   */
  function animateNumber(element, targetValue, options) {
    if (!element) return;
    const opts = Object.assign({ decimals: 0, suffix: "", duration: 360 }, options || {});
    const target = Number(targetValue);
    if (!Number.isFinite(target)) {
      element.textContent = String(targetValue);
      return;
    }

    if (prefersReducedMotion() || opts.duration <= 0) {
      element.textContent = target.toFixed(opts.decimals) + opts.suffix;
      return;
    }

    const currentText = (element.dataset.numericValue !== undefined)
      ? Number(element.dataset.numericValue)
      : parseFloat(element.textContent);
    const start = Number.isFinite(currentText) ? currentText : 0;
    const startTime = performance.now();

    element.dataset.numericValue = String(target);

    if (element._animFrameId) {
      cancelAnimationFrame(element._animFrameId);
    }

    function tick(now) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / opts.duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const value = start + (target - start) * eased;
      element.textContent = value.toFixed(opts.decimals) + opts.suffix;
      if (progress < 1) {
        element._animFrameId = requestAnimationFrame(tick);
      } else {
        element.textContent = target.toFixed(opts.decimals) + opts.suffix;
        element._animFrameId = null;
      }
    }

    element._animFrameId = requestAnimationFrame(tick);
  }

  /**
   * Determine status metadata matching the backend rules.
   */
  function determineStatus(currentPct, requiredPct) {
    const margin = Number((currentPct - requiredPct).toFixed(2));
    if (currentPct + FLOAT_EPS < requiredPct) {
      return {
        status: "CRITICAL",
        status_label: "Critical",
        status_reason: `Attendance is ${Math.abs(margin).toFixed(2)}% below the ${requiredPct.toFixed(2)}% requirement.`,
      };
    }

    if (
      currentPct >= 100.0 - FLOAT_EPS ||
      currentPct + FLOAT_EPS >= requiredPct + WARNING_BUFFER
    ) {
      return {
        status: "SAFE",
        status_label: "Safe",
        status_reason:
          currentPct >= 100.0 - FLOAT_EPS
            ? "Perfect 100% attendance meets the requirement."
            : `Attendance is ${margin.toFixed(2)}% above the ${requiredPct.toFixed(2)}% requirement (5%+ safety buffer).`,
      };
    }

    return {
      status: "WARNING",
      status_label: "Warning",
      status_reason: `Attendance meets the requirement but is within ${WARNING_BUFFER}% of the ${requiredPct.toFixed(2)}% threshold.`,
    };
  }

  /**
   * Compute full attendance metrics client-side (synchronized with attendance_logic.py).
   */
  function computeMetrics(attended, totalConducted, requiredPct, plannedAttended, plannedMissed) {
    const att = Number(attended);
    const total = Number(totalConducted);
    const req = Number(requiredPct || 75);
    const pAtt = Math.max(0, Number(plannedAttended || 0));
    const pMiss = Math.max(0, Number(plannedMissed || 0));

    const currentRaw = (att / total) * 100.0;
    const currentPct = Number(currentRaw.toFixed(2));
    const bunkRaw = (att * 100.0) / req - total;
    const safeBunks = Math.max(0, Math.floor(Number(bunkRaw.toFixed(9))));

    let classesNeeded = 0;
    let classesNeededPossible = true;
    let classesNeededMessage = "You're already meeting your attendance requirement.";

    if (currentRaw + FLOAT_EPS < req) {
      if (req >= 100.0 - FLOAT_EPS) {
        classesNeeded = null;
        classesNeededPossible = false;
        classesNeededMessage =
          "A student below 100% cannot reach exactly 100% by attending a finite number of additional classes.";
      } else {
        const neededRaw = (req * total - 100.0 * att) / (100.0 - req);
        classesNeeded = Math.max(0, Math.ceil(Number(neededRaw.toFixed(9))));
        classesNeededMessage = `Attend ${classesNeeded} consecutive ${classesNeeded === 1 ? "class" : "classes"} to reach ${req.toFixed(2)}%.`;
      }
    }

    const statusInfo = determineStatus(currentRaw, req);
    const projAtt = att + pAtt;
    const projTotal = total + pAtt + pMiss;
    const projRaw = (projAtt / projTotal) * 100.0;
    const projPct = Number(projRaw.toFixed(2));
    const projMeets = projRaw + FLOAT_EPS >= req;
    const projStatus = determineStatus(projRaw, req);

    return {
      attended: att,
      total_conducted: total,
      required_percentage: Number(req.toFixed(2)),
      current_percentage: currentPct,
      safe_bunks: safeBunks,
      classes_needed: classesNeeded,
      classes_needed_possible: classesNeededPossible,
      classes_needed_message: classesNeededMessage,
      status: statusInfo.status,
      status_label: statusInfo.status_label,
      status_reason: statusInfo.status_reason,
      planned_attended: pAtt,
      planned_missed: pMiss,
      projected_attended: projAtt,
      projected_total: projTotal,
      projected_percentage: projPct,
      projected_meets_target: projMeets,
      projected_status: projStatus.status,
      projected_status_label: projStatus.status_label,
    };
  }

  function applyStatusBadge(el, status, label) {
    if (!el) return;
    el.className = "status-badge";
    if (status === "SAFE") el.classList.add("status-safe");
    else if (status === "WARNING") el.classList.add("status-warning");
    else el.classList.add("status-critical");
    el.textContent = label;
  }

  function applyProgressBar(el, pct, status) {
    if (!el) return;
    el.className = "progress-bar-fill";
    if (status === "SAFE") el.classList.add("fill-safe");
    else if (status === "WARNING") el.classList.add("fill-warning");
    else el.classList.add("fill-critical");
    const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
    requestAnimationFrame(() => {
      el.style.width = `${clamped}%`;
    });
  }

  function setFieldError(inputEl, errorEl, message) {
    if (errorEl) errorEl.textContent = message || "";
    if (inputEl) {
      inputEl.classList.toggle("input-invalid", Boolean(message));
      inputEl.setAttribute("aria-invalid", message ? "true" : "false");
    }
  }

  function validateCalculatorInputs() {
    const attInput = document.getElementById("calc-attended");
    const totalInput = document.getElementById("calc-total");
    const reqInput = document.getElementById("calc-required");
    const errAtt = document.getElementById("error-calc-attended");
    const errTotal = document.getElementById("error-calc-total");
    const errReq = document.getElementById("error-calc-required");
    const banner = document.getElementById("calc-form-banner-error");

    setFieldError(attInput, errAtt, "");
    setFieldError(totalInput, errTotal, "");
    setFieldError(reqInput, errReq, "");
    if (banner) {
      banner.hidden = true;
      banner.textContent = "";
    }

    const attRaw = attInput.value.trim();
    const totalRaw = totalInput.value.trim();
    const reqRaw = reqInput.value.trim();

    let valid = true;
    const attNum = Number(attRaw);
    const totalNum = Number(totalRaw);
    const reqNum = Number(reqRaw);

    if (attRaw === "" || !Number.isFinite(attNum) || !Number.isInteger(attNum) || attNum < 0) {
      setFieldError(attInput, errAtt, "Enter a whole number of 0 or greater.");
      valid = false;
    }

    if (totalRaw === "" || !Number.isFinite(totalNum) || !Number.isInteger(totalNum) || totalNum <= 0) {
      setFieldError(totalInput, errTotal, "Total conducted classes must be a whole number greater than 0.");
      valid = false;
    }

    if (valid && attNum > totalNum) {
      setFieldError(attInput, errAtt, "Attended classes cannot exceed total conducted classes.");
      valid = false;
    }

    if (reqRaw === "" || !Number.isFinite(reqNum) || reqNum <= 0 || reqNum > 100) {
      setFieldError(reqInput, errReq, "Enter a percentage greater than 0 and up to 100.");
      valid = false;
    }

    if (!valid) return null;

    return {
      subject_name: document.getElementById("calc-subject").value.trim() || "Untitled Subject",
      attended: attNum,
      total_conducted: totalNum,
      required_percentage: reqNum,
    };
  }

  function renderCalculationResult(data) {
    lastCalculatedContext = {
      subject_name: data.subject_name,
      attended: data.attended,
      total_conducted: data.total_conducted,
      required_percentage: data.required_percentage,
      current_percentage: data.current_percentage,
    };

    const emptyState = document.getElementById("calc-empty-state");
    const resultsContainer = document.getElementById("calc-results-container");
    if (emptyState) emptyState.hidden = true;
    if (resultsContainer) resultsContainer.hidden = false;

    document.getElementById("res-subject-title").textContent = data.subject_name;
    applyStatusBadge(document.getElementById("res-status-badge"), data.status, data.status_label);
    applyStatusBadge(
      document.getElementById("res-status-badge-detail"),
      data.status,
      data.status_label
    );

    animateNumber(document.getElementById("res-current-pct"), data.current_percentage, {
      decimals: 2,
      suffix: "%",
    });
    applyProgressBar(
      document.getElementById("res-progress-bar"),
      data.current_percentage,
      data.status
    );
    document.getElementById(
      "res-fraction"
    ).textContent = `${data.attended} / ${data.total_conducted} classes`;

    animateNumber(document.getElementById("res-safe-bunks"), data.safe_bunks, {
      decimals: 0,
      suffix: "",
    });
    document.getElementById("res-bunk-note").textContent =
      data.safe_bunks === 0
        ? "No safe bunks available right now"
        : `You can miss up to ${data.safe_bunks} ${data.safe_bunks === 1 ? "class" : "classes"} safely`;

    const neededEl = document.getElementById("res-classes-needed");
    if (!data.classes_needed_possible) {
      neededEl.textContent = "Not reachable";
    } else if (data.classes_needed === 0) {
      neededEl.textContent = "0 classes";
    } else {
      neededEl.textContent = `${data.classes_needed} ${data.classes_needed === 1 ? "class" : "classes"}`;
    }
    document.getElementById("res-needed-message").textContent = data.classes_needed_message;
    document.getElementById("res-status-reason").textContent = data.status_reason;

    updateProjectionDisplay();
  }

  function updateProjectionDisplay() {
    if (!lastCalculatedContext) return;

    const attendInput = document.getElementById("proj-attend-input");
    const missInput = document.getElementById("proj-miss-input");
    const pAtt = Math.max(0, Math.floor(Number(attendInput.value) || 0));
    const pMiss = Math.max(0, Math.floor(Number(missInput.value) || 0));

    if (String(pAtt) !== attendInput.value && attendInput.value !== "") {
      attendInput.value = String(pAtt);
    }
    if (String(pMiss) !== missInput.value && missInput.value !== "") {
      missInput.value = String(pMiss);
    }

    const proj = computeMetrics(
      lastCalculatedContext.attended,
      lastCalculatedContext.total_conducted,
      lastCalculatedContext.required_percentage,
      pAtt,
      pMiss
    );

    const pctEl = document.getElementById("proj-pct-value");
    animateNumber(pctEl, proj.projected_percentage, { decimals: 2, suffix: "%", duration: 240 });
    pctEl.style.color = proj.projected_meets_target
      ? proj.projected_status === "SAFE"
        ? "var(--success)"
        : "var(--warning)"
      : "var(--danger)";

    document.getElementById(
      "proj-fraction"
    ).textContent = `${proj.projected_attended} / ${proj.projected_total} classes`;
    document.getElementById(
      "proj-target-pct"
    ).textContent = `${proj.required_percentage.toFixed(2).replace(/\.00$/, "")}%`;

    const delta = Number((proj.projected_percentage - proj.current_percentage).toFixed(2));
    const deltaSign = delta > 0 ? "+" : "";
    document.getElementById("proj-delta").textContent = `${deltaSign}${delta.toFixed(2)}%`;

    const badge = document.getElementById("proj-meets-badge");
    applyStatusBadge(
      badge,
      proj.projected_meets_target ? (proj.projected_status === "SAFE" ? "SAFE" : "WARNING") : "CRITICAL",
      proj.projected_meets_target ? "Meets Threshold" : "Below Threshold"
    );
  }

  async function submitCalculation(payload) {
    const submitBtn = document.getElementById("calc-submit-btn");
    const banner = document.getElementById("calc-form-banner-error");
    if (submitBtn) submitBtn.disabled = true;

    try {
      const response = await fetch("/api/calculate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          planned_attended: Number(document.getElementById("proj-attend-input").value || 0),
          planned_missed: Number(document.getElementById("proj-miss-input").value || 0),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        if (banner) {
          banner.textContent = data.error || "Unable to calculate attendance.";
          banner.hidden = false;
        }
        return;
      }

      renderCalculationResult(data);
    } catch (_err) {
      if (banner) {
        banner.textContent = "Could not reach calculation server. Using offline engine.";
        banner.hidden = false;
      }
      const fallback = computeMetrics(
        payload.attended,
        payload.total_conducted,
        payload.required_percentage,
        0,
        0
      );
      fallback.subject_name = payload.subject_name;
      renderCalculationResult(fallback);
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  function prefillCalculator(subject) {
    if (!subject) return;
    document.getElementById("calc-subject").value = subject.name || "";
    document.getElementById("calc-attended").value = String(subject.attended);
    document.getElementById("calc-total").value = String(subject.total);
    document.getElementById("calc-required").value = String(subject.required);
    document.getElementById("proj-attend-input").value = "0";
    document.getElementById("proj-miss-input").value = "0";
    syncThresholdPresetButtons(subject.required);

    const payload = validateCalculatorInputs();
    if (payload) {
      submitCalculation(payload);
    }
  }

  function syncThresholdPresetButtons(value) {
    const num = Number(value);
    document.querySelectorAll("[data-threshold-preset]").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.thresholdPreset) === num);
    });
  }

  function initCalculator() {
    const form = document.getElementById("calculator-form");
    const resetBtn = document.getElementById("calc-reset-btn");
    const saveBtn = document.getElementById("calc-save-subject-btn");
    const reqInput = document.getElementById("calc-required");
    const attendProj = document.getElementById("proj-attend-input");
    const missProj = document.getElementById("proj-miss-input");

    const settings = ClassPulse.getSettings ? ClassPulse.getSettings() : { defaultThreshold: 75 };
    if (reqInput) {
      reqInput.value = String(settings.defaultThreshold || 75);
      syncThresholdPresetButtons(reqInput.value);
    }

    document.querySelectorAll("[data-threshold-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        reqInput.value = btn.dataset.thresholdPreset;
        syncThresholdPresetButtons(reqInput.value);
      });
    });

    if (reqInput) {
      reqInput.addEventListener("input", () => syncThresholdPresetButtons(reqInput.value));
    }

    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const payload = validateCalculatorInputs();
        if (payload) {
          submitCalculation(payload);
        }
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        form.reset();
        const currentSettings = ClassPulse.getSettings
          ? ClassPulse.getSettings()
          : { defaultThreshold: 75 };
        reqInput.value = String(currentSettings.defaultThreshold || 75);
        syncThresholdPresetButtons(reqInput.value);
        setFieldError(document.getElementById("calc-attended"), document.getElementById("error-calc-attended"), "");
        setFieldError(document.getElementById("calc-total"), document.getElementById("error-calc-total"), "");
        setFieldError(reqInput, document.getElementById("error-calc-required"), "");
        document.getElementById("calc-form-banner-error").hidden = true;
        document.getElementById("proj-attend-input").value = "0";
        document.getElementById("proj-miss-input").value = "0";
        document.getElementById("calc-results-container").hidden = true;
        document.getElementById("calc-empty-state").hidden = false;
        lastCalculatedContext = null;
      });
    }

    if (saveBtn) {
      saveBtn.addEventListener("click", () => {
        if (!lastCalculatedContext || !ClassPulse.saveSubjectFromCalculator) return;
        ClassPulse.saveSubjectFromCalculator({
          name: lastCalculatedContext.subject_name,
          attended: lastCalculatedContext.attended,
          total: lastCalculatedContext.total_conducted,
          required: lastCalculatedContext.required_percentage,
        });
      });
    }

    [attendProj, missProj].forEach((input) => {
      if (input) {
        input.addEventListener("input", updateProjectionDisplay);
      }
    });

    document.querySelectorAll("[data-stepper]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId =
          btn.dataset.stepper === "attend" ? "proj-attend-input" : "proj-miss-input";
        const input = document.getElementById(targetId);
        const delta = Number(btn.dataset.delta || 0);
        const nextVal = Math.max(0, Math.min(500, (Number(input.value) || 0) + delta));
        input.value = String(nextVal);
        updateProjectionDisplay();
      });
    });
  }

  ClassPulse.computeMetrics = computeMetrics;
  ClassPulse.determineStatus = determineStatus;
  ClassPulse.animateNumber = animateNumber;
  ClassPulse.applyStatusBadge = applyStatusBadge;
  ClassPulse.applyProgressBar = applyProgressBar;
  ClassPulse.prefillCalculator = prefillCalculator;
  ClassPulse.initCalculator = initCalculator;
})(window);
