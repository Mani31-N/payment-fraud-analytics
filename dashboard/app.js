/* app.js — Interactive RiskOps Payment Failure, Risk & Fraud Anomaly Console */
(function () {
  const D = window.DASHBOARD_DATA;
  if (!D) {
    document.getElementById("metaGenerated").textContent = "Error: dashboard_data.js missing";
    return;
  }

  // Formatting helpers
  const fmtInt = n => Math.round(n).toLocaleString("en-US");
  const fmtUsd = n => {
    const sign = n < 0 ? "-" : "";
    const a = Math.abs(n);
    if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(2)}M`;
    if (a >= 1e3) return `${sign}$${(a / 1e3).toFixed(1)}k`;
    return `${sign}$${a.toFixed(0)}`;
  };
  const fmtInr = n => {
    const sign = n < 0 ? "-" : "";
    const a = Math.abs(n);
    if (a >= 1e7) return `${sign}₹${(a / 1e7).toFixed(2)}Cr`;
    if (a >= 1e5) return `${sign}₹${(a / 1e5).toFixed(2)}L`;
    if (a >= 1e3) return `${sign}₹${(a / 1e3).toFixed(1)}k`;
    return `${sign}₹${a.toFixed(0)}`;
  };
  const fmtMoney = (n, cur) => (cur === "INR" ? fmtInr(n) : fmtUsd(n));

  // State
  let activeTab = "overview";
  let ovTrendMode = "upi";
  let upiBreakDim = "bank";
  let sigFam = "upi_failure";
  let rsCliffMode = "decile";
  let coefSet = "operational";
  let econPolicyMode = "binary";
  let activeSqlFile = Object.keys(D.sql_files)[0];

  const pageMeta = {
    overview: ["Executive Overview", "Cross-rail payment failures, velocity risk signals, unsupervised anomaly detection, and fraud-friction unit economics"],
    upi: ["UPI Failure Root-Cause & SPC", "Interactive cross-filtering across 250,000 India UPI logs with Wilson 95% CIs, bank corridor heatmap & ±3σ control chart"],
    velocity: ["Card Velocity & Sessionization (SQL)", "Window-function LAG/LEAD, 24h sessionization, self-join velocity, rule cliffs & user session explorer"],
    models: ["Anomaly Detection & Model Lab", "Leaky vs non-leaky evaluation across rule audits, Logistic Regression & pure-NumPy Isolation Forests"],
    economics: ["Fraud Loss vs Customer Friction Simulator", "Exact monetary trade-off simulation: adjust chargeback multiplier, friction cost, step-up OTP & policy threshold live"],
    sqllab: ["SQL Lab & Power BI Pack", "Annotated production SQL scripts, live policy outputs, and ready-to-import star-schema CSV exports"],
  };

  document.getElementById("metaGenerated").textContent = `Built ${D.generated_at}`;

  // Navigation
  document.querySelectorAll("#mainNav .nav-item").forEach(btn => {
    btn.addEventListener("click", () => {
      activeTab = btn.dataset.tab;
      document.querySelectorAll("#mainNav .nav-item").forEach(b => b.classList.toggle("active", b === btn));
      document.querySelectorAll(".tab-panel").forEach(p => p.classList.toggle("active", p.id === `tab-${activeTab}`));
      document.getElementById("pageTitle").textContent = pageMeta[activeTab][0];
      document.getElementById("pageSubtitle").textContent = pageMeta[activeTab][1];
      renderActiveTab();
    });
  });

  // Export Summary Button
  document.getElementById("exportReportBtn").addEventListener("click", () => {
    const out = { exported_at: new Date().toISOString(), active_tab: activeTab, kpis: D.kpis, model_summary: D.models.summary, dq_audit: D.dq_audit };
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "payment_fraud_analytics_summary.json";
    a.click();
  });

  // Helper: KPI cards
  function renderKpis(containerId, items) {
    document.getElementById(containerId).innerHTML = items.map(k => `
      <div class="kpi ${k.accent || ""}">
        <div class="kpi-label">${k.label}</div>
        <div class="kpi-val">${k.value}</div>
        <div class="kpi-sub">${k.sub}</div>
      </div>
    `).join("");
  }

  // Helper: HTML Table
  function renderTable(containerId, headers, rows, rowClassFn) {
    const ths = headers.map(h => `<th class="${h.num ? "num" : ""}">${h.label}</th>`).join("");
    const trs = rows.map(r => {
      const cls = rowClassFn ? rowClassFn(r) : "";
      const tds = headers.map(h => `<td class="${h.num ? "num" : ""} ${h.wrap ? "wrap-cell" : ""}">${h.render ? h.render(r) : r[h.key]}</td>`).join("");
      return `<tr class="${cls}">${tds}</tr>`;
    }).join("");
    document.getElementById(containerId).innerHTML = `<table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`;
  }

  /* ================================================================
   * TAB 1: EXECUTIVE OVERVIEW
   * ================================================================ */
  function renderOverview() {
    const u = D.kpis.upi;
    const c = D.kpis.card;
    renderKpis("overviewKpis", [
      { label: "Total Analyzed Logs", value: fmtInt(u.txns + c.txns), sub: "250k UPI + 50k Card", accent: "" },
      { label: "UPI Gross Volume", value: fmtInr(u.gmv_inr), sub: `Avg ₹${u.avg_ticket_inr.toFixed(0)} / txn`, accent: "accent-teal" },
      { label: "UPI Failure Rate", value: `${u.fail_pct.toFixed(2)}%`, sub: `${fmtInt(u.failed)} failed · ${fmtInr(u.failed_gmv_inr)}`, accent: "accent-amber" },
      { label: "UPI Fraud Flag Rate", value: `${u.fraud_pct.toFixed(3)}%`, sub: `${u.fraud_succeeded}/480 succeeded (${fmtInr(u.fraud_gmv_inr)})`, accent: "accent-rose" },
      { label: "Card Gross Volume", value: fmtUsd(c.gmv_usd), sub: `${fmtInt(c.unique_users)} users · Avg $${c.avg_ticket_usd.toFixed(0)}`, accent: "accent-violet" },
      { label: "Card Fraud Rate", value: `${c.fraud_pct.toFixed(2)}%`, sub: `${fmtInt(c.fraud)} txns · ${fmtUsd(c.fraud_gmv_usd)}`, accent: "accent-rose" },
    ]);

    document.getElementById("ruleCalloutText").innerHTML =
      `<code>Failed_7d = 4 OR Risk_Score &gt; 0.85</code> reproduces all <strong>16,067 / 16,067</strong> fraud labels (0 FP, 0 FN). ` +
      `8,478 come from <code>Failed_7d=4</code> alone, 6,113 from <code>Risk_Score&gt;0.85</code> alone, and 1,476 from both — avoiding a naive "100% ML accuracy" trap.`;

    const wf = D.upi.welch_fail_amt;
    document.getElementById("upiSignalCalloutText").innerHTML =
      `Failed UPI txns average <strong>₹${wf.mean_a.toFixed(0)}</strong> vs <strong>₹${wf.mean_b.toFixed(0)}</strong> for success ` +
      `(<strong>+₹${wf.diff.toFixed(0)}, t = ${wf.t}</strong>). Weekend failures edge up (5.09% vs 4.89%), while most single-bank differences sit within Bernoulli noise (verified via BH-FDR).`;

    if (ovTrendMode === "upi") {
      const m = D.upi.monthly;
      Charts.comboBarLine(document.getElementById("chartOvMonthly"), {
        labels: m.map(r => r.month.slice(5) + "/24"),
        bars: m.map(r => r.txns),
        line: m.map(r => r.fail_pct),
        barLabel: "UPI Txns",
        lineLabel: "Fail Rate",
        lineColor: "#e11d48",
        lineMin: 4.3,
        lineMax: 5.7,
        tipLines: i => [
          `Volume: <b>${fmtInt(m[i].txns)}</b> (${fmtInr(m[i].gmv)})`,
          `Failed: <b>${fmtInt(m[i].failed)}</b> (${m[i].fail_pct.toFixed(2)}%)`,
          `Failed GMV: ${fmtInr(m[i].failed_gmv)}`,
          `Fraud: ${m[i].fraud} (${m[i].fraud_pct.toFixed(3)}%)`,
        ],
      });
    } else {
      const m = D.card.monthly;
      Charts.comboBarLine(document.getElementById("chartOvMonthly"), {
        labels: m.map(r => r.month.slice(5) + "/23"),
        bars: m.map(r => r.txns),
        line: m.map(r => r.fraud_pct),
        barLabel: "Card Txns",
        lineLabel: "Fraud Rate",
        lineColor: "#7c3aed",
        lineMin: 29,
        lineMax: 35,
        tipLines: i => [
          `Volume: <b>${fmtInt(m[i].txns)}</b> (${fmtUsd(m[i].gmv)})`,
          `Fraud: <b>${fmtInt(m[i].fraud)}</b> (${m[i].fraud_pct.toFixed(2)}%)`,
          `Fraud GMV: ${fmtUsd(m[i].fraud_gmv)}`,
        ],
      });
    }

    const rd = D.card.rule_decomp;
    const rdLabels = rd.map(r => {
      if (r.rule_segment.includes("Both")) return "Both Rules";
      if (r.rule_segment.includes("Only: Failed")) return "Fc7 = 4 Only";
      if (r.rule_segment.includes("Only: Risk")) return "RS > 0.85 Only";
      return "Neither Rule";
    });
    Charts.barChart(document.getElementById("chartOvRuleDecomp"), {
      labels: rdLabels,
      values: rd.map(r => r.txn_count),
      colors: ["#e11d48", "#f43f5e", "#7c3aed", "#0d9488"],
      yFmt: v => Charts.fmtShort(v),
      tipLines: i => [
        `Segment: <b>${rd[i].rule_segment}</b>`,
        `Txns: ${fmtInt(rd[i].txn_count)} (${rd[i].share_of_txns_pct}%)`,
        `Fraud Rate: <b>${rd[i].fraud_rate_pct.toFixed(1)}%</b>`,
        `Fraud GMV: ${fmtUsd(rd[i].fraud_gmv_usd)}`,
      ],
    });

    renderTable("tblUnifiedRails", [
      { label: "Source", key: "source_dataset" },
      { label: "Payment Rail", key: "payment_rail", render: r => `<strong>${r.payment_rail}</strong>` },
      { label: "Curr", key: "currency", render: r => `<span class="status-badge ${r.currency === "INR" ? "sb-info" : "sb-muted"}">${r.currency}</span>` },
      { label: "Transactions", num: true, render: r => fmtInt(r.txn_count) },
      { label: "Gross Volume", num: true, render: r => fmtMoney(r.gross_volume, r.currency) },
      { label: "Avg Ticket", num: true, render: r => r.currency === "INR" ? `₹${r.avg_ticket.toFixed(0)}` : `$${r.avg_ticket.toFixed(2)}` },
      { label: "Failure Rate", num: true, render: r => r.failure_rate_pct === null ? `<span style="color:#94a3b8">N/A*</span>` : `${r.failure_rate_pct.toFixed(2)}%` },
      { label: "Fraud Count", num: true, render: r => fmtInt(r.fraud_count) },
      { label: "Fraud Rate", num: true, render: r => r.currency === "INR" ? `${r.fraud_rate_pct.toFixed(3)}%` : `${r.fraud_rate_pct.toFixed(2)}%` },
      { label: "Fraud GMV", num: true, render: r => fmtMoney(r.fraud_volume, r.currency) },
    ], D.unified_rails);

    renderTable("tblDqAudit", [
      { label: "Status", render: r => `<span class="status-badge ${r.status === "PASS" ? "sb-pass" : r.status === "WARN" ? "sb-warn" : "sb-info"}">${r.status}</span>` },
      { label: "Dataset", key: "dataset", render: r => `<code>${r.dataset}</code>` },
      { label: "Check", key: "check_name" },
      { label: "Metric", num: true, render: r => r.check_name === "row_count" ? fmtInt(r.metric_value) : `${r.metric_value}%` },
      { label: "Issues", num: true, render: r => fmtInt(r.issue_count) },
      { label: "Notes", key: "notes" },
    ], D.dq_audit);
  }

  document.querySelectorAll("#ovTrendToggle button").forEach(b => {
    b.addEventListener("click", () => {
      ovTrendMode = b.dataset.mode;
      document.querySelectorAll("#ovTrendToggle button").forEach(x => x.classList.toggle("active", x === b));
      renderOverview();
    });
  });

  /* ================================================================
   * TAB 2: UPI FAILURE & SPC
   * ================================================================ */
  function initUpiFilters() {
    const dims = D.upi.cube_dims;
    const fill = (id, vals) => {
      const sel = document.getElementById(id);
      vals.forEach((v, i) => {
        const opt = document.createElement("option");
        opt.value = String(i);
        opt.textContent = v;
        sel.appendChild(opt);
      });
      sel.addEventListener("change", renderUpiFiltered);
    };
    fill("fSenderBank", dims.sender_bank);
    fill("fMerchant", dims.merchant_category);
    fill("fNetwork", dims.network_type);
    fill("fDevice", dims.device_type);
    fill("fState", dims.sender_state);
    document.getElementById("fWeekend").addEventListener("change", renderUpiFiltered);
    document.getElementById("resetUpiFilters").addEventListener("click", () => {
      ["fSenderBank", "fMerchant", "fNetwork", "fDevice", "fState", "fWeekend"].forEach(id => {
        document.getElementById(id).value = "ALL";
      });
      renderUpiFiltered();
    });
  }

  function renderUpiFiltered() {
    const fb = document.getElementById("fSenderBank").value;
    const fm = document.getElementById("fMerchant").value;
    const fn = document.getElementById("fNetwork").value;
    const fd = document.getElementById("fDevice").value;
    const fs = document.getElementById("fState").value;
    const fw = document.getElementById("fWeekend").value;

    let n = 0, fa = 0, fr = 0, gmv = 0, faGmv = 0, frGmv = 0;
    const buckets = {};
    const dimIdx = { bank: 0, cat: 1, net: 2, state: 4 }[upiBreakDim];
    const dimNames = {
      bank: D.upi.cube_dims.sender_bank,
      cat: D.upi.cube_dims.merchant_category,
      net: D.upi.cube_dims.network_type,
      state: D.upi.cube_dims.sender_state,
    }[upiBreakDim];

    for (const r of D.upi.cube) {
      if (fb !== "ALL" && r[0] !== +fb) continue;
      if (fm !== "ALL" && r[1] !== +fm) continue;
      if (fn !== "ALL" && r[2] !== +fn) continue;
      if (fd !== "ALL" && r[3] !== +fd) continue;
      if (fs !== "ALL" && r[4] !== +fs) continue;
      if (fw !== "ALL" && r[5] !== +fw) continue;
      n += r[6]; fa += r[7]; fr += r[8]; gmv += r[9]; faGmv += r[10]; frGmv += r[11];
      const key = r[dimIdx];
      if (!buckets[key]) buckets[key] = [0, 0, 0, 0];
      buckets[key][0] += r[6];
      buckets[key][1] += r[7];
      buckets[key][2] += r[8];
      buckets[key][3] += r[10];
    }

    const failPct = n ? (fa / n) * 100 : 0;
    const fraudPct = n ? (fr / n) * 100 : 0;
    const deltaBps = (failPct - 4.95) * 100;
    renderKpis("upiFilteredKpis", [
      { label: "Filtered Txns", value: fmtInt(n), sub: `${((n / 250000) * 100).toFixed(1)}% of UPI volume`, accent: "" },
      { label: "Filtered GMV", value: fmtInr(gmv), sub: `Avg ₹${n ? (gmv / n).toFixed(0) : 0}`, accent: "accent-teal" },
      { label: "Failure Rate", value: `${failPct.toFixed(2)}%`, sub: `${deltaBps >= 0 ? "+" : ""}${deltaBps.toFixed(1)} bps vs base`, accent: deltaBps > 15 ? "accent-rose" : "accent-amber" },
      { label: "Failed GMV at Risk", value: fmtInr(faGmv), sub: `${fmtInt(fa)} dropped txns`, accent: "accent-rose" },
      { label: "Flagged Fraud", value: `${fraudPct.toFixed(3)}%`, sub: `${fmtInt(fr)} txns · ${fmtInr(frGmv)}`, accent: "accent-violet" },
    ]);

    const items = Object.entries(buckets).map(([k, v]) => ({
      label: dimNames[+k],
      value: v[0] ? (v[1] / v[0]) * 100 : 0,
      txns: v[0], failed: v[1], fraud: v[2], failedGmv: v[3],
      color: (v[1] / Math.max(v[0], 1)) * 100 > 5.05 ? "#e11d48" : (v[1] / Math.max(v[0], 1)) * 100 < 4.85 ? "#0d9488" : "#2563eb",
    })).sort((a, b) => b.value - a.value);

    Charts.hBarChart(document.getElementById("chartUpiSlice"), {
      items,
      valFmt: v => v.toFixed(2) + "%",
      refLine: 4.95,
      tipLines: d => [
        `Txns: ${fmtInt(d.txns)}`,
        `Failed: <b>${fmtInt(d.failed)}</b> (${d.value.toFixed(2)}%)`,
        `Failed GMV: ${fmtInr(d.failedGmv)}`,
        `Fraud: ${d.fraud} (${(d.fraud / Math.max(d.txns, 1) * 100).toFixed(3)}%)`,
      ],
    });
  }

  function renderUpi() {
    renderUpiFiltered();
    Charts.spcChart(document.getElementById("chartUpiSpc"), D.upi.daily_spc);

    const breaches = D.upi.daily_spc.filter(r => r.spc_status !== "IN_CONTROL");
    document.getElementById("spcBreachStrip").innerHTML =
      `<strong>Out-of-Control / Warning Days (${breaches.length}):</strong> ` +
      breaches.map(b => `<span class="pill ${b.spc_status.startsWith("BREACH_HIGH") ? "pill-rose" : b.spc_status.startsWith("BREACH_LOW") ? "pill-teal" : "pill-warn"}">${b.tx_date}: ${b.failure_rate_pct.toFixed(2)}% (${b.spc_status === "BREACH_HIGH_3S" ? "+3σ" : b.spc_status === "BREACH_LOW_3S" ? "-3σ" : "+2σ"})</span>`).join("");

    Charts.corridorHeatmap(document.getElementById("chartUpiHeatmap"), D.upi.corridors, 4.95);

    const h = D.upi.hourly;
    Charts.comboBarLine(document.getElementById("chartUpiHourly"), {
      labels: h.map(r => String(r.hour_of_day).padStart(2, "0")),
      bars: h.map(r => r.txn_count),
      line: h.map(r => r.failure_rate_pct),
      barColor: "#cbd5e1",
      barHighlight: i => i < 6 ? "#fde68a" : "#cbd5e1",
      lineColor: "#2563eb",
      lineMin: 4.3,
      lineMax: 5.7,
      tipLines: i => [
        `Bucket: ${h[i].hour_bucket}`,
        `Txns: <b>${fmtInt(h[i].txn_count)}</b> (${h[i].volume_share_pct}%)`,
        `Failure Rate: <b>${h[i].failure_rate_pct.toFixed(2)}%</b>`,
        `Fraud Rate: ${h[i].fraud_rate_pct.toFixed(3)}% (${h[i].fraud_count})`,
        `Failed GMV: ${fmtInr(h[i].failed_gmv_inr)}`,
      ],
    });

    const tiers = D.upi.amount_tiers;
    Charts.comboBarLine(document.getElementById("chartUpiAmtTiers"), {
      labels: tiers.map(r => r.amount_tier),
      bars: tiers.map(r => r.txns),
      line: tiers.map(r => r.fail_pct),
      lineColor: "#e11d48",
      lineMin: 4.4,
      lineMax: 6.1,
      tipLines: i => [
        `Txns: ${fmtInt(tiers[i].txns)} (avg ₹${tiers[i].avg_amt})`,
        `Failure Rate: <b>${tiers[i].fail_pct.toFixed(2)}%</b> [${tiers[i].fail_ci_low}–${tiers[i].fail_ci_high}%]`,
        `Fraud Rate: <b>${tiers[i].fraud_pct.toFixed(3)}%</b> (${tiers[i].fraud})`,
      ],
    });

    const ag = D.upi.age_groups;
    Charts.barChart(document.getElementById("chartUpiAge"), {
      labels: ag.map(r => r.age_group),
      values: ag.map(r => r.fraud_pct),
      colors: ag.map(r => r.fraud_pct >= 0.21 ? "#e11d48" : r.fraud_pct <= 0.14 ? "#0d9488" : "#2563eb"),
      yFmt: v => v.toFixed(3) + "%",
      refLine: 0.192,
      refLabel: "Base 0.192%",
      tipLines: i => [
        `Txns: ${fmtInt(ag[i].txns)} (avg ₹${ag[i].avg_amt})`,
        `Fraud Rate: <b>${ag[i].fraud_pct.toFixed(3)}%</b> (${ag[i].fraud} txns)`,
        `Failure Rate: ${ag[i].fail_pct.toFixed(2)}%`,
      ],
    });

    const nd = [...D.upi.network_device].sort((a, b) => b.failure_rate_pct - a.failure_rate_pct);
    renderTable("tblNetDevice", [
      { label: "Network", key: "network_type" },
      { label: "Device", key: "device_type" },
      { label: "Txns", num: true, render: r => fmtInt(r.txn_count) },
      { label: "Fail Rate", num: true, render: r => `<strong>${r.failure_rate_pct.toFixed(2)}%</strong>` },
      { label: "Failed GMV", num: true, render: r => fmtInr(r.failed_gmv_inr) },
      { label: "Fraud Rate", num: true, render: r => `${r.fraud_rate_pct.toFixed(3)}%` },
    ], nd, r => r.failure_rate_pct > 5.2 ? "row-alert" : "");

    renderSigTable();
  }

  function renderSigTable() {
    const rows = D.stats[sigFam];
    renderTable("tblSigTests", [
      { label: "Feature", key: "feature", render: r => `<strong>${r.feature}</strong>` },
      { label: "χ²", num: true, render: r => r.chi2.toFixed(2) },
      { label: "df", num: true, key: "df" },
      { label: "Cramér's V", num: true, render: r => r.cramers_v.toFixed(4) },
      { label: "Raw p", num: true, render: r => r.p_value < 0.001 ? r.p_value.toExponential(1) : r.p_value.toFixed(4) },
      { label: "BH-FDR q", num: true, render: r => r.q_fdr < 0.001 ? r.q_fdr.toExponential(1) : r.q_fdr.toFixed(4) },
      { label: "Highest Group", key: "top_group" },
      { label: "Lowest Group", key: "low_group" },
      { label: "Verdict", render: r => {
        const cls = r.verdict.startsWith("Strong") ? "sb-fail" : r.verdict.startsWith("Significant") ? "sb-warn" : r.verdict.startsWith("Borderline") ? "sb-info" : "sb-muted";
        return `<span class="status-badge ${cls}">${r.verdict}</span>`;
      }},
    ], rows);
  }

  document.querySelectorAll("#upiBreakToggle button").forEach(b => {
    b.addEventListener("click", () => {
      upiBreakDim = b.dataset.dim;
      document.querySelectorAll("#upiBreakToggle button").forEach(x => x.classList.toggle("active", x === b));
      renderUpiFiltered();
    });
  });
  document.querySelectorAll("#sigToggle button").forEach(b => {
    b.addEventListener("click", () => {
      sigFam = b.dataset.fam;
      document.querySelectorAll("#sigToggle button").forEach(x => x.classList.toggle("active", x === b));
      renderSigTable();
    });
  });

  /* ================================================================
   * TAB 3: VELOCITY & SESSIONS
   * ================================================================ */
  function initUserSelect() {
    const sel = document.getElementById("userTimelineSelect");
    const byUser = {};
    D.card.user_timelines.forEach(r => {
      if (!byUser[r.user_id]) byUser[r.user_id] = [];
      byUser[r.user_id].push(r);
    });
    Object.keys(byUser).sort().forEach(uid => {
      const txns = byUser[uid];
      const geo = txns.filter(t => t.rapid_geo_jump_24h).length;
      const fr = txns.filter(t => t.fraud_label).length;
      const opt = document.createElement("option");
      opt.value = uid;
      opt.textContent = `${uid} (${txns.length} txns · ${geo} geo-jumps · ${fr} fraud)`;
      sel.appendChild(opt);
    });
    sel.addEventListener("change", renderUserTimeline);
  }

  function renderUserTimeline() {
    const uid = document.getElementById("userTimelineSelect").value;
    const rows = D.card.user_timelines.filter(r => r.user_id === uid);
    const sessions = new Set(rows.map(r => r.session_id_24h)).size;
    const devSw = rows.filter(r => r.device_switch_flag).length;
    const geo = rows.filter(r => r.rapid_geo_jump_24h).length;
    const fr = rows.filter(r => r.fraud_label).length;
    const tot = rows.reduce((s, r) => s + r.amount, 0);
    document.getElementById("userSessionSummary").innerHTML =
      `<span><strong>User:</strong> <code>${uid}</code></span>` +
      `<span><strong>24h Sessions:</strong> ${sessions}</span>` +
      `<span><strong>Total Spend:</strong> ${fmtUsd(tot)}</span>` +
      `<span><strong>Device Switches:</strong> ${devSw}</span>` +
      `<span><strong>Rapid Geo-Jumps (&lt;24h):</strong> <span class="status-badge ${geo ? "sb-fail" : "sb-pass"}">${geo}</span></span>` +
      `<span><strong>Fraud Labels:</strong> ${fr} / ${rows.length}</span>`;

    renderTable("tblUserTimeline", [
      { label: "Session", render: r => `<code>${r.session_id_24h.split("_")[2]}</code>` },
      { label: "Timestamp", key: "timestamp_iso" },
      { label: "Gap (h)", num: true, render: r => r.hours_since_prev_tx === null ? "—" : r.hours_since_prev_tx < 24 ? `<strong style="color:#e11d48">${r.hours_since_prev_tx}h</strong>` : `${r.hours_since_prev_tx}h` },
      { label: "Amount", num: true, render: r => `$${r.amount.toFixed(2)}` },
      { label: "Type", key: "transaction_type" },
      { label: "Device", render: r => `${r.device_type}${r.device_switch_flag ? " ⇄" : ""}` },
      { label: "Location", render: r => `${r.location}${r.rapid_geo_jump_24h ? " ⚠" : ""}` },
      { label: "Fc7", num: true, render: r => r.fc7 === 4 ? `<span class="status-badge sb-fail">4</span>` : r.fc7 },
      { label: "Risk Score", num: true, render: r => r.risk_score > 0.85 ? `<strong style="color:#e11d48">${r.risk_score.toFixed(3)}</strong>` : r.risk_score.toFixed(3) },
      { label: "IF (Op)", num: true, render: r => r.if_op_score.toFixed(3) },
      { label: "Label", render: r => r.fraud_label ? `<span class="status-badge sb-fail">FRAUD</span>` : `<span class="status-badge sb-pass">LEGIT</span>` },
    ], rows, r => r.rapid_geo_jump_24h ? "row-alert" : "");
  }

  function renderVelocity() {
    const vs = D.card.velocity_stats;
    renderKpis("velKpis", [
      { label: "Unique Users", value: fmtInt(vs.unique_users), sub: `${fmtInt(vs.total_sessions_24h)} SQL sessions (24h)`, accent: "" },
      { label: "Rapid Repeats (<24h)", value: fmtInt(vs.rapid_24h_txns), sub: `${vs.rapid_1h_txns} within < 1 hour`, accent: "accent-amber" },
      { label: "Rapid Geo-Jumps", value: fmtInt(vs.rapid_geo_jumps_24h), sub: "Location changed < 24h", accent: "accent-rose" },
      { label: "Device Switches", value: fmtInt(vs.device_switches), sub: "67.2% of sequential pairs", accent: "accent-violet" },
      { label: "Unusual Ticket (≥2×)", value: fmtInt(vs.unusual_ticket_2x), sub: `${fmtInt(vs.unusual_ticket_3x)} at ≥3× 7d avg`, accent: "accent-teal" },
    ]);

    Charts.barChart(document.getElementById("chartCardFc7"), {
      labels: D.card.fc7.map(r => `${r.fc7} fails`),
      values: D.card.fc7.map(r => r.fraud_pct),
      colors: D.card.fc7.map(r => r.fc7 === 4 ? "#e11d48" : "#2563eb"),
      maxVal: 112,
      tipLines: i => {
        const r = D.card.fc7[i];
        return [`Txns: ${fmtInt(r.txns)}`, `Fraud: <b>${fmtInt(r.fraud)} (${r.fraud_pct}%)</b>`, `Fraud GMV: ${fmtUsd(r.fraud_gmv)}`];
      },
    });

    if (rsCliffMode === "decile") {
      Charts.barChart(document.getElementById("chartCardRsCliff"), {
        labels: D.card.risk_score_bins.map(r => r.label),
        values: D.card.risk_score_bins.map(r => r.fraud_pct),
        colors: D.card.risk_score_bins.map(r => r.bin_idx === 9 ? "#e11d48" : r.bin_idx === 8 ? "#d97706" : "#64748b"),
        maxVal: 112,
        rotate: true,
        tipLines: i => {
          const r = D.card.risk_score_bins[i];
          return [`Txns: ${fmtInt(r.txns)}`, `Fraud: <b>${fmtInt(r.fraud)} (${r.fraud_pct}%)</b>`, `Fraud GMV: ${fmtUsd(r.fraud_gmv)}`];
        },
      });
    } else {
      Charts.barChart(document.getElementById("chartCardRsCliff"), {
        labels: D.card.risk_score_cliff.map(r => r.bin),
        values: D.card.risk_score_cliff.map(r => r.fraud_pct),
        colors: D.card.risk_score_cliff.map(r => parseFloat(r.bin) >= 0.85 ? "#e11d48" : "#0d9488"),
        maxVal: 112,
        rotate: true,
        tipLines: i => {
          const r = D.card.risk_score_cliff[i];
          return [`Bin ${r.bin} (fc < 4 only)`, `Txns: ${fmtInt(r.txns)}`, `Fraud: <b>${fmtInt(r.fraud)} (${r.fraud_pct}%)</b>`];
        },
      });
    }

    const order = ["< 1 hr", "1–24 hrs", "1–7 days", "7+ days", "First Txn"];
    const vSorted = order.map(k => D.card.velocity_summary.find(x => x.inter_tx_gap_bucket === k)).filter(Boolean);
    Charts.comboBarLine(document.getElementById("chartVelGaps"), {
      labels: vSorted.map(r => r.inter_tx_gap_bucket),
      bars: vSorted.map(r => r.txn_count),
      line: vSorted.map(r => r.fraud_rate_pct),
      lineColor: "#7c3aed",
      lineMin: 28,
      lineMax: 36,
      tipLines: i => {
        const r = vSorted[i];
        return [
          `Txns: <b>${fmtInt(r.txn_count)}</b> (${fmtUsd(r.total_amount_usd)})`,
          `Fraud Rate: ${r.fraud_rate_pct}%`,
          `Device Switch: ${r.device_switch_pct}% · Loc Switch: ${r.location_switch_pct}%`,
        ];
      },
    });

    renderTable("tblUpiAnomalies", [
      { label: "IF", num: true, render: r => `<strong style="color:#e11d48">${r.if_score.toFixed(3)}</strong>` },
      { label: "INR", num: true, render: r => `₹${r.amount_inr.toLocaleString("en-IN")}` },
      { label: "Z", num: true, render: r => `+${r.amt_z.toFixed(1)}σ` },
      { label: "Net/Dev", render: r => `${r.network_type}/${r.device_type}` },
      { label: "Hr", num: true, render: r => `${String(r.hour_of_day).padStart(2, "0")}` },
      { label: "Corridor", render: r => `${r.sender_bank.replace(" Bank","")}→${r.receiver_bank.replace(" Bank","")}` },
      { label: "St", render: r => `<span class="status-badge ${r.transaction_status === "FAILED" ? "sb-fail" : "sb-pass"}">${r.transaction_status === "FAILED" ? "FAIL" : "OK"}</span>` },
      { label: "Frd", render: r => r.fraud_flag ? `<span class="status-badge sb-fail">1</span>` : "0" },
    ], D.upi.top_anomalies);

    renderUserTimeline();
  }

  document.querySelectorAll("#rsCliffToggle button").forEach(b => {
    b.addEventListener("click", () => {
      rsCliffMode = b.dataset.mode;
      document.querySelectorAll("#rsCliffToggle button").forEach(x => x.classList.toggle("active", x === b));
      renderVelocity();
    });
  });

  /* ================================================================
   * TAB 4: ANOMALY & MODEL LAB
   * ================================================================ */
  function renderModels() {
    renderTable("tblModelSummary", [
      { label: "Model / Policy", render: r => `<strong>${r.name}</strong>` },
      { label: "Dataset", key: "dataset" },
      { label: "Paradigm", render: r => {
        const cls = r.type.includes("Leak") ? "sb-fail" : r.type.includes("Unsupervised") ? "sb-info" : r.type.includes("Supervised") ? "sb-pass" : "sb-warn";
        return `<span class="status-badge ${cls}">${r.type}</span>`;
      }},
      { label: "ROC-AUC", num: true, render: r => `<strong>${r.roc_auc.toFixed(4)}</strong>` },
      { label: "PR-AUC", num: true, render: r => r.pr_auc.toFixed(r.dataset.includes("UPI") ? 5 : 4) },
      { label: "Analytical Takeaway", key: "notes", wrap: true },
    ], D.models.summary);

    const rocSpecs = [
      ["card_lr_op", "LogReg (Op, no RS)", "#0d9488", 2.4, ""],
      ["card_hybrid", "Hybrid (IF+Fc7)", "#2563eb", 2.4, ""],
      ["card_rs_policy", "Risk_Score Only", "#e11d48", 2.2, ""],
      ["card_if_op", "IF (Operational)", "#d97706", 2.0, "5,3"],
      ["card_if_beh", "IF (Beh Only)", "#64748b", 1.7, "3,3"],
      ["upi_if", "UPI IF (250k)", "#7c3aed", 1.8, "2,3"],
    ];
    Charts.multiLineChart(document.getElementById("chartRoc"), {
      series: rocSpecs.map(([k, name, color, width, dash]) => ({
        name, color, width, dash,
        points: D.models.roc_curves[k].map(p => ({ x: p.fpr, y: p.tpr, tip: [`FPR: ${(p.fpr * 100).toFixed(1)}%`, `TPR (Recall): ${(p.tpr * 100).toFixed(1)}%`, `Precision: ${(p.prec * 100).toFixed(1)}%`, `Thr: ${p.thr}`] })),
      })),
      xMin: 0, xMax: 1, yMin: 0, yMax: 1,
      xLabel: "False Positive Rate (Customer Friction)",
      diagonal: true,
    });

    const hk = document.getElementById("histModelSelect").value;
    Charts.densityHistogram(document.getElementById("chartHist"), D.models.histograms[hk]);

    const coefs = D.models.lr_coefs[coefSet];
    Charts.hBarChart(document.getElementById("chartCoefs"), {
      items: coefs.map(c => ({ label: c.feature, value: c.coef, color: c.coef >= 0 ? "#e11d48" : "#2563eb" })),
      diverging: true,
      valFmt: v => (v >= 0 ? "+" : "") + v.toFixed(3),
      tipLines: d => [`Std. Coefficient: <b>${d.value >= 0 ? "+" : ""}${d.value.toFixed(4)}</b>`, d.value >= 0 ? "Increases predicted fraud odds" : "Decreases predicted fraud odds"],
    });
  }

  document.getElementById("histModelSelect").addEventListener("change", () => {
    Charts.densityHistogram(document.getElementById("chartHist"), D.models.histograms[document.getElementById("histModelSelect").value]);
  });
  document.querySelectorAll("#coefToggle button").forEach(b => {
    b.addEventListener("click", () => {
      coefSet = b.dataset.set;
      document.querySelectorAll("#coefToggle button").forEach(x => x.classList.toggle("active", x === b));
      renderModels();
    });
  });

  /* ================================================================
   * TAB 5: FRAUD LOSS VS CUSTOMER FRICTION ECONOMICS SIMULATOR
   * ================================================================ */
  function econCurrency(modelId) { return modelId === "upi_if" ? "INR" : "USD"; }

  function syncEconUnitDefaults() {
    const cur = econCurrency(document.getElementById("econModel").value);
    const fpEl = document.getElementById("econFpCost");
    const rvEl = document.getElementById("econRevCost");
    if (cur === "INR") {
      fpEl.min = 50; fpEl.max = 1000; fpEl.step = 25; fpEl.value = 250;
      rvEl.min = 10; rvEl.max = 200; rvEl.step = 10; rvEl.value = 40;
    } else {
      fpEl.min = 5; fpEl.max = 120; fpEl.step = 1; fpEl.value = 60;
      rvEl.min = 0.5; rvEl.max = 15; rvEl.step = 0.5; rvEl.value = 3;
    }
    const pts = D.models.sweeps[document.getElementById("econModel").value];
    const slider = document.getElementById("econThrIdx");
    slider.max = String(pts.length - 1);
    slider.value = String(findOptimalIndex(pts).idx);
  }

  function calcPointEcon(pt, nextLowPt, cbMult, fpCost, revCost, passRate, mode) {
    // 2-tier binary: everything above threshold is hard-blocked
    const fraudPrevented = pt.tp_amt * cbMult;
    const missedFraud = pt.fn_amt * cbMult;
    if (mode === "binary" || !nextLowPt) {
      const fpFriction = pt.fp * fpCost;
      const revCostTot = 0;
      const net = fraudPrevented - missedFraud - fpFriction;
      return { fraudPrevented, missedFraud, fpFriction, revCostTot, net, stepTp: 0, stepFp: 0, savedByOtp: 0 };
    }
    // 3-tier: block above pt.thr; step-up OTP band between nextLowPt.thr and pt.thr!
    const stepTp = Math.max(0, nextLowPt.tp - pt.tp);
    const stepFp = Math.max(0, nextLowPt.fp - pt.fp);
    const stepTpAmt = Math.max(0, nextLowPt.tp_amt - pt.tp_amt);
    // Assume OTP catches 80% of fraud in grey zone while letting `passRate` of legit pass cleanly
    const otpFraudPrevented = stepTpAmt * 0.80 * cbMult;
    const totalPrev = fraudPrevented + otpFraudPrevented;
    const totalMissed = Math.max(0, (pt.tp_amt + pt.fn_amt) * cbMult - totalPrev);
    const fpFriction = pt.fp * fpCost + stepFp * (1 - passRate) * fpCost;
    const revCostTot = (stepTp + stepFp) * revCost;
    const net = totalPrev - totalMissed - fpFriction - revCostTot;
    return { fraudPrevented: totalPrev, missedFraud: totalMissed, fpFriction, revCostTot, net, stepTp, stepFp, savedByOtp: stepFp * passRate };
  }

  function findOptimalIndex(pts) {
    const cbMult = parseFloat(document.getElementById("econCbMult").value);
    const fpCost = parseFloat(document.getElementById("econFpCost").value);
    const revCost = parseFloat(document.getElementById("econRevCost").value);
    const passRate = parseFloat(document.getElementById("econPassRate").value) / 100;
    let bestIdx = 0, bestNet = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const bandPt = i >= 6 ? pts[i - 6] : pts[0];
      const e = calcPointEcon(pts[i], bandPt, cbMult, fpCost, revCost, passRate, econPolicyMode);
      if (e.net > bestNet) { bestNet = e.net; bestIdx = i; }
    }
    return { idx: bestIdx, net: bestNet };
  }

  function renderEconomics() {
    const modelId = document.getElementById("econModel").value;
    const cur = econCurrency(modelId);
    const pts = D.models.sweeps[modelId];
    const slider = document.getElementById("econThrIdx");
    const idx = Math.min(parseInt(slider.value, 10), pts.length - 1);
    const cbMult = parseFloat(document.getElementById("econCbMult").value);
    const fpCost = parseFloat(document.getElementById("econFpCost").value);
    const revCost = parseFloat(document.getElementById("econRevCost").value);
    const passRate = parseFloat(document.getElementById("econPassRate").value) / 100;

    document.getElementById("reviewCostWrap").style.display = econPolicyMode === "tiered" ? "flex" : "none";
    document.getElementById("passRateWrap").style.display = econPolicyMode === "tiered" ? "flex" : "none";

    const sym = cur === "INR" ? "₹" : "$";
    document.getElementById("econCbVal").textContent = `${cbMult.toFixed(1)}×`;
    document.getElementById("econFpVal").textContent = `${sym}${fpCost}`;
    document.getElementById("econRevVal").textContent = `${sym}${revCost}`;
    document.getElementById("econPassVal").textContent = `${Math.round(passRate * 100)}%`;

    const pt = pts[idx];
    const bandPt = idx >= 6 ? pts[idx - 6] : pts[0];
    const econ = calcPointEcon(pt, bandPt, cbMult, fpCost, revCost, passRate, econPolicyMode);
    document.getElementById("econThrVal").textContent = pt.thr.toFixed(3);
    document.getElementById("econThrSub").textContent = `Flags ${pt.flag_rate.toFixed(1)}% of txns · Precision ${pt.precision.toFixed(1)}% · Recall ${pt.recall.toFixed(1)}%`;

    // Sweep curve
    const netSeries = pts.map((p, i) => {
      const bp = i >= 6 ? pts[i - 6] : pts[0];
      const e = calcPointEcon(p, bp, cbMult, fpCost, revCost, passRate, econPolicyMode);
      return {
        x: p.thr, y: e.net,
        tip: [
          `Threshold: <b>${p.thr.toFixed(3)}</b> (flags ${p.flag_rate}%)`,
          `Net Value: <b>${fmtMoney(e.net, cur)}</b>`,
          `Fraud Prevented: ${fmtMoney(e.fraudPrevented, cur)}`,
          `Missed Fraud: -${fmtMoney(e.missedFraud, cur)}`,
          `FP Friction: -${fmtMoney(e.fpFriction, cur)}`,
        ],
      };
    });
    const opt = findOptimalIndex(pts);
    const optPt = pts[opt.idx];
    document.getElementById("econOptBadge").textContent = `Optimal Thr: ${optPt.thr.toFixed(3)} (${fmtMoney(opt.net, cur)})`;

    renderKpis("econKpis", [
      { label: "Fraud Loss Prevented", value: fmtMoney(econ.fraudPrevented, cur), sub: `${fmtInt(pt.tp)} fraud blocked (${pt.recall.toFixed(1)}% rec)`, accent: "accent-teal" },
      { label: "FP Friction Cost", value: fmtMoney(econ.fpFriction, cur), sub: `${fmtInt(pt.fp)} legit txns hit`, accent: "accent-amber" },
      { label: "Missed Fraud Loss", value: fmtMoney(econ.missedFraud, cur), sub: `${fmtInt(pt.fn)} fraud missed`, accent: "accent-rose" },
      { label: "Net Economic Value", value: fmtMoney(econ.net, cur), sub: `Gap vs optimal: ${fmtMoney(econ.net - opt.net, cur)}`, accent: econ.net >= 0 ? "accent-teal" : "accent-rose" },
    ]);

    const ys = netSeries.map(p => p.y);
    Charts.multiLineChart(document.getElementById("chartEconCurve"), {
      series: [{ name: "Net Economic Value", color: "#2563eb", width: 2.5, points: netSeries }],
      xMin: pts[0].thr, xMax: pts[pts.length - 1].thr,
      yMin: Math.min(...ys) * (Math.min(...ys) < 0 ? 1.1 : 0.9),
      yMax: Math.max(...ys) * (Math.max(...ys) > 0 ? 1.12 : 0.9),
      xFmt: v => v.toFixed(2),
      yFmt: v => fmtMoney(v, cur),
      xLabel: "Score Cutoff Threshold",
      zeroLine: true,
      optX: optPt.thr, optY: opt.net, optLabel: `Peak ${optPt.thr.toFixed(2)}`,
      vLineX: pt.thr, vLineLabel: `Active ${pt.thr.toFixed(2)}`, vLineColor: "#0f172a",
    });

    Charts.multiLineChart(document.getElementById("chartEconPr"), {
      series: [
        { name: "Precision %", color: "#0d9488", width: 2.2, points: pts.map(p => ({ x: p.thr, y: p.precision })) },
        { name: "Recall %", color: "#e11d48", width: 2.2, points: pts.map(p => ({ x: p.thr, y: p.recall })) },
        { name: "Alert Rate %", color: "#64748b", width: 1.8, dash: "4,3", points: pts.map(p => ({ x: p.thr, y: p.flag_rate })) },
      ],
      xMin: pts[0].thr, xMax: pts[pts.length - 1].thr, yMin: 0, yMax: 105,
      xFmt: v => v.toFixed(2), yFmt: v => v.toFixed(0) + "%",
      xLabel: "Score Cutoff Threshold",
      vLineX: pt.thr, vLineColor: "#0f172a",
    });

    document.getElementById("econCmSubtitle").textContent =
      econPolicyMode === "tiered"
        ? `Hard Block > ${pt.thr.toFixed(3)} · Step-Up OTP [${bandPt.thr.toFixed(3)} – ${pt.thr.toFixed(3)}]`
        : `Hard Block > ${pt.thr.toFixed(3)} · Allow ≤ ${pt.thr.toFixed(3)}`;

    document.getElementById("econConfusion").innerHTML = `
      <div class="cm-cell cm-tp">
        <div class="cm-title">True Positives (Fraud Blocked)</div>
        <div class="cm-num">${fmtInt(pt.tp)}</div>
        <div class="cm-sub">Face GMV: ${fmtMoney(pt.tp_amt, cur)} · Prec ${pt.precision.toFixed(1)}%</div>
      </div>
      <div class="cm-cell cm-fp">
        <div class="cm-title">False Positives (Friction)</div>
        <div class="cm-num">${fmtInt(pt.fp)}</div>
        <div class="cm-sub">Legit GMV hit: ${fmtMoney(pt.fp_amt, cur)}</div>
      </div>
      <div class="cm-cell cm-fn">
        <div class="cm-title">False Negatives (Missed Fraud)</div>
        <div class="cm-num">${fmtInt(pt.fn)}</div>
        <div class="cm-sub">Missed GMV: ${fmtMoney(pt.fn_amt, cur)}</div>
      </div>
      <div class="cm-cell cm-tn">
        <div class="cm-title">True Negatives (Clean Allow)</div>
        <div class="cm-num">${fmtInt(pt.tn)}</div>
        <div class="cm-sub">Smooth customer checkouts</div>
      </div>`;

    Charts.hBarChart(document.getElementById("chartEconBars"), {
      items: [
        { label: "Fraud Loss Prevented", value: econ.fraudPrevented, color: "#0d9488" },
        { label: "Missed Fraud Cost", value: -econ.missedFraud, color: "#e11d48" },
        { label: "FP Friction Cost", value: -econ.fpFriction, color: "#d97706" },
        ...(econPolicyMode === "tiered" ? [{ label: "Step-Up OTP Cost", value: -econ.revCostTot, color: "#7c3aed" }] : []),
        { label: "Net Economic Value", value: econ.net, color: econ.net >= 0 ? "#2563eb" : "#be123c" },
      ],
      diverging: true,
      valFmt: v => fmtMoney(v, cur),
    });

    const gap = econ.net - opt.net;
    const isOpt = Math.abs(idx - opt.idx) === 0;
    document.getElementById("econRecBanner").innerHTML = isOpt
      ? `<strong>✅ At Profit-Optimal Policy (Threshold ${pt.thr.toFixed(3)}):</strong> Prevents <strong>${fmtMoney(econ.fraudPrevented, cur)}</strong> in fraud loss while keeping false-positive friction at <strong>${fmtMoney(econ.fpFriction, cur)}</strong> (${fmtInt(pt.fp)} legit customers). Net value = <strong>${fmtMoney(econ.net, cur)}</strong>.` +
        (modelId === "upi_if" ? ` <em>Note: Because UPI fraud is rare (0.192%) and features carry weak signal, high friction costs favor tight alerting near the top tail.</em>` : "")
      : `<strong>💡 Recommendation:</strong> Moving threshold from <strong>${pt.thr.toFixed(3)}</strong> → <strong>${optPt.thr.toFixed(3)}</strong> improves net value by <strong>${fmtMoney(Math.abs(gap), cur)}</strong> (from ${fmtMoney(econ.net, cur)} to ${fmtMoney(opt.net, cur)}). ` +
        (econPolicyMode === "tiered" ? `Step-up OTP currently spares ~<strong>${fmtInt(econ.savedByOtp)}</strong> legitimate checkouts from hard declines.` : `Try toggling <strong>3-Tier (+ Step-Up OTP)</strong> to reduce friction on borderline transactions!`);
  }

  document.getElementById("econModel").addEventListener("change", () => { syncEconUnitDefaults(); renderEconomics(); });
  ["econThrIdx", "econCbMult", "econFpCost", "econRevCost", "econPassRate"].forEach(id => {
    document.getElementById(id).addEventListener("input", renderEconomics);
  });
  document.getElementById("jumpOptimalBtn").addEventListener("click", () => {
    const pts = D.models.sweeps[document.getElementById("econModel").value];
    document.getElementById("econThrIdx").value = String(findOptimalIndex(pts).idx);
    renderEconomics();
  });
  document.querySelectorAll("#econModeToggle button").forEach(b => {
    b.addEventListener("click", () => {
      econPolicyMode = b.dataset.mode;
      document.querySelectorAll("#econModeToggle button").forEach(x => x.classList.toggle("active", x === b));
      renderEconomics();
    });
  });

  /* ================================================================
   * TAB 6: SQL LAB & BI PACK
   * ================================================================ */
  function renderSqlLab() {
    const tabsEl = document.getElementById("sqlFileTabs");
    tabsEl.innerHTML = Object.keys(D.sql_files).map(name =>
      `<button class="sql-tab ${name === activeSqlFile ? "active" : ""}" data-sql="${name}">${name}</button>`
    ).join("");
    tabsEl.querySelectorAll(".sql-tab").forEach(b => {
      b.addEventListener("click", () => { activeSqlFile = b.dataset.sql; renderSqlLab(); });
    });
    document.getElementById("sqlViewer").textContent = D.sql_files[activeSqlFile];

    renderTable("tblSqlPolicy", [
      { label: "Threshold", num: true, render: r => `<strong>${r.risk_threshold.toFixed(2)}</strong>` },
      { label: "TP", num: true, render: r => fmtInt(r.tp) },
      { label: "FP", num: true, render: r => fmtInt(r.fp) },
      { label: "FN", num: true, render: r => fmtInt(r.fn) },
      { label: "Flag %", num: true, render: r => `${r.flag_rate_pct.toFixed(1)}%` },
      { label: "Prec %", num: true, render: r => `${r.precision_pct.toFixed(1)}%` },
      { label: "Recall %", num: true, render: r => `${r.recall_pct.toFixed(1)}%` },
      { label: "Prevented ($)", num: true, render: r => fmtUsd(r.fraud_loss_prevented_usd) },
      { label: "FP Friction ($)", num: true, render: r => fmtUsd(r.fp_friction_cost_usd) },
      { label: "Missed ($)", num: true, render: r => fmtUsd(r.missed_fraud_cost_usd) },
      { label: "Net Value ($)", num: true, render: r => `<strong style="color:${r.net_economic_value_usd >= 0 ? "#0d9488" : "#e11d48"}">${fmtUsd(r.net_economic_value_usd)}</strong>` },
    ], D.card.sql_risk_policy);
  }

  document.getElementById("copySqlBtn").addEventListener("click", () => {
    navigator.clipboard?.writeText(D.sql_files[activeSqlFile]);
    const b = document.getElementById("copySqlBtn");
    b.textContent = "Copied!";
    setTimeout(() => { b.textContent = "Copy SQL"; }, 1400);
  });

  // Dispatcher & resize handling
  function renderActiveTab() {
    if (activeTab === "overview") renderOverview();
    else if (activeTab === "upi") renderUpi();
    else if (activeTab === "velocity") renderVelocity();
    else if (activeTab === "models") renderModels();
    else if (activeTab === "economics") renderEconomics();
    else if (activeTab === "sqllab") renderSqlLab();
  }

  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(renderActiveTab, 120);
  });

  // Boot
  initUpiFilters();
  initUserSelect();
  syncEconUnitDefaults();
  renderOverview();
})();
