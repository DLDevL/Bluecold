/* BLUECOLD Model Finder — front end. All selection logic runs on the server (/api). */
(function () {
  "use strict";

  var API = "/api";
  var CONTACT_URL = "../company/contact-us/index.html";
  var $ = function (sel, root) { return (root || document).querySelector(sel); };

  var els = {
    tabs: document.querySelectorAll(".mf-tab"),
    panels: { describe: $("#mf-panel-describe"), specify: $("#mf-panel-specify") },
    nlForm: $("#mf-nl-form"),
    nlText: $("#mf-nl-text"),
    nlBtn: $("#mf-nl-submit"),
    form: $("#mf-form"),
    btn: $("#mf-submit"),
    capacity: $("#mf-capacity"),
    sst: $("#mf-sst"),
    ambient: $("#mf-ambient"),
    refrigerant: $("#mf-refrigerant"),
    status: $("#mf-status"),
    results: $("#mf-results"),
    meta: $("#mf-meta"),
  };

  // ---------- helpers
  function esc(v) {
    return String(v === null || v === undefined ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function n(v, unit, dp) {
    if (v === null || v === undefined || v === "" || (typeof v === "number" && !isFinite(v))) return "—";
    var s = typeof v === "number" && dp !== undefined ? v.toFixed(dp) : String(v);
    return esc(s) + (unit ? " " + esc(unit) : "");
  }
  function signed(v, unit) {
    if (v === null || v === undefined) return "—";
    return (v > 0 ? "+" : "") + n(Math.round(v * 1000) / 1000, unit);
  }

  function setBusy(btn, busy) {
    btn.disabled = busy;
    btn.setAttribute("aria-busy", busy ? "true" : "false");
    var label = btn.querySelector(".mf-btn-label");
    if (label) label.textContent = busy ? "Searching catalogue…" : label.getAttribute("data-idle");
  }

  function postJSON(path, body) {
    return fetch(API + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then(function (r) {
      return r.json().catch(function () { return { ok: false, error: "Unexpected server response (" + r.status + ")." }; });
    });
  }

  function clearFieldErrors() {
    ["capacity", "sst", "ambient", "refrigerant"].forEach(function (k) {
      els[k].removeAttribute("aria-invalid");
      var e = $("#mf-err-" + k);
      if (e) e.textContent = "";
    });
  }
  var FIELD = { capacity_kw: "capacity", sst_c: "sst", ambient_c: "ambient", refrigerant: "refrigerant" };
  function showFieldErrors(errors) {
    (errors || []).forEach(function (er) {
      var k = FIELD[er.field];
      if (!k) return;
      els[k].setAttribute("aria-invalid", "true");
      var e = $("#mf-err-" + k);
      if (e) e.textContent = er.message;
    });
  }

  function selectTab(name) {
    els.tabs.forEach(function (t) {
      var on = t.getAttribute("data-tab") === name;
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.tabIndex = on ? 0 : -1;
      els.panels[t.getAttribute("data-tab")].hidden = !on;
    });
  }

  // ---------- catalogue metadata
  function loadMeta() {
    fetch(API + "/catalogue").then(function (r) { return r.json(); }).then(function (m) {
      if (!m.ok) return;
      var sstList = $("#mf-sst-list"), ambList = $("#mf-ambient-list");
      sstList.innerHTML = m.sst_values_c.map(function (v) { return '<option value="' + esc(v) + '"></option>'; }).join("");
      ambList.innerHTML = m.ambient_temperatures_c.map(function (v) { return '<option value="' + esc(v) + '"></option>'; }).join("");
      $("#mf-sst-hint").textContent = "Catalogue SST points: " + m.sst_values_c.join(", ") + " °C";
      $("#mf-ambient-hint").textContent = "Catalogue ambient points: " + m.ambient_temperatures_c.join(", ") + " °C";
      els.refrigerant.innerHTML = m.refrigerants.map(function (r) { return '<option value="' + esc(r) + '">' + esc(r) + "</option>"; }).join("");
      els.meta.textContent = m.units + " units · " + m.verified_records + " verified performance points from the " + m.title +
        " catalogue · " + (m.ai_enabled ? "AI assistant on" : "AI assistant off (rule-based input reading)");
    }).catch(function () {
      els.meta.textContent = "Catalogue information could not be loaded.";
    });
  }

  // ---------- rendering
  function specRows(u) {
    var s = u.specifications || {};
    return [
      ["Compressor type", u.compressor_type],
      ["Refrigerant", u.refrigerant],
      ["Suction line connection", s.suction_connection],
      ["Discharge line connection", s.discharge_connection],
      ["Weight", s.weight_kg === null || s.weight_kg === undefined ? null : s.weight_kg + " kg"],
      ["Length", s.length_mm === null || s.length_mm === undefined ? null : s.length_mm + " mm"],
      ["Width", s.width_mm === null || s.width_mm === undefined ? null : s.width_mm + " mm"],
      ["Height", s.height_mm === null || s.height_mm === undefined ? null : s.height_mm + " mm"],
    ];
  }
  function perfRows(u) {
    var p = u.performance;
    return [
      ["Cooling capacity", n(p.cooling_capacity_kw, "kW")],
      ["Required capacity", n(u.required_capacity_kw, "kW")],
      ["Capacity margin", signed(u.capacity_margin_kw, "kW") + (u.capacity_margin_pct !== undefined ? " (" + signed(u.capacity_margin_pct, "%") + ")" : "")],
      ["Ambient temperature", n(p.ambient_temperature_c, "°C")],
      ["Evaporating SST", n(p.sst_c, "°C")],
      ["Power input", n(p.power_input_kw, "kW")],
      ["Condensing SDT", n(p.condensing_sdt_c, "°C")],
    ];
  }
  function table(rows, escaped) {
    return '<table class="mf-table"><tbody>' + rows.map(function (r) {
      return "<tr><th scope=\"row\">" + esc(r[0]) + "</th><td>" + (escaped ? r[1] : (r[1] === null || r[1] === undefined ? "—" : esc(r[1]))) + "</td></tr>";
    }).join("") + "</tbody></table>";
  }
  function details(u) {
    return '<div class="mf-body"><div><h4>Operating performance</h4>' + table(perfRows(u), true) +
      '</div><div><h4>Technical specifications</h4>' + table(specRows(u)) + "</div></div>" + sourceLine(u);
  }
  function sourceLine(u) {
    var parts = ["Source: " + (u.catalogue_section || "BLUECOLD catalogue") + ", page " + (u.source ? u.source.page : "?") + "."];
    if (u.performance && u.performance.status === "verified") parts.push("Values are the catalogue entry for exactly this SST and ambient.");
    if (u.catalogue_note) parts.push("Catalogue note: " + u.catalogue_note);
    return '<div class="mf-source">' + esc(parts.join(" ")) + "</div>";
  }

  function explanationBlock(ex) {
    if (!ex || !ex.text) return "";
    var head = ex.source === "ai" ? "AI explanation (based only on the catalogue result above)" : "Why this result";
    return '<div class="mf-explain" aria-live="polite"><div class="mf-explain-head">' + esc(head) + "</div><p>" + esc(ex.text) + "</p></div>";
  }

  function renderRecommended(res, ex) {
    var r = res.recommended, p = r.performance;
    return '<h2 class="mf-section-title">Recommended model</h2>' +
      '<article class="mf-card mf-card-best" aria-labelledby="mf-best-model">' +
      '<div class="mf-card-head"><div><div class="mf-label">Best fit · smallest suitable unit</div>' +
      '<div class="mf-model" id="mf-best-model">' + esc(r.model) + "</div>" +
      '<div class="mf-sub">' + esc(r.compressor_type) + " · " + esc(r.refrigerant) + " · exact catalogue rating point</div></div>" +
      '<span class="mf-badge mf-badge-ok">Suitable</span></div>' +
      '<dl class="mf-kpis">' +
      '<div class="mf-kpi"><dt>Cooling capacity</dt><dd>' + n(p.cooling_capacity_kw) + " <small>kW</small></dd></div>" +
      '<div class="mf-kpi"><dt>Required capacity</dt><dd>' + n(r.required_capacity_kw) + " <small>kW</small></dd></div>" +
      '<div class="mf-kpi mf-kpi-margin"><dt>Capacity margin</dt><dd>' + signed(r.capacity_margin_kw) + " <small>kW (" + signed(r.capacity_margin_pct, "%") + ")</small></dd></div>" +
      "</dl>" + details(r) + "</article>" + explanationBlock(ex);
  }

  function itemSummary(u, kind) {
    var p = u.performance;
    return "<summary>" +
      '<span class="mf-item-model">' + esc(u.model) + (kind === "est" ? ' <span class="mf-badge mf-badge-est">Estimate</span>' : "") + "</span>" +
      '<span class="mf-item-val"><small>Capacity</small>' + n(p.cooling_capacity_kw, "kW") + "</span>" +
      '<span class="mf-item-val"><small>Power input</small>' + n(p.power_input_kw, "kW") + "</span>" +
      '<span class="mf-item-val"><small>Margin</small>' + signed(u.capacity_margin_kw, "kW") + "</span></summary>";
  }

  function renderAlternatives(list) {
    if (!list.length) return "";
    return '<h2 class="mf-section-title">Other suitable models</h2>' +
      '<p class="mf-meta">Larger units that also meet the requirement at the same conditions, smallest first. Select one to see its full specifications.</p>' +
      '<div class="mf-list-head" aria-hidden="true"><span>Model</span><span>Capacity</span><span>Power input</span><span>Margin</span><span></span></div>' +
      '<div class="mf-list">' + list.map(function (a) {
        return '<details class="mf-item">' + itemSummary(a) + details(a) + "</details>";
      }).join("") + "</div>";
  }

  function renderRejected(rej) {
    if (!rej.length) return "";
    var short = rej.filter(function (x) { return x.reason_code === "insufficient_capacity"; });
    var review = rej.filter(function (x) { return x.reason_code === "needs_review"; });
    var unrated = rej.filter(function (x) { return x.reason_code === "condition_not_rated"; });
    var rows = short.concat(review).map(function (x) {
      return "<tr><td><strong>" + esc(x.model) + '</strong></td><td><span class="mf-badge mf-badge-no">Not suitable</span></td><td>' +
        (x.cooling_capacity_kw !== undefined ? n(x.cooling_capacity_kw, "kW") : "—") + "</td><td>" + esc(x.reason) + "</td></tr>";
    }).join("");
    return '<details class="mf-rejected"><summary>Why other models were not selected (' + rej.length + ")</summary>" +
      (rows ? "<table><thead><tr><th>Model</th><th>Status</th><th>Capacity here</th><th>Reason</th></tr></thead><tbody>" + rows + "</tbody></table>" : "") +
      (unrated.length ? '<p class="mf-meta">' + unrated.length + " further unit(s) have no catalogue performance data at this SST and ambient, so they cannot be confirmed for it: " +
        esc(unrated.map(function (x) { return x.model; }).join(", ")) + ".</p>" : "") +
      "</details>";
  }

  function renderNoMatch(res, ex) {
    var reasons = res.no_match_reasons || [];
    var canEstimate = reasons.some(function (r) { return r.code === "sst_not_in_catalogue" || r.code === "sst_column_empty"; }) &&
      !reasons.some(function (r) { return r.code === "ambient_not_in_catalogue"; });
    var html = '<div class="mf-notice mf-notice-err" role="alert"><h3>No suitable model was found in the available BLUECOLD catalogue for your specified operating conditions.</h3><ul>' +
      reasons.map(function (r) { return "<li>" + esc(r.message) + (r.suggestion ? " " + esc(r.suggestion) : "") + "</li>"; }).join("") +
      '</ul><div class="mf-cta"><button type="button" class="mf-btn mf-btn-ghost" data-action="modify">Modify requirements</button>' +
      '<a class="mf-btn" href="' + CONTACT_URL + '">Contact the technical team</a>' +
      (canEstimate && !(res.estimates && res.estimates.length) ? '<button type="button" class="mf-btn mf-btn-ghost" data-action="estimate">Show interpolated estimate</button>' : "") +
      "</div></div>";

    // quick re-run at the conservative neighbouring rating point
    var quick = [];
    reasons.forEach(function (r) {
      if (r.code === "ambient_not_in_catalogue" && r.nearest && r.nearest.above !== null) quick.push({ label: "Check at " + r.nearest.above + " °C ambient", ambient_c: r.nearest.above });
      if ((r.code === "sst_not_in_catalogue" || r.code === "sst_column_empty") && r.nearest && r.nearest.below !== null) quick.push({ label: "Check at " + r.nearest.below + " °C SST", sst_c: r.nearest.below });
    });
    if (quick.length) {
      html += '<div class="mf-cta">' + quick.map(function (q, i) {
        return '<button type="button" class="mf-chip" data-action="quick" data-i="' + i + '">' + esc(q.label) + "</button>";
      }).join("") + "</div>";
      lastQuick = quick;
    }
    // the template text repeats the reasons listed above; show only an AI-written explanation here
    if (ex && ex.source === "ai") html += explanationBlock(ex);

    if (res.estimates && res.estimates.length) {
      html += '<h2 class="mf-section-title">Engineering estimate (not catalogue data)</h2>' +
        '<div class="mf-notice mf-notice-warn"><strong>Estimate only.</strong> These figures are linearly interpolated between the two nearest catalogue SST columns at the same ambient. They are not verified manufacturer performance and must be confirmed by the BLUECOLD technical team before selection.</div>' +
        '<div class="mf-list" style="margin-top:12px">' + res.estimates.slice(0, 6).map(function (e) {
          var b = e.basis.between;
          return '<details class="mf-item mf-est">' + itemSummary(e, "est") +
            '<div class="mf-body"><div><h4>Estimated performance</h4>' + table(perfRows(e), true) +
            '<p class="mf-meta">Interpolated between ' + esc(b[0].sst_c) + " °C (" + esc(b[0].cooling_capacity_kw) + " kW) and " + esc(b[1].sst_c) + " °C (" + esc(b[1].cooling_capacity_kw) + " kW).</p>" +
            "</div><div><h4>Technical specifications</h4>" + table(specRows(e)) + "</div></div></details>";
        }).join("") + "</div>";
    }
    if (res.rejected && res.rejected.length) html += renderRejected(res.rejected);
    return html;
  }

  function renderUnits(units) {
    return (units || []).map(function (u) {
      var rows = specRows(u).concat([
        ["Catalogue capacity range", u.capacity_range_kw ? u.capacity_range_kw[0] + " – " + u.capacity_range_kw[1] + " kW" : null],
        ["Rated SST range", u.rated_sst_range_c ? u.rated_sst_range_c[0] + " to " + u.rated_sst_range_c[1] + " °C" : null],
        ["Rated ambients", u.rated_ambients_c && u.rated_ambients_c.length ? u.rated_ambients_c.join(", ") + " °C" : null],
      ]);
      var warn = u.status !== "verified" ? '<div class="mf-notice mf-notice-warn">This unit\'s catalogue data is held for manual verification and is not used for recommendations.</div>' : "";
      return '<h2 class="mf-section-title">' + esc(u.model) + '</h2><article class="mf-card"><div class="mf-body"><div><h4>Technical specifications</h4>' +
        table(rows) + "</div></div>" + sourceLine(u) + "</article>" + warn;
    }).join("");
  }

  function renderUnderstood(parse) {
    var p = parse.params;
    var pills = [
      p.capacity_kw !== null ? n(p.capacity_kw, "kW") : "capacity ?",
      p.sst_c !== null ? n(p.sst_c, "°C SST") : "SST ?",
      p.ambient_c !== null ? n(p.ambient_c, "°C ambient") : "ambient ?",
      esc(p.refrigerant || "R404a"),
    ];
    var by = parse.source === "ai" ? "AI" : "rule-based reader";
    var notes = (parse.notes || []).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("");
    return '<div class="mf-notice mf-notice-info"><div class="mf-understood"><strong>Understood as:</strong>' +
      pills.map(function (x) { return '<span class="mf-pill">' + x + "</span>"; }).join("") +
      '<span class="mf-meta">(read by ' + esc(by) + ")</span></div>" + (notes ? "<ul>" + notes + "</ul>" : "") + "</div>";
  }

  function renderClarification(parse) {
    var items = (parse.ambiguities || []).map(function (a) { return "<li>" + esc(a) + "</li>"; }).join("");
    return renderUnderstood(parse) +
      '<div class="mf-notice mf-notice-warn" role="alert"><h3>A little more information is needed</h3>' +
      "<p>" + esc(parse.clarification || "Please confirm your requirement.") + "</p>" + (items ? "<ul>" + items + "</ul>" : "") +
      '<p class="mf-meta">You can also enter the values directly under "Enter values".</p></div>';
  }

  function render(data, parse) {
    var res = data.result;
    var html = parse ? renderUnderstood(parse) : "";
    if (res.status === "recommended") {
      html += renderRecommended(res, data.explanation) + renderAlternatives(res.alternatives) + renderRejected(res.rejected);
    } else {
      html += renderNoMatch(res, data.explanation);
    }
    html += '<p class="mf-footnote">Selections use only verified performance data from the ' + esc(res.dataset.title) +
      " catalogue (" + esc(res.dataset.source) + "). Capacity, power input and condensing SDT are always shown for the same unit, SST and ambient. " +
      "Final selection should be confirmed with the BLUECOLD technical team, taking into account piping, evaporator and site conditions.</p>";
    els.results.innerHTML = html;
    lastResult = { data: data, parse: parse };
    if (userInitiated) {
      els.results.focus({ preventScroll: true });
      els.results.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function showError(msg) {
    els.results.innerHTML = '<div class="mf-notice mf-notice-err" role="alert"><h3>Something went wrong</h3><p>' + esc(msg) +
      '</p><p class="mf-meta">The selection service could not be reached. Please try again, or contact the technical team.</p></div>';
  }

  // ---------- actions
  var lastResult = null, lastQuick = [];
  var userInitiated = false;
  document.addEventListener("pointerdown", function () { userInitiated = true; }, { once: true });
  document.addEventListener("keydown", function () { userInitiated = true; }, { once: true });

  function fillForm(p) {
    if (p.capacity_kw !== null && p.capacity_kw !== undefined) els.capacity.value = p.capacity_kw;
    if (p.sst_c !== null && p.sst_c !== undefined) els.sst.value = p.sst_c;
    if (p.ambient_c !== null && p.ambient_c !== undefined) els.ambient.value = p.ambient_c;
    if (p.refrigerant && [].some.call(els.refrigerant.options, function (o) { return o.value === p.refrigerant; })) els.refrigerant.value = p.refrigerant;
  }

  function updateUrl(params) {
    try {
      var u = new URL(window.location.href);
      u.search = "";
      Object.keys(params).forEach(function (k) { if (params[k] !== null && params[k] !== undefined && params[k] !== "") u.searchParams.set(k, params[k]); });
      window.history.replaceState(null, "", u.toString());
    } catch (e) { /* ignore */ }
  }

  function runSelect(extra) {
    clearFieldErrors();
    var body = {
      capacity_kw: els.capacity.value.trim(),
      sst_c: els.sst.value.trim(),
      ambient_c: els.ambient.value.trim(),
      refrigerant: els.refrigerant.value || "R404a",
    };
    var missing = [];
    if (!body.capacity_kw) missing.push({ field: "capacity_kw", message: "Enter the required cooling capacity in kW." });
    if (!body.sst_c) missing.push({ field: "sst_c", message: "Enter the evaporating temperature (SST) in °C." });
    if (!body.ambient_c) missing.push({ field: "ambient_c", message: "Enter the ambient temperature in °C." });
    if (missing.length) { showFieldErrors(missing); var f = els.form.querySelector("[aria-invalid=true]"); if (f) f.focus(); return; }

    if (extra) Object.keys(extra).forEach(function (k) { body[k] = extra[k]; });
    updateUrl({ capacity: body.capacity_kw, sst: body.sst_c, ambient: body.ambient_c, refrigerant: body.refrigerant !== "R404a" ? body.refrigerant : null });
    setBusy(els.btn, true);
    postJSON("/select", body).then(function (data) {
      if (data && data.result && data.result.status === "invalid_input") {
        showFieldErrors(data.result.errors);
        els.results.innerHTML = '<div class="mf-notice mf-notice-err" role="alert"><h3>Please check your input</h3><ul>' +
          data.result.errors.map(function (e) { return "<li>" + esc(e.message) + "</li>"; }).join("") + "</ul></div>";
        return;
      }
      if (!data || !data.ok) throw new Error((data && data.error) || "Selection failed.");
      render(data, null);
    }).catch(function (e) { showError(e.message); }).then(function () { setBusy(els.btn, false); });
  }

  function runAssistant(text, extra) {
    var body = { text: text };
    if (extra) Object.keys(extra).forEach(function (k) { body[k] = extra[k]; });
    updateUrl({ q: text });
    setBusy(els.nlBtn, true);
    postJSON("/assistant", body).then(function (data) {
      if (!data || !data.ok) throw new Error((data && data.error) || "The assistant could not process the request.");
      fillForm(data.parse.params);
      if (data.needs_clarification) { els.results.innerHTML = renderClarification(data.parse); return; }
      if (!data.result) { els.results.innerHTML = renderUnits(data.units) + renderClarification(data.parse); return; }
      render(data, data.parse);
    }).catch(function (e) { showError(e.message); }).then(function () { setBusy(els.nlBtn, false); });
  }

  // ---------- events
  els.tabs.forEach(function (t) {
    t.addEventListener("click", function () { selectTab(t.getAttribute("data-tab")); });
    t.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      var other = t.getAttribute("data-tab") === "describe" ? "specify" : "describe";
      selectTab(other);
      $('.mf-tab[data-tab="' + other + '"]').focus();
    });
  });

  els.nlForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var text = els.nlText.value.trim();
    if (!text) { els.nlText.setAttribute("aria-invalid", "true"); els.nlText.focus(); return; }
    els.nlText.removeAttribute("aria-invalid");
    runAssistant(text);
  });
  els.nlText.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); els.nlForm.requestSubmit ? els.nlForm.requestSubmit() : els.nlBtn.click(); }
  });
  document.querySelectorAll(".mf-chip[data-example]").forEach(function (c) {
    c.addEventListener("click", function () { els.nlText.value = c.getAttribute("data-example"); runAssistant(els.nlText.value); });
  });

  els.form.addEventListener("submit", function (e) { e.preventDefault(); runSelect(); });

  els.results.addEventListener("click", function (e) {
    var b = e.target.closest("[data-action]");
    if (!b) return;
    var a = b.getAttribute("data-action");
    if (a === "modify") { selectTab("specify"); els.capacity.focus(); els.form.scrollIntoView({ behavior: "smooth", block: "center" }); }
    if (a === "estimate") { selectTab("specify"); runSelect({ include_estimates: true }); }
    if (a === "quick") {
      var q = lastQuick[Number(b.getAttribute("data-i"))];
      if (!q) return;
      if (q.ambient_c !== undefined) els.ambient.value = q.ambient_c;
      if (q.sst_c !== undefined) els.sst.value = q.sst_c;
      selectTab("specify");
      runSelect();
    }
  });

  // ---------- init
  loadMeta();
  var qs = new URLSearchParams(window.location.search);
  var q = qs.get("q") || qs.get("query");
  if (qs.get("capacity") || qs.get("sst") || qs.get("ambient")) {
    selectTab("specify");
    els.capacity.value = qs.get("capacity") || "";
    els.sst.value = qs.get("sst") || "";
    els.ambient.value = qs.get("ambient") || "";
    if (els.capacity.value && els.sst.value && els.ambient.value) runSelect();
  } else if (q) {
    selectTab("describe");
    els.nlText.value = q;
    runAssistant(q);
  } else {
    selectTab("describe");
  }
})();
