/**
 * ClassPulse — Interactive 3D Plotly & 2D Chart.js Analytics Module
 */
(function (global) {
  "use strict";

  const ClassPulse = (global.ClassPulse = global.ClassPulse || {});

  let comparisonChartInstance = null;
  let performanceChartInstance = null;
  let lastEnrichedSubjects = [];

  function syncSubjectSelector(subjects) {
    const select = document.getElementById("analytics-subject-select");
    if (!select) return null;

    const previous = select.value;
    select.innerHTML = "";

    if (subjects.length === 0) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "No subjects saved";
      select.appendChild(opt);
      select.disabled = true;
      return null;
    }

    select.disabled = false;
    subjects.forEach((subj) => {
      const opt = document.createElement("option");
      opt.value = subj.id;
      opt.textContent = `${subj.name} (${subj.current_percentage.toFixed(1)}%)`;
      select.appendChild(opt);
    });

    const match = subjects.find((s) => s.id === previous);
    select.value = match ? match.id : subjects[0].id;
    return subjects.find((s) => s.id === select.value) || subjects[0];
  }

  /**
   * Build 3D surface grid and threshold reference plane for Plotly.
   */
  function render3DAttendanceLandscape(subject) {
    const stage = document.getElementById("plotly-3d-container");
    const subtitle = document.getElementById("chart-3d-subtitle");
    const srSummary = document.getElementById("chart-3d-sr-summary");
    if (!stage || !subject) return;

    if (subtitle) {
      subtitle.textContent = `${subject.name} (${subject.attended}/${subject.total} attended, target ${subject.required}%) — drag to rotate, scroll to zoom`;
    }
    if (srSummary) {
      srSummary.textContent = `3D surface for ${subject.name}. Current attendance is ${subject.current_percentage}% against a ${subject.required}% target. Attending 10 more classes with 0 absences yields ${(((subject.attended + 10) / (subject.total + 10)) * 100).toFixed(2)}%.`;
    }

    const maxStep = 25;
    const xVals = [];
    const yVals = [];
    const zMatrix = [];
    const thresholdPlane = [];

    for (let i = 0; i <= maxStep; i += 1) {
      xVals.push(i);
      yVals.push(i);
    }

    for (let y = 0; y <= maxStep; y += 1) {
      const row = [];
      const planeRow = [];
      for (let x = 0; x <= maxStep; x += 1) {
        const pct = ((subject.attended + x) / (subject.total + x + y)) * 100;
        row.push(Number(pct.toFixed(2)));
        planeRow.push(subject.required);
      }
      zMatrix.push(row);
      thresholdPlane.push(planeRow);
    }

    if (typeof global.Plotly === "undefined") {
      render3DFallback(stage, subject);
      return;
    }

    const targetNorm = Math.max(0.05, Math.min(0.95, subject.required / 100));
    const warningNorm = Math.min(0.98, targetNorm + 0.05);

    const colorscale = [
      [0, "#D84A4A"],
      [Math.max(0.01, targetNorm - 0.02), "#E37272"],
      [targetNorm, "#D28A27"],
      [warningNorm, "#21865B"],
      [1, "#1A6B49"],
    ];

    const surfaceTrace = {
      type: "surface",
      x: xVals,
      y: yVals,
      z: zMatrix,
      cmin: 0,
      cmax: 100,
      colorscale,
      colorbar: {
        title: { text: "Attendance %", font: { size: 11, color: "#697386" } },
        thickness: 14,
        len: 0.72,
        tickfont: { size: 11, color: "#697386" },
        ticksuffix: "%",
      },
      hovertemplate:
        "<b>Future Scenario</b><br>" +
        "Additional Attended: +%{x}<br>" +
        "Additional Missed: +%{y}<br>" +
        "Resulting Attendance: <b>%{z:.2f}%</b><extra></extra>",
      contours: {
        z: {
          show: true,
          usecolormap: false,
          color: "rgba(32, 38, 52, 0.16)",
          highlightcolor: "#3156D8",
          project: { z: false },
        },
      },
    };

    const thresholdTrace = {
      type: "surface",
      x: xVals,
      y: yVals,
      z: thresholdPlane,
      showscale: false,
      opacity: 0.24,
      colorscale: [
        [0, "#3156D8"],
        [1, "#3156D8"],
      ],
      hovertemplate: `Required Threshold: <b>${subject.required}%</b><extra></extra>`,
    };

    const currentMarkerTrace = {
      type: "scatter3d",
      mode: "markers+text",
      x: [0],
      y: [0],
      z: [subject.current_percentage],
      text: [`Now (${subject.current_percentage.toFixed(1)}%)`],
      textposition: "top center",
      textfont: { size: 11, color: "#202634", family: "Inter, sans-serif" },
      marker: {
        size: 6,
        color: "#3156D8",
        line: { color: "#FFFFFF", width: 2 },
      },
      hovertemplate: `<b>Current Standing</b><br>Attendance: ${subject.current_percentage.toFixed(2)}%<extra></extra>`,
      showlegend: false,
    };

    const layout = {
      margin: { l: 0, r: 0, b: 0, t: 10 },
      paper_bgcolor: "#FFFFFF",
      font: { family: "Inter, sans-serif", color: "#202634" },
      scene: {
        bgcolor: "#F6F7F9",
        xaxis: {
          title: { text: "Additional Attended", font: { size: 11, color: "#202634" } },
          gridcolor: "#E5E8EE",
          zerolinecolor: "#D5DBE4",
          tickfont: { size: 10, color: "#697386" },
        },
        yaxis: {
          title: { text: "Additional Missed", font: { size: 11, color: "#202634" } },
          gridcolor: "#E5E8EE",
          zerolinecolor: "#D5DBE4",
          tickfont: { size: 10, color: "#697386" },
        },
        zaxis: {
          title: { text: "Attendance %", font: { size: 11, color: "#202634" } },
          range: [0, 100],
          gridcolor: "#E5E8EE",
          zerolinecolor: "#D5DBE4",
          tickfont: { size: 10, color: "#697386" },
        },
        camera: {
          eye: { x: 1.55, y: 1.55, z: 0.95 },
        },
      },
    };

    const config = {
      responsive: true,
      displaylogo: false,
      modeBarButtonsToRemove: ["toImage", "sendDataToCloud"],
    };

    global.Plotly.react(stage, [surfaceTrace, thresholdTrace, currentMarkerTrace], layout, config);
  }

  /**
   * Graceful fallback table if Plotly CDN fails to load.
   */
  function render3DFallback(stage, subject) {
    const steps = [0, 5, 10, 15, 20];
    let rows = "";
    steps.forEach((miss) => {
      const cells = steps
        .map((att) => {
          const pct = (((subject.attended + att) / (subject.total + att + miss)) * 100).toFixed(1);
          const meets = Number(pct) >= subject.required;
          return `<td style="padding:8px;border:1px solid #E5E8EE;color:${meets ? "#21865B" : "#D84A4A"};font-weight:600;">${pct}%</td>`;
        })
        .join("");
      rows += `<tr><th style="padding:8px;border:1px solid #E5E8EE;background:#F0F2F5;">+${miss} missed</th>${cells}</tr>`;
    });

    stage.innerHTML = `
      <div class="chart-fallback">
        <p style="margin-top:0;"><strong>Interactive 3D library unavailable</strong> — showing computed projection matrix for <strong>${subject.name}</strong> (target ${subject.required}%):</p>
        <table style="width:100%;border-collapse:collapse;text-align:center;background:#FFFFFF;" class="tabular">
          <thead>
            <tr>
              <th style="padding:8px;border:1px solid #E5E8EE;background:#F0F2F5;">Missed \\ Attended</th>
              ${steps.map((a) => `<th style="padding:8px;border:1px solid #E5E8EE;background:#F0F2F5;">+${a} att</th>`).join("")}
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  function renderComparisonChart(subjects) {
    const canvas = document.getElementById("chart-comparison");
    const fallback = document.getElementById("chart-comparison-fallback");
    if (!canvas) return;

    if (typeof global.Chart === "undefined") {
      canvas.hidden = true;
      if (fallback) {
        fallback.hidden = false;
        fallback.innerHTML = subjects
          .map(
            (s) =>
              `<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #E5E8EE;">
                <strong>${s.name}</strong>
                <span class="tabular">${s.current_percentage.toFixed(1)}% vs ${s.required}% target</span>
              </div>`
          )
          .join("");
      }
      return;
    }

    canvas.hidden = false;
    if (fallback) fallback.hidden = true;

    const labels = subjects.map((s) =>
      s.name.length > 18 ? `${s.name.slice(0, 16)}…` : s.name
    );
    const currentData = subjects.map((s) => s.current_percentage);
    const requiredData = subjects.map((s) => s.required);

    if (comparisonChartInstance) {
      comparisonChartInstance.destroy();
    }

    comparisonChartInstance = new global.Chart(canvas, {
      type: "bar",
      data: {
        labels,
        datasets: [
          {
            label: "Current Attendance (%)",
            data: currentData,
            backgroundColor: "#3156D8",
            borderRadius: 6,
            barPercentage: 0.72,
          },
          {
            label: "Required Target (%)",
            data: requiredData,
            backgroundColor: "#D5DBE4",
            borderRadius: 6,
            barPercentage: 0.72,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: "top",
            align: "end",
            labels: { boxWidth: 12, color: "#697386", font: { family: "Inter", size: 12 } },
          },
          tooltip: {
            callbacks: {
              afterBody(items) {
                const idx = items[0]?.dataIndex;
                if (idx === undefined) return "";
                const s = subjects[idx];
                const gap = (s.current_percentage - s.required).toFixed(2);
                const sign = Number(gap) >= 0 ? "+" : "";
                return `Gap vs Target: ${sign}${gap}%`;
              },
            },
          },
        },
        scales: {
          y: {
            beginAtZero: true,
            max: 100,
            grid: { color: "#E5E8EE" },
            ticks: { color: "#697386", callback: (v) => `${v}%` },
          },
          x: {
            grid: { display: false },
            ticks: { color: "#202634" },
          },
        },
      },
    });
  }

  function renderPerformanceChart(subjects) {
    const canvas = document.getElementById("chart-performance");
    const fallback = document.getElementById("chart-performance-fallback");
    if (!canvas) return;

    if (typeof global.Chart === "undefined") {
      canvas.hidden = true;
      if (fallback) {
        fallback.hidden = false;
        fallback.innerHTML = subjects
          .map(
            (s) =>
              `<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #E5E8EE;">
                <strong>${s.name}</strong>
                <span class="tabular">${s.current_percentage.toFixed(1)}% (${s.status_label})</span>
              </div>`
          )
          .join("");
      }
      return;
    }

    canvas.hidden = false;
    if (fallback) fallback.hidden = true;

    const sorted = subjects.slice().sort((a, b) => b.current_percentage - a.current_percentage);
    const labels = sorted.map((s) =>
      s.name.length > 22 ? `${s.name.slice(0, 20)}…` : s.name
    );
    const data = sorted.map((s) => s.current_percentage);
    const colors = sorted.map((s) => {
      if (s.status === "SAFE") return "#21865B";
      if (s.status === "WARNING") return "#D28A27";
      return "#D84A4A";
    });

    if (performanceChartInstance) {
      performanceChartInstance.destroy();
    }

    performanceChartInstance = new global.Chart(canvas, {
      type: "bar",
      data: {
        labels,
        datasets: [
          {
            label: "Attendance %",
            data,
            backgroundColor: colors,
            borderRadius: 6,
            barThickness: 22,
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label(ctx) {
                const s = sorted[ctx.dataIndex];
                return `${s.current_percentage.toFixed(2)}% (${s.status_label} • Target ${s.required}%)`;
              },
            },
          },
        },
        scales: {
          x: {
            beginAtZero: true,
            max: 100,
            grid: { color: "#E5E8EE" },
            ticks: { color: "#697386", callback: (v) => `${v}%` },
          },
          y: {
            grid: { display: false },
            ticks: { color: "#202634" },
          },
        },
      },
    });
  }

  function refreshCharts(subjects) {
    lastEnrichedSubjects = Array.isArray(subjects) ? subjects : [];
    const emptyEl = document.getElementById("analytics-empty-state");
    const gridEl = document.getElementById("analytics-charts-grid");

    const selected = syncSubjectSelector(lastEnrichedSubjects);

    if (lastEnrichedSubjects.length === 0) {
      if (emptyEl) emptyEl.hidden = false;
      if (gridEl) gridEl.hidden = true;
      return;
    }

    if (emptyEl) emptyEl.hidden = true;
    if (gridEl) gridEl.hidden = false;

    const analyticsPanel = document.getElementById("panel-analytics");
    if (analyticsPanel && analyticsPanel.hidden) {
      return;
    }

    if (selected) {
      render3DAttendanceLandscape(selected);
    }
    renderComparisonChart(lastEnrichedSubjects);
    renderPerformanceChart(lastEnrichedSubjects);
  }

  function resizeCharts() {
    const stage = document.getElementById("plotly-3d-container");
    if (stage && typeof global.Plotly !== "undefined" && stage.data) {
      global.Plotly.Plots.resize(stage);
    }
    if (comparisonChartInstance) comparisonChartInstance.resize();
    if (performanceChartInstance) performanceChartInstance.resize();
  }

  function initCharts() {
    const select = document.getElementById("analytics-subject-select");
    if (select) {
      select.addEventListener("change", () => {
        const chosen = lastEnrichedSubjects.find((s) => s.id === select.value);
        if (chosen) {
          render3DAttendanceLandscape(chosen);
        }
      });
    }

    global.addEventListener("resize", () => {
      const analyticsPanel = document.getElementById("panel-analytics");
      if (analyticsPanel && !analyticsPanel.hidden) {
        resizeCharts();
      }
    });
  }

  ClassPulse.refreshCharts = refreshCharts;
  ClassPulse.resizeCharts = resizeCharts;
  ClassPulse.initCharts = initCharts;
})(window);
