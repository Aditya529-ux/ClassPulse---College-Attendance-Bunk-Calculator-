/**
 * ClassPulse — Subject Management & LocalStorage Persistence Module
 */
(function (global) {
  "use strict";

  const SUBJECTS_STORAGE_KEY = "classpulse_subjects_v1";
  const SETTINGS_STORAGE_KEY = "classpulse_settings_v1";
  const RING_CIRCUMFERENCE = 2 * Math.PI * 28; // r = 28 -> 175.929

  const ClassPulse = (global.ClassPulse = global.ClassPulse || {});

  let subjectsCache = [];
  let activeDetailSubjectId = null;

  function readStorage(key, fallback) {
    try {
      const raw = global.localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch (_err) {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      global.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (_err) {
      return false;
    }
  }

  function getSettings() {
    const stored = readStorage(SETTINGS_STORAGE_KEY, {});
    const threshold = Number(stored.defaultThreshold);
    const name = typeof stored.studentName === "string" && stored.studentName.trim()
      ? stored.studentName.trim()
      : "Student";

    return {
      defaultThreshold:
        Number.isFinite(threshold) && threshold > 0 && threshold <= 100 ? threshold : 75,
      studentName: name,
    };
  }

  function saveSettings(nextSettings) {
    writeStorage(SETTINGS_STORAGE_KEY, nextSettings);
    applyUserProfile(nextSettings);
  }

  function applyUserProfile(settings) {
    const name = settings.studentName || "Student";
    const parts = name.trim().split(/\s+/).filter(Boolean);
    let initials = "ST";
    if (parts.length >= 2) {
      initials = (parts[0][0] + parts[1][0]).toUpperCase();
    } else if (parts.length === 1) {
      initials = parts[0].slice(0, 2).toUpperCase();
    }

    const avatarEl = document.getElementById("user-avatar-initials");
    const displayEl = document.getElementById("user-display-name");
    const heroEl = document.querySelector(".hero-title");
    const sidebarThresholdEl = document.getElementById("sidebar-default-threshold");

    if (avatarEl) avatarEl.textContent = initials;
    if (displayEl) displayEl.textContent = name;
    if (heroEl) heroEl.textContent = `Good day, ${name}`;
    if (sidebarThresholdEl) sidebarThresholdEl.textContent = `${settings.defaultThreshold}%`;
  }

  function normalizeSubject(raw) {
    if (!raw || typeof raw !== "object") return null;
    const name = typeof raw.name === "string" ? raw.name.trim() : "";
    const attended = Number(raw.attended);
    const total = Number(raw.total);
    const required = Number(raw.required || 75);
    if (
      !name ||
      !Number.isInteger(attended) ||
      !Number.isInteger(total) ||
      attended < 0 ||
      total <= 0 ||
      attended > total ||
      !Number.isFinite(required) ||
      required <= 0 ||
      required > 100
    ) {
      return null;
    }

    return {
      id: String(raw.id || `subj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
      name,
      attended,
      total,
      required: Number(required.toFixed(2)),
      updatedAt: raw.updatedAt || new Date().toISOString(),
    };
  }

  function loadSubjects() {
    const stored = readStorage(SUBJECTS_STORAGE_KEY, []);
    if (!Array.isArray(stored)) {
      subjectsCache = [];
    } else {
      subjectsCache = stored.map(normalizeSubject).filter(Boolean);
    }
    return subjectsCache;
  }

  function persistSubjects() {
    writeStorage(SUBJECTS_STORAGE_KEY, subjectsCache);
    refreshAllSubjectViews();
  }

  function getSubjects() {
    return subjectsCache.slice();
  }

  function enrichSubject(subject) {
    const metrics = ClassPulse.computeMetrics(
      subject.attended,
      subject.total,
      subject.required,
      0,
      0
    );
    return Object.assign({}, subject, metrics);
  }

  function getEnrichedSubjects() {
    return subjectsCache.map(enrichSubject);
  }

  function getStatusClass(status) {
    if (status === "SAFE") return "status-safe";
    if (status === "WARNING") return "status-warning";
    return "status-critical";
  }

  function getProgressFillClass(status) {
    if (status === "SAFE") return "fill-safe";
    if (status === "WARNING") return "fill-warning";
    return "fill-critical";
  }

  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  function renderOverviewStats(enriched) {
    const count = enriched.length;
    const sidebarCount = document.getElementById("sidebar-subject-count");
    const settingsCount = document.getElementById("settings-subject-count");
    if (sidebarCount) sidebarCount.textContent = String(count);
    if (settingsCount) settingsCount.textContent = String(count);

    let overallAvg = 0;
    let atRiskCount = 0;
    let totalSafeBunks = 0;

    if (count > 0) {
      const sumPct = enriched.reduce((acc, s) => acc + s.current_percentage, 0);
      overallAvg = Number((sumPct / count).toFixed(1));
      atRiskCount = enriched.filter((s) => s.status === "CRITICAL").length;
      totalSafeBunks = enriched.reduce((acc, s) => acc + s.safe_bunks, 0);
    }

    const overallEl = document.getElementById("stat-overall-pct");
    const totalEl = document.getElementById("stat-total-subjects");
    const riskEl = document.getElementById("stat-at-risk");
    const bunksEl = document.getElementById("stat-safe-bunks");

    ClassPulse.animateNumber(overallEl, overallAvg, { decimals: 1, suffix: "%", duration: 420 });
    ClassPulse.animateNumber(totalEl, count, { decimals: 0, duration: 300 });
    ClassPulse.animateNumber(riskEl, atRiskCount, { decimals: 0, duration: 300 });
    ClassPulse.animateNumber(bunksEl, totalSafeBunks, { decimals: 0, duration: 340 });

    const overallCaption = document.getElementById("stat-overall-caption");
    const riskCaption = document.getElementById("stat-risk-caption");
    const ringLabel = document.getElementById("overall-ring-label");
    const ringEl = document.getElementById("overall-progress-ring");

    if (overallCaption) {
      overallCaption.textContent =
        count === 0
          ? "No subjects added yet"
          : `Average across ${count} saved ${count === 1 ? "subject" : "subjects"}`;
    }

    if (riskCaption) {
      riskCaption.textContent =
        count === 0
          ? "Below required threshold"
          : atRiskCount === 0
          ? "All subjects meet target"
          : `${atRiskCount} ${atRiskCount === 1 ? "subject needs" : "subjects need"} recovery`;
    }

    if (ringLabel) {
      ringLabel.textContent = `${Math.round(overallAvg)}%`;
    }

    if (ringEl) {
      const clamped = Math.max(0, Math.min(100, overallAvg));
      const offset = RING_CIRCUMFERENCE * (1 - clamped / 100);
      ringEl.style.strokeDasharray = `${RING_CIRCUMFERENCE.toFixed(2)}`;
      ringEl.style.strokeDashoffset = `${offset.toFixed(2)}`;
      if (count === 0) {
        ringEl.style.stroke = "var(--accent-primary)";
      } else if (atRiskCount > 0 && overallAvg < 75) {
        ringEl.style.stroke = "var(--danger)";
      } else if (overallAvg < 80) {
        ringEl.style.stroke = "var(--warning)";
      } else {
        ringEl.style.stroke = "var(--success)";
      }
    }
  }

  function renderEmptySubjectsState(container, isFiltered) {
    if (isFiltered) {
      container.innerHTML = `
        <div class="empty-state-card card">
          <div class="empty-icon" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
          </div>
          <h3 class="empty-title">No matching subjects</h3>
          <p class="empty-desc">Try clearing your search query or changing the status filter.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <div class="empty-state-card card">
        <div class="empty-icon" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
          </svg>
        </div>
        <h3 class="empty-title">No subjects tracked yet</h3>
        <p class="empty-desc">Add your courses to track attendance percentages, safe bunk allowances, and 3D future projections.</p>
        <div class="empty-actions">
          <button type="button" class="btn btn-primary" data-open-add-modal="true">+ Add New Subject</button>
        </div>
      </div>
    `;
  }

  function buildSubjectCardHtml(item, showManageActions) {
    const statusClass = getStatusClass(item.status);
    const fillClass = getProgressFillClass(item.status);
    const bunkText =
      item.status === "CRITICAL"
        ? item.classes_needed_possible
          ? `Attend ${item.classes_needed} more`
          : "Cannot reach 100%"
        : `${item.safe_bunks} safe ${item.safe_bunks === 1 ? "bunk" : "bunks"}`;

    const actionsHtml = showManageActions
      ? `
        <div class="subject-card-actions">
          <button type="button" class="mini-action-btn" data-action="quick-attend" data-id="${escapeHtml(item.id)}" title="Log 1 attended class">+1 Att</button>
          <button type="button" class="mini-action-btn" data-action="quick-miss" data-id="${escapeHtml(item.id)}" title="Log 1 missed class">+1 Miss</button>
          <button type="button" class="mini-action-btn" data-action="edit" data-id="${escapeHtml(item.id)}">Edit</button>
          <button type="button" class="mini-action-btn danger" data-action="delete" data-id="${escapeHtml(item.id)}">Delete</button>
        </div>
      `
      : `<span class="tabular">${escapeHtml(bunkText)}</span>`;

    return `
      <article class="subject-card tilt-card" data-subject-card-id="${escapeHtml(item.id)}" tabindex="0" role="button" aria-label="View details for ${escapeHtml(item.name)}">
        <div class="subject-card-top">
          <div>
            <h4 class="subject-card-name">${escapeHtml(item.name)}</h4>
            <p class="subject-card-sub tabular">${item.attended} / ${item.total} classes</p>
          </div>
          <span class="status-badge ${statusClass}">${escapeHtml(item.status_label)}</span>
        </div>

        <div>
          <div class="subject-card-metrics">
            <span class="subject-card-pct tabular">${item.current_percentage.toFixed(2)}%</span>
            <span class="subject-card-target tabular">Target ${item.required}%</span>
          </div>
          <div class="progress-bar-track">
            <div class="progress-bar-fill ${fillClass}" style="width: ${Math.min(100, Math.max(0, item.current_percentage))}%"></div>
          </div>
        </div>

        <div class="subject-card-footer">
          ${showManageActions ? `<span class="tabular">${escapeHtml(bunkText)}</span>` : `<span>Click for details</span>`}
          ${actionsHtml}
        </div>
      </article>
    `;
  }

  function renderOverviewSubjects(enriched) {
    const container = document.getElementById("overview-subjects-container");
    if (!container) return;

    if (enriched.length === 0) {
      renderEmptySubjectsState(container, false);
      return;
    }

    container.innerHTML = enriched.map((item) => buildSubjectCardHtml(item, false)).join("");
  }

  function renderManageSubjects(enriched) {
    const container = document.getElementById("subjects-list-container");
    if (!container) return;

    if (enriched.length === 0) {
      renderEmptySubjectsState(container, false);
      return;
    }

    const searchVal = (document.getElementById("subjects-search")?.value || "").trim().toLowerCase();
    const statusFilter = document.getElementById("subjects-filter-status")?.value || "ALL";
    const sortBy = document.getElementById("subjects-sort")?.value || "pct_desc";

    const filtered = enriched.filter((item) => {
      const matchesSearch = !searchVal || item.name.toLowerCase().includes(searchVal);
      const matchesStatus = statusFilter === "ALL" || item.status === statusFilter;
      return matchesSearch && matchesStatus;
    });

    filtered.sort((a, b) => {
      if (sortBy === "pct_asc") return a.current_percentage - b.current_percentage;
      if (sortBy === "bunks_desc") return b.safe_bunks - a.safe_bunks;
      if (sortBy === "name_asc") return a.name.localeCompare(b.name);
      return b.current_percentage - a.current_percentage;
    });

    if (filtered.length === 0) {
      renderEmptySubjectsState(container, true);
      return;
    }

    container.innerHTML = filtered.map((item) => buildSubjectCardHtml(item, true)).join("");
  }

  function refreshAllSubjectViews() {
    const enriched = getEnrichedSubjects();
    renderOverviewStats(enriched);
    renderOverviewSubjects(enriched);
    renderManageSubjects(enriched);

    if (ClassPulse.refreshCharts) {
      ClassPulse.refreshCharts(enriched);
    }
    if (ClassPulse.bindTiltCards) {
      ClassPulse.bindTiltCards();
    }
    if (activeDetailSubjectId) {
      const stillExists = enriched.find((s) => s.id === activeDetailSubjectId);
      if (stillExists) {
        populateDetailModal(stillExists);
      } else {
        closeModal("detail-modal");
      }
    }
  }

  function openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.hidden = false;
    const firstInput = modal.querySelector("input:not([type='hidden']), button:not([data-close-modal])");
    if (firstInput) {
      setTimeout(() => firstInput.focus(), 20);
    }
  }

  function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.hidden = true;
    if (modalId === "detail-modal") {
      activeDetailSubjectId = null;
    }
  }

  function clearModalValidation() {
    ["modal-subject-name", "modal-subject-attended", "modal-subject-total", "modal-subject-required"].forEach(
      (id) => {
        const el = document.getElementById(id);
        if (el) el.classList.remove("input-invalid");
      }
    );
    ["error-modal-name", "error-modal-attended", "error-modal-total", "error-modal-required"].forEach(
      (id) => {
        const el = document.getElementById(id);
        if (el) el.textContent = "";
      }
    );
    const errBanner = document.getElementById("modal-form-error");
    if (errBanner) errBanner.hidden = true;
  }

  function openSubjectModal(subjectToEdit) {
    clearModalValidation();
    const settings = getSettings();
    const titleEl = document.getElementById("subject-modal-title");
    const saveBtn = document.getElementById("subject-modal-save-btn");

    if (subjectToEdit) {
      titleEl.textContent = "Edit Subject";
      saveBtn.textContent = "Save Changes";
      document.getElementById("modal-subject-id").value = subjectToEdit.id;
      document.getElementById("modal-subject-name").value = subjectToEdit.name;
      document.getElementById("modal-subject-attended").value = String(subjectToEdit.attended);
      document.getElementById("modal-subject-total").value = String(subjectToEdit.total);
      document.getElementById("modal-subject-required").value = String(subjectToEdit.required);
    } else {
      titleEl.textContent = "Add New Subject";
      saveBtn.textContent = "Add Subject";
      document.getElementById("modal-subject-id").value = "";
      document.getElementById("modal-subject-name").value = "";
      document.getElementById("modal-subject-attended").value = "";
      document.getElementById("modal-subject-total").value = "";
      document.getElementById("modal-subject-required").value = String(settings.defaultThreshold);
    }

    openModal("subject-modal");
  }

  function populateDetailModal(enrichedSubject) {
    activeDetailSubjectId = enrichedSubject.id;
    document.getElementById("detail-modal-title").textContent = enrichedSubject.name;
    document.getElementById(
      "detail-modal-subtitle"
    ).textContent = `${enrichedSubject.attended} attended out of ${enrichedSubject.total} conducted classes (Target: ${enrichedSubject.required}%)`;

    const statusClass = getStatusClass(enrichedSubject.status);
    const fillClass = getProgressFillClass(enrichedSubject.status);

    document.getElementById("detail-modal-body").innerHTML = `
      <div class="detail-summary-grid">
        <div class="result-tile">
          <span class="result-label">Current Attendance</span>
          <div class="result-value tabular">${enrichedSubject.current_percentage.toFixed(2)}%</div>
          <div class="progress-bar-track">
            <div class="progress-bar-fill ${fillClass}" style="width: ${Math.min(100, enrichedSubject.current_percentage)}%"></div>
          </div>
          <span class="result-meta">${enrichedSubject.status_reason}</span>
        </div>

        <div class="result-tile">
          <span class="result-label">Standing &amp; Bunk Allowance</span>
          <div style="margin-bottom: 10px;">
            <span class="status-badge ${statusClass}">${escapeHtml(enrichedSubject.status_label)}</span>
          </div>
          <div class="result-highlight tabular">${enrichedSubject.safe_bunks} safe ${enrichedSubject.safe_bunks === 1 ? "bunk" : "bunks"}</div>
          <p class="result-meta">${escapeHtml(enrichedSubject.classes_needed_message)}</p>
        </div>
      </div>

      <div class="detail-quick-log">
        <span class="detail-quick-log-label">Quick Log Today's Class</span>
        <div class="detail-quick-log-buttons">
          <button type="button" class="btn btn-secondary btn-sm" id="detail-log-attended-btn">+1 Attended</button>
          <button type="button" class="btn btn-secondary btn-sm" id="detail-log-missed-btn">+1 Missed</button>
        </div>
      </div>
    `;

    document.getElementById("detail-log-attended-btn").addEventListener("click", () => {
      quickLogClass(enrichedSubject.id, true);
    });
    document.getElementById("detail-log-missed-btn").addEventListener("click", () => {
      quickLogClass(enrichedSubject.id, false);
    });
  }

  function openDetailModal(subjectId) {
    const item = getEnrichedSubjects().find((s) => s.id === subjectId);
    if (!item) return;
    populateDetailModal(item);
    openModal("detail-modal");
  }

  function openConfirmation({ title, message, acceptLabel, onAccept }) {
    document.getElementById("confirm-modal-title").textContent = title;
    document.getElementById("confirm-modal-message").textContent = message;
    const acceptBtn = document.getElementById("confirm-modal-accept-btn");
    acceptBtn.textContent = acceptLabel || "Confirm";

    const cloned = acceptBtn.cloneNode(true);
    acceptBtn.parentNode.replaceChild(cloned, acceptBtn);
    cloned.addEventListener("click", () => {
      closeModal("confirm-modal");
      if (typeof onAccept === "function") onAccept();
    });

    openModal("confirm-modal");
  }

  function quickLogClass(subjectId, attended) {
    const idx = subjectsCache.findIndex((s) => s.id === subjectId);
    if (idx === -1) return;

    const current = subjectsCache[idx];
    subjectsCache[idx] = Object.assign({}, current, {
      attended: current.attended + (attended ? 1 : 0),
      total: current.total + 1,
      updatedAt: new Date().toISOString(),
    });
    persistSubjects();
    if (ClassPulse.showToast) {
      ClassPulse.showToast(
        `Logged ${attended ? "attended" : "missed"} class for ${current.name}.`,
        "success"
      );
    }
  }

  function deleteSubjectWithConfirm(subjectId) {
    const subj = subjectsCache.find((s) => s.id === subjectId);
    if (!subj) return;

    openConfirmation({
      title: "Delete Subject",
      message: `Are you sure you want to remove "${subj.name}"? This will permanently delete its attendance record from this browser.`,
      acceptLabel: "Delete Subject",
      onAccept: () => {
        subjectsCache = subjectsCache.filter((s) => s.id !== subjectId);
        persistSubjects();
        if (ClassPulse.showToast) {
          ClassPulse.showToast(`Removed "${subj.name}".`, "warning");
        }
      },
    });
  }

  function saveSubjectFromCalculator(data) {
    const cleanName = (data.name || "").trim() || "Untitled Subject";
    const existing = subjectsCache.find(
      (s) => s.name.toLowerCase() === cleanName.toLowerCase()
    );

    if (existing) {
      existing.attended = data.attended;
      existing.total = data.total;
      existing.required = data.required;
      existing.updatedAt = new Date().toISOString();
      persistSubjects();
      if (ClassPulse.showToast) {
        ClassPulse.showToast(`Updated "${cleanName}" in My Subjects.`, "success");
      }
    } else {
      subjectsCache.push({
        id: `subj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: cleanName,
        attended: data.attended,
        total: data.total,
        required: data.required,
        updatedAt: new Date().toISOString(),
      });
      persistSubjects();
      if (ClassPulse.showToast) {
        ClassPulse.showToast(`Saved "${cleanName}" to My Subjects.`, "success");
      }
    }
  }

  function clearAllSubjectsWithConfirm() {
    if (subjectsCache.length === 0) {
      if (ClassPulse.showToast) {
        ClassPulse.showToast("There are no saved subjects to clear.", "warning");
      }
      return;
    }

    openConfirmation({
      title: "Clear All Saved Data",
      message: `This will permanently delete all ${subjectsCache.length} saved subject(s) from your browser's localStorage. This action cannot be undone.`,
      acceptLabel: "Delete All Data",
      onAccept: () => {
        subjectsCache = [];
        persistSubjects();
        if (ClassPulse.showToast) {
          ClassPulse.showToast("All saved subject data has been cleared.", "success");
        }
      },
    });
  }

  function handleSubjectModalSubmit(event) {
    event.preventDefault();
    clearModalValidation();

    const id = document.getElementById("modal-subject-id").value.trim();
    const nameEl = document.getElementById("modal-subject-name");
    const attEl = document.getElementById("modal-subject-attended");
    const totalEl = document.getElementById("modal-subject-total");
    const reqEl = document.getElementById("modal-subject-required");

    const name = nameEl.value.trim();
    const att = Number(attEl.value.trim());
    const total = Number(totalEl.value.trim());
    const req = Number(reqEl.value.trim());

    let valid = true;
    if (!name) {
      document.getElementById("error-modal-name").textContent = "Subject name is required.";
      nameEl.classList.add("input-invalid");
      valid = false;
    }
    if (attEl.value.trim() === "" || !Number.isInteger(att) || att < 0) {
      document.getElementById("error-modal-attended").textContent = "Enter a whole number >= 0.";
      attEl.classList.add("input-invalid");
      valid = false;
    }
    if (totalEl.value.trim() === "" || !Number.isInteger(total) || total <= 0) {
      document.getElementById("error-modal-total").textContent = "Enter a whole number > 0.";
      totalEl.classList.add("input-invalid");
      valid = false;
    }
    if (valid && att > total) {
      document.getElementById("error-modal-attended").textContent =
        "Attended classes cannot exceed total conducted.";
      attEl.classList.add("input-invalid");
      valid = false;
    }
    if (reqEl.value.trim() === "" || !Number.isFinite(req) || req <= 0 || req > 100) {
      document.getElementById("error-modal-required").textContent =
        "Enter a percentage between 1 and 100.";
      reqEl.classList.add("input-invalid");
      valid = false;
    }

    if (!valid) return;

    if (id) {
      const idx = subjectsCache.findIndex((s) => s.id === id);
      if (idx !== -1) {
        subjectsCache[idx] = {
          id,
          name,
          attended: att,
          total,
          required: Number(req.toFixed(2)),
          updatedAt: new Date().toISOString(),
        };
        persistSubjects();
        closeModal("subject-modal");
        if (ClassPulse.showToast) {
          ClassPulse.showToast(`Updated "${name}".`, "success");
        }
      }
    } else {
      subjectsCache.push({
        id: `subj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name,
        attended: att,
        total,
        required: Number(req.toFixed(2)),
        updatedAt: new Date().toISOString(),
      });
      persistSubjects();
      closeModal("subject-modal");
      if (ClassPulse.showToast) {
        ClassPulse.showToast(`Added "${name}".`, "success");
      }
    }
  }

  function initSubjects() {
    loadSubjects();
    applyUserProfile(getSettings());

    document.getElementById("overview-add-subject-btn")?.addEventListener("click", () => {
      openSubjectModal(null);
    });
    document.getElementById("subjects-add-btn")?.addEventListener("click", () => {
      openSubjectModal(null);
    });
    document.getElementById("analytics-add-subject-btn")?.addEventListener("click", () => {
      openSubjectModal(null);
    });

    document.getElementById("subject-modal-form")?.addEventListener("submit", handleSubjectModalSubmit);

    // Delegate clicks inside overview and manage grids
    ["overview-subjects-container", "subjects-list-container"].forEach((containerId) => {
      const container = document.getElementById(containerId);
      if (!container) return;

      container.addEventListener("click", (e) => {
        const addBtn = e.target.closest("[data-open-add-modal]");
        if (addBtn) {
          openSubjectModal(null);
          return;
        }

        const actionBtn = e.target.closest("[data-action]");
        if (actionBtn) {
          e.stopPropagation();
          const action = actionBtn.dataset.action;
          const id = actionBtn.dataset.id;
          if (action === "quick-attend") quickLogClass(id, true);
          else if (action === "quick-miss") quickLogClass(id, false);
          else if (action === "edit") {
            const subj = subjectsCache.find((s) => s.id === id);
            if (subj) openSubjectModal(subj);
          } else if (action === "delete") {
            deleteSubjectWithConfirm(id);
          }
          return;
        }

        const card = e.target.closest("[data-subject-card-id]");
        if (card) {
          openDetailModal(card.dataset.subjectCardId);
        }
      });

      container.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          const card = e.target.closest("[data-subject-card-id]");
          if (card && e.target === card) {
            e.preventDefault();
            openDetailModal(card.dataset.subjectCardId);
          }
        }
      });
    });

    // Search, Filter, Sort listeners
    ["subjects-search", "subjects-filter-status", "subjects-sort"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener("input", () => renderManageSubjects(getEnrichedSubjects()));
        el.addEventListener("change", () => renderManageSubjects(getEnrichedSubjects()));
      }
    });

    // Detail modal footer buttons
    document.getElementById("detail-edit-btn")?.addEventListener("click", () => {
      if (!activeDetailSubjectId) return;
      const subj = subjectsCache.find((s) => s.id === activeDetailSubjectId);
      closeModal("detail-modal");
      if (subj) openSubjectModal(subj);
    });

    document.getElementById("detail-open-calculator-btn")?.addEventListener("click", () => {
      if (!activeDetailSubjectId) return;
      const subj = subjectsCache.find((s) => s.id === activeDetailSubjectId);
      closeModal("detail-modal");
      if (subj) {
        if (ClassPulse.switchTab) ClassPulse.switchTab("calculator");
        if (ClassPulse.prefillCalculator) ClassPulse.prefillCalculator(subj);
      }
    });

    document.getElementById("detail-open-analytics-btn")?.addEventListener("click", () => {
      const selectedId = activeDetailSubjectId;
      closeModal("detail-modal");
      if (ClassPulse.switchTab) ClassPulse.switchTab("analytics");
      const selector = document.getElementById("analytics-subject-select");
      if (selector && selectedId) {
        selector.value = selectedId;
        if (ClassPulse.refreshCharts) ClassPulse.refreshCharts(getEnrichedSubjects());
      }
    });

    // Modal close triggers
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
    });

    document.querySelectorAll(".modal-overlay").forEach((overlay) => {
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) {
          closeModal(overlay.id);
        }
      });
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        ["subject-modal", "detail-modal", "confirm-modal"].forEach((id) => {
          const modal = document.getElementById(id);
          if (modal && !modal.hidden) closeModal(id);
        });
      }
    });

    refreshAllSubjectViews();
  }

  ClassPulse.getSettings = getSettings;
  ClassPulse.saveSettings = saveSettings;
  ClassPulse.getSubjects = getSubjects;
  ClassPulse.getEnrichedSubjects = getEnrichedSubjects;
  ClassPulse.saveSubjectFromCalculator = saveSubjectFromCalculator;
  ClassPulse.clearAllSubjectsWithConfirm = clearAllSubjectsWithConfirm;
  ClassPulse.refreshAllSubjectViews = refreshAllSubjectViews;
  ClassPulse.initSubjects = initSubjects;
})(window);
