/**
 * ClassPulse — Application Shell, Navigation, Motion & Settings Controller
 */
(function (global) {
  "use strict";

  const ClassPulse = (global.ClassPulse = global.ClassPulse || {});

  const TAB_META = {
    overview: {
      title: "Overview",
      subtitle: "Summary of your current semester attendance",
    },
    calculator: {
      title: "Attendance Calculator",
      subtitle: "Compute safe bunks, recovery targets, and future projections",
    },
    subjects: {
      title: "My Subjects",
      subtitle: "Track, update, and filter your saved courses",
    },
    analytics: {
      title: "Analytics",
      subtitle: "Interactive 3D attendance projection landscape and comparisons",
    },
    settings: {
      title: "Settings",
      subtitle: "Customize default thresholds and manage browser data",
    },
  };

  function showToast(message, type) {
    const container = document.getElementById("toast-container");
    if (!container) return;

    const toast = document.createElement("div");
    toast.className = `toast ${type ? `toast-${type}` : ""}`;
    toast.setAttribute("role", "status");
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add("toast-leaving");
      setTimeout(() => toast.remove(), 200);
    }, 3200);
  }

  function closeMobileSidebar() {
    const sidebar = document.getElementById("sidebar");
    const backdrop = document.getElementById("sidebar-backdrop");
    const openBtn = document.getElementById("sidebar-open-btn");
    if (sidebar) sidebar.classList.remove("open");
    if (backdrop) backdrop.classList.remove("visible");
    if (openBtn) openBtn.setAttribute("aria-expanded", "false");
  }

  function openMobileSidebar() {
    const sidebar = document.getElementById("sidebar");
    const backdrop = document.getElementById("sidebar-backdrop");
    const openBtn = document.getElementById("sidebar-open-btn");
    if (sidebar) sidebar.classList.add("open");
    if (backdrop) backdrop.classList.add("visible");
    if (openBtn) openBtn.setAttribute("aria-expanded", "true");
  }

  function switchTab(tabKey) {
    const targetTab = TAB_META[tabKey] ? tabKey : "overview";

    document.querySelectorAll(".nav-item[data-tab]").forEach((btn) => {
      const isActive = btn.dataset.tab === targetTab;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
    });

    document.querySelectorAll(".tab-panel").forEach((panel) => {
      const isTarget = panel.id === `panel-${targetTab}`;
      panel.hidden = !isTarget;
      panel.classList.toggle("active", isTarget);
    });

    const meta = TAB_META[targetTab];
    const titleEl = document.getElementById("topbar-title");
    const subtitleEl = document.getElementById("topbar-subtitle");
    if (titleEl) titleEl.textContent = meta.title;
    if (subtitleEl) subtitleEl.textContent = meta.subtitle;

    if (global.location.hash !== `#${targetTab}`) {
      history.replaceState(null, "", `#${targetTab}`);
    }

    closeMobileSidebar();

    if (targetTab === "analytics" && ClassPulse.refreshCharts && ClassPulse.getEnrichedSubjects) {
      requestAnimationFrame(() => {
        ClassPulse.refreshCharts(ClassPulse.getEnrichedSubjects());
        if (ClassPulse.resizeCharts) ClassPulse.resizeCharts();
      });
    }
  }

  function bindTiltCards() {
    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    document.querySelectorAll(".tilt-card").forEach((card) => {
      if (card.dataset.tiltBound === "1") return;
      card.dataset.tiltBound = "1";

      card.addEventListener("mousemove", (e) => {
        const rect = card.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const x = (e.clientX - rect.left) / rect.width - 0.5;
        const y = (e.clientY - rect.top) / rect.height - 0.5;
        const rotateX = (-y * 2.2).toFixed(2);
        const rotateY = (x * 2.2).toFixed(2);
        card.style.transform = `perspective(900px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) translateY(-2px)`;
      });

      card.addEventListener("mouseleave", () => {
        card.style.transform = "";
      });
    });
  }

  async function checkBackendHealth() {
    const dot = document.getElementById("api-health-dot");
    const label = document.getElementById("api-health-label");
    try {
      const res = await fetch("/api/health");
      if (res.ok) {
        if (dot) dot.classList.remove("offline");
        if (label) label.textContent = "Flask API Connected";
        return;
      }
    } catch (_err) {
      // Fallback handled below
    }
    if (dot) dot.classList.add("offline");
    if (label) label.textContent = "Offline Mode";
  }

  function initDateDisplay() {
    const dateEl = document.getElementById("topbar-date");
    if (!dateEl) return;
    const now = new Date();
    dateEl.textContent = now.toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }

  function initSettingsForm() {
    const form = document.getElementById("settings-form");
    const thresholdInput = document.getElementById("settings-default-threshold");
    const nameInput = document.getElementById("settings-student-name");
    const errThreshold = document.getElementById("error-settings-threshold");
    const clearBtn = document.getElementById("settings-clear-data-btn");

    const current = ClassPulse.getSettings();
    if (thresholdInput) thresholdInput.value = String(current.defaultThreshold);
    if (nameInput) nameInput.value = current.studentName;

    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (errThreshold) errThreshold.textContent = "";
        if (thresholdInput) thresholdInput.classList.remove("input-invalid");

        const thresholdVal = Number(thresholdInput.value.trim());
        if (!Number.isFinite(thresholdVal) || thresholdVal <= 0 || thresholdVal > 100) {
          if (errThreshold) {
            errThreshold.textContent = "Threshold must be greater than 0 and at most 100%.";
          }
          if (thresholdInput) thresholdInput.classList.add("input-invalid");
          return;
        }

        const studentName = (nameInput.value || "").trim() || "Student";
        ClassPulse.saveSettings({
          defaultThreshold: Number(thresholdVal.toFixed(2)),
          studentName,
        });
        showToast("Settings saved.", "success");
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        if (ClassPulse.clearAllSubjectsWithConfirm) {
          ClassPulse.clearAllSubjectsWithConfirm();
        }
      });
    }
  }

  function initNavigation() {
    document.querySelectorAll(".nav-item[data-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    document.querySelectorAll("[data-switch-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.switchTab));
    });

    document.querySelectorAll("[data-nav-link]").forEach((link) => {
      link.addEventListener("click", (e) => {
        e.preventDefault();
        switchTab(link.dataset.navLink);
      });
    });

    document.getElementById("sidebar-open-btn")?.addEventListener("click", openMobileSidebar);
    document.getElementById("sidebar-close-btn")?.addEventListener("click", closeMobileSidebar);
    document.getElementById("sidebar-backdrop")?.addEventListener("click", closeMobileSidebar);

    const hashTab = global.location.hash.replace("#", "").toLowerCase();
    switchTab(TAB_META[hashTab] ? hashTab : "overview");
  }

  ClassPulse.showToast = showToast;
  ClassPulse.switchTab = switchTab;
  ClassPulse.bindTiltCards = bindTiltCards;

  document.addEventListener("DOMContentLoaded", () => {
    initDateDisplay();
    checkBackendHealth();
    if (ClassPulse.initCalculator) ClassPulse.initCalculator();
    if (ClassPulse.initCharts) ClassPulse.initCharts();
    if (ClassPulse.initSubjects) ClassPulse.initSubjects();
    initSettingsForm();
    initNavigation();
    bindTiltCards();
  });
})(window);
