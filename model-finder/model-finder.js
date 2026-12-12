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
    nlCatalogue: $("#mf-nl-catalogue"), // "" = detect from the text
    nlBtn: $("#mf-nl-submit"),
    form: $("#mf-form"),
    btn: $("#mf-submit"),
    catalogue: $("#mf-catalogue"),
    status: $("#mf-status"),
    results: $("#mf-results"),
    meta: $("#mf-meta"),
  };

  var FIELDS = ["capacity_kw", "sst_c", "ambient_c", "air_flow_m3h", "surface_area_m2", "family", "electric_defrost", "max_power_kw", "max_sdt_c", "min_air_throw_m", "max_length_mm", "max_width_mm", "max_height_mm"];
  var field = function (k) { return $("#mf-" + k); };
  var catalogues = {};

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
    ["catalogue"].concat(FIELDS).forEach(function (k) {
      field(k).removeAttribute("aria-invalid");
      $("#mf-err-" + k).textContent = "";
    });
  }
  function showFieldErrors(errors) {
    (errors || []).forEach(function (er) {
      var k = er.field === "air_flow_or_surface_area" ? "air_flow_m3h" : er.field;
      if (!$("#mf-err-" + k)) return;
      field(k).setAttribute("aria-invalid", "true");
      $("#mf-err-" + k).textContent = er.message;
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
  function uses(c, k) { return c.required.indexOf(k) !== -1 || c.metrics.indexOf(k) !== -1 || c.filters.indexOf(k) !== -1; }

  // show only the inputs the chosen catalogue uses
  function showFields() {
    var c = catalogues[els.catalogue.value];
    if (!c) return;
    FIELDS.forEach(function (k) { $('[data-field="' + k + '"]').hidden = !uses(c, k); });
    var opts = function (list) { return list.map(function (v) { return '<option value="' + esc(v) + '"></option>'; }).join(""); };
    $("#mf-sst-list").innerHTML = opts(c.sst_values_c);
    $("#mf-ambient-list").innerHTML = opts(c.ambient_temperatures_c);
    $("#mf-hint-sst_c").textContent = "Catalogue SST points: " + c.sst_values_c.join(", ") + " °C";
    $("#mf-hint-ambient_c").textContent = "Catalogue ambient points: " + c.ambient_temperatures_c.join(", ") + " °C";
    $("#mf-hint-capacity_kw").textContent = c.id === "evaporative_condenser" ? "Heat to be rejected: evaporator load plus compressor power" : "";
    $("#mf-hint-air_flow_m3h").textContent = c.metrics.indexOf("air_flow_m3h") !== -1 ? "Enter air flow, surface area or both" : "Optional";
    $("#mf-hint-max_power_kw").textContent = c.ambient_temperatures_c.length ? "At your operating conditions"
      : "Total of all fans" + (c.id === "blast_freezer" ? ". Many models have no power data and are left out when you set this" : "");
    $("#mf-hint-max_sdt_c").textContent = "At your operating conditions";
    field("family").innerHTML = '<option value="">Any</option>' + c.families.map(function (f) { return '<option value="' + esc(f) + '">' + esc(f) + "</option>"; }).join("");
    els.meta.textContent = c.models + " models from " + c.source + (c.refrigerant ? " · " + c.refrigerant : "");
  }

  function loadMeta() {
    return fetch(API + "/catalogue").then(function (r) { return r.json(); }).then(function (m) {
      if (!m.ok) throw new Error(m.error);
      m.catalogues.forEach(function (c) { catalogues[c.id] = c; });
      var options = m.catalogues.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.label) + "</option>"; }).join("");
      els.catalogue.innerHTML = options;
      els.nlCatalogue.insertAdjacentHTML("beforeend", options);
      showFields();
    }).catch(function (e) {
      els.meta.textContent = "Catalogue information could not be loaded. " + ((e && e.message) || "");
    });
  }

  // ---------- rendering
  function specRows(u) {
    return Object.keys(u.specifications || {}).map(function (k) {
      var v = u.specifications[k];
      return [k, v === null || v === undefined ? "not given" : v];
    });
  }
  function perfRows(u) {
    var p = u.performance, rows = [];
    u.ratings.forEach(function (r) {
      rows.push([r.label, n(r.value, r.unit)], ["Required", n(r.required, r.unit)], ["Margin", signed(r.margin, r.unit) + " (" + signed(r.margin_pct, "%") + ")"]);
    });
    if (p.ambient_c !== undefined) rows.push(["Ambient temperature", n(p.ambient_c, "°C")], ["Evaporating SST", n(p.sst_c, "°C")], ["Power input", n(p.power_kw, "kW")]);
    if (p.sdt_c !== undefined && p.sdt_c !== null) rows.push(["Condensing SDT", n(p.sdt_c, "°C")]);
    if (p.cop !== undefined) rows.push(["COP (capacity / power)", n(p.cop)]);
    if (p.total_fan_power_kw) rows.push(["Total fan power (all fans, calculated)", n(p.total_fan_power_kw, "kW")]);
    return rows;
  }
  function table(rows, escaped) {
    return '<table class="mf-table"><tbody>' + rows.map(function (r) {
      return "<tr><th scope=\"row\">" + esc(r[0]) + "</th><td>" + (escaped ? r[1] : (r[1] === null || r[1] === undefined ? "—" : esc(r[1]))) + "</td></tr>";
    }).join("") + "</tbody></table>";
  }
  function details(u) {
    return '<div class="mf-body"><div><h4>Operating performance</h4>' + table(perfRows(u), true) +
      '</div><div><h4>Technical specifications</h4>' + table(specRows(u)) + "</div></div>" + noteLine(u);
  }
  function noteLine(u) {
    var parts = [];
    if (u.performance && u.performance.status === "interpolated") {
      var b = u.performance.between;
      parts.push("Interpolated between " + b[0].sst_c + " °C (" + b[0].capacity_kw + " kW) and " + b[1].sst_c + " °C (" + b[1].capacity_kw + " kW).");
    }
    parts = parts.concat(u.notes || []);
    return parts.length ? '<div class="mf-source">' + esc(parts.join(" ")) + "</div>" : "";
  }
  function warningBlock(list) {
    if (!list || !list.length) return "";
    return '<div class="mf-notice mf-notice-warn"><h3>Please note</h3><ul>' + list.map(function (w) { return "<li>" + esc(w.message) + "</li>"; }).join("") + "</ul></div>";
  }
  function modelName(u) { return esc(u.model) + (u.variant ? " <small>(" + esc(u.variant) + ")</small>" : ""); }

  function explanationBlock(ex) {
    if (!ex || !ex.text) return "";
    var head = ex.source === "ai" ? "AI explanation (based only on the catalogue result above)" : "Why this result";
    return '<div class="mf-explain" aria-live="polite"><div class="mf-explain-head">' + esc(head) + "</div><p>" + esc(ex.text) + "</p></div>";
  }

  function renderRecommended(res, ex) {
    var r = res.recommended, interpolated = r.performance.status === "interpolated";
    var basis = interpolated ? "interpolated between catalogue SST columns" : res.conditions ? "catalogue rating point" : "catalogue rating";
    return '<h2 class="mf-section-title">Recommended model</h2>' +
      '<article class="mf-card mf-card-best" aria-labelledby="mf-best-model">' +
      '<div class="mf-card-head"><div><div class="mf-label">Best fit · smallest suitable model</div>' +
      '<div class="mf-model" id="mf-best-model">' + esc(r.model) + "</div>" +
      '<div class="mf-sub">' + esc([r.catalogue_label, r.refrigerant, r.variant, basis].filter(Boolean).join(" · ")) + "</div></div>" +
      '<span class="mf-badge ' + (interpolated ? 'mf-badge-est">Interpolated' : 'mf-badge-ok">Suitable') + "</span></div>" +
      r.ratings.map(function (x) {
        return '<dl class="mf-kpis">' +
          '<div class="mf-kpi"><dt>' + esc(x.label) + "</dt><dd>" + n(x.value) + " <small>" + esc(x.unit) + "</small></dd></div>" +
          '<div class="mf-kpi"><dt>Required</dt><dd>' + n(x.required) + " <small>" + esc(x.unit) + "</small></dd></div>" +
          '<div class="mf-kpi mf-kpi-margin"><dt>Margin</dt><dd>' + signed(x.margin) + " <small>" + esc(x.unit) + " (" + signed(x.margin_pct, "%") + ")</small></dd></div></dl>";
      }).join("") + details(r) + "</article>" + warningBlock(res.warnings) + explanationBlock(ex);
  }

  function itemSummary(u) {
    var r = u.ratings[0], p = u.performance, second = u.ratings[1];
    var power = p.power_kw !== undefined ? p.power_kw : p.total_fan_power_kw;
    return "<summary>" +
      '<span class="mf-item-model">' + modelName(u) + "</span>" +
      '<span class="mf-item-val"><small>' + esc(r.label) + "</small>" + n(r.value, r.unit) + "</span>" +
      (second ? '<span class="mf-item-val"><small>' + esc(second.label) + "</small>" + n(second.value, second.unit) + "</span>"
        : '<span class="mf-item-val"><small>Power input</small>' + (power === null || power === undefined ? "not given" : n(power, "kW")) + "</span>") +
      '<span class="mf-item-val"><small>Margin</small>' + signed(r.margin_pct, "%") + "</span></summary>";
  }

  function renderAlternatives(res) {
    var list = res.alternatives;
    if (!list.length) return "";
    return '<h2 class="mf-section-title">Next larger models</h2>' +
      '<p class="mf-meta">' + res.qualifying_count + " models meet the requirement; these are the next in size. Select one to see its full specifications.</p>" +
      '<div class="mf-list">' + list.map(function (a) {
        return '<details class="mf-item">' + itemSummary(a) + details(a) + "</details>";
      }).join("") + "</div>";
  }

  function renderRejected(res) {
    var c = res.rejected_counts || {};
    var total = Object.keys(c).reduce(function (s, k) { return s + c[k]; }, 0);
    if (!total) return "";
    var names = { insufficient_capacity: "too small", filtered_out: "outside your limits", catalogue_error: "excluded for a known catalogue error", condition_not_rated: "not rated at these conditions" };
    var rows = res.rejected.filter(function (x) { return x.reason_code !== "condition_not_rated"; }).map(function (x) {
      return "<tr><td><strong>" + modelName(x) + "</strong></td><td>" + esc(x.reason) + "</td></tr>";
    }).join("");
    return '<details class="mf-rejected"><summary>Why other models were not selected (' + total + ")</summary>" +
      '<p class="mf-meta">' + esc(Object.keys(c).map(function (k) { return c[k] + " " + names[k]; }).join(", ")) + ". The closest ones are listed.</p>" +
      (rows ? "<table><thead><tr><th>Model</th><th>Reason</th></tr></thead><tbody>" + rows + "</tbody></table>" : "") + "</details>";
  }

  function renderNoMatch(res, ex) {
    var reasons = res.no_match_reasons || [];
    var html = '<div class="mf-notice mf-notice-err" role="alert"><h3>No suitable model was found in the ' + esc(res.catalogue.label) + " catalogue for this requirement.</h3><ul>" +
      reasons.map(function (r) { return "<li>" + esc(r.message) + (r.suggestion ? " " + esc(r.suggestion) : "") + "</li>"; }).join("") +
      '</ul><div class="mf-cta"><button type="button" class="mf-btn mf-btn-ghost" data-action="modify">Modify requirements</button>' +
      '<a class="mf-btn" href="' + CONTACT_URL + '">Contact the technical team</a></div></div>';
    // quick re-run at the conservative neighbouring rating point
    reasons.forEach(function (r) {
      if (r.nearest_sst_c !== undefined) html += '<div class="mf-cta"><button type="button" class="mf-chip" data-action="quick" data-sst="' + esc(r.nearest_sst_c) + '">Check at ' + esc(r.nearest_sst_c) + " °C SST</button></div>";
    });
    html += warningBlock(res.warnings);
    // the template text repeats the reasons listed above; show only an AI-written explanation here
    if (ex && ex.source === "ai") html += explanationBlock(ex);
    if (res.largest_available) html += '<h2 class="mf-section-title">Largest model available</h2><div class="mf-list"><details class="mf-item">' + itemSummary(res.largest_available) + details(res.largest_available) + "</details></div>";
    return html + renderRejected(res);
  }

  function renderUnits(units) {
    return (units || []).map(function (u) {
      var rows = specRows(u);
      if (u.rated_sst_range_c) rows = rows.concat([
        ["Catalogue capacity range", u.capacity_range_kw[0] + " – " + u.capacity_range_kw[1] + " kW"],
        ["Rated SST range", u.rated_sst_range_c[0] + " to " + u.rated_sst_range_c[1] + " °C"],
        ["Rated ambients", u.rated_ambients_c.join(", ") + " °C"],
      ]);
      var warn = u.excluded ? '<div class="mf-notice mf-notice-warn">This model is never recommended: ' + esc(u.excluded) + "</div>" : "";
      return '<h2 class="mf-section-title">' + modelName(u) + '</h2><article class="mf-card"><div class="mf-body"><div><h4>' + esc(u.catalogue_label) + "</h4>" +
        table(rows) + "</div></div>" + noteLine(u) + "</article>" + warn;
    }).join("");
  }

  var PILLS = {
    capacity_kw: ["", "kW"], sst_c: ["", "°C SST"], ambient_c: ["", "°C ambient"], air_flow_m3h: ["", "m3/hr"], surface_area_m2: ["", "m2"], family: ["family ", ""],
    max_power_kw: ["power input ≤ ", "kW"], max_sdt_c: ["SDT ≤ ", "°C"],
    min_air_throw_m: ["throw ≥ ", "m"], max_length_mm: ["length ≤ ", "mm"], max_width_mm: ["width ≤ ", "mm"], max_height_mm: ["height ≤ ", "mm"],
  };
  function renderUnderstood(parse) {
    var p = parse.params, c = catalogues[p.catalogue];
    var pills = [p.catalogue ? esc(c ? c.label : p.catalogue) : "product ?"];
    Object.keys(PILLS).forEach(function (k) {
      if (p[k] !== null && p[k] !== undefined) pills.push(esc(PILLS[k][0]) + n(p[k], PILLS[k][1]));
    });
    if (p.electric_defrost !== null) pills.push(p.electric_defrost ? "electric defrost" : "no electric defrost");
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
      (parse.catalogue_options && parse.catalogue_options.length ? '<div class="mf-examples">' + parse.catalogue_options.map(function (o) {
        return '<button type="button" class="mf-chip" data-action="product" data-label="' + esc(o.label) + '">' + esc(o.label) + "</button>";
      }).join("") + "</div>" : "") +
      '<p class="mf-meta">You can also enter the values directly under "Enter values".</p></div>';
  }

  function render(data, parse) {
    var res = data.result;
    var html = parse ? renderUnderstood(parse) : "";
    if (res.status === "recommended") {
      html += renderRecommended(res, data.explanation) + renderAlternatives(res) + renderRejected(res);
    } else {
      html += renderNoMatch(res, data.explanation);
    }
    html += '<p class="mf-footnote">Final selection should be confirmed with the BLUECOLD technical team, taking into account piping and site conditions.</p>';
    els.results.innerHTML = html;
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
  var lastParams = null;
  var userInitiated = false;
  document.addEventListener("pointerdown", function () { userInitiated = true; }, { once: true });
  document.addEventListener("keydown", function () { userInitiated = true; }, { once: true });

  function fillForm(p) {
    if (p.catalogue && catalogues[p.catalogue]) { els.catalogue.value = p.catalogue; showFields(); }
    FIELDS.forEach(function (k) { field(k).value = p[k] === null || p[k] === undefined ? "" : String(p[k]); });
  }

  function runSelect() {
    clearFieldErrors();
    var c = catalogues[els.catalogue.value];
    if (!c) { showFieldErrors([{ field: "catalogue", message: "The catalogues are not loaded. Please reload the page." }]); return; }
    var body = { catalogue: c.id };
    FIELDS.forEach(function (k) { var v = field(k).value.trim(); if (uses(c, k) && v !== "") body[k] = v; });
    setBusy(els.btn, true);
    postJSON("/select", body).then(function (data) {
      if (data && data.result && data.result.errors) {
        showFieldErrors(data.result.errors);
        els.results.innerHTML = '<div class="mf-notice mf-notice-err" role="alert"><h3>Please check your input</h3><ul>' +
          data.result.errors.map(function (e) { return "<li>" + esc(e.message) + "</li>"; }).join("") + "</ul></div>";
        var f = els.form.querySelector("[aria-invalid=true]"); if (f) f.focus();
        return;
      }
      if (!data || !data.ok) throw new Error((data && data.error) || "Selection failed.");
      render(data, null);
    }).catch(function (e) { showError(e.message); }).then(function () { setBusy(els.btn, false); });
  }

  // `context` carries the values already understood when the user picks a product
  function runAssistant(text, context) {
    setBusy(els.nlBtn, true);
    postJSON("/assistant", { text: text, catalogue: els.nlCatalogue.value || null, context: context || null }).then(function (data) {
      if (!data || !data.ok) throw new Error((data && data.error) || "The assistant could not process the request.");
      lastParams = data.parse.params;
      fillForm(data.parse.params);
      if (data.needs_clarification) { els.results.innerHTML = renderClarification(data.parse); return; }
      if (!data.result) { els.results.innerHTML = renderUnits(data.units) + renderClarification(data.parse); return; }
      if (data.result.errors) { els.results.innerHTML = renderUnderstood(data.parse) + '<div class="mf-notice mf-notice-err" role="alert"><ul>' + data.result.errors.map(function (e) { return "<li>" + esc(e.message) + "</li>"; }).join("") + "</ul></div>"; return; }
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
    c.addEventListener("click", function () {
      els.nlCatalogue.value = ""; // every example names its own product
      els.nlText.value = c.getAttribute("data-example");
      runAssistant(els.nlText.value);
    });
  });

  els.nlCatalogue.addEventListener("change", function () {
    if (!els.nlCatalogue.value) return;
    els.catalogue.value = els.nlCatalogue.value;
    clearFieldErrors();
    showFields();
  });
  els.catalogue.addEventListener("change", function () { clearFieldErrors(); showFields(); });
  els.form.addEventListener("submit", function (e) { e.preventDefault(); runSelect(); });

  els.results.addEventListener("click", function (e) {
    var b = e.target.closest("[data-action]");
    if (!b) return;
    var a = b.getAttribute("data-action");
    if (a === "modify") { selectTab("specify"); els.catalogue.focus(); els.form.scrollIntoView({ behavior: "smooth", block: "center" }); }
    if (a === "product") { els.nlCatalogue.value = ""; runAssistant(b.getAttribute("data-label"), lastParams); }
    if (a === "quick") { field("sst_c").value = b.getAttribute("data-sst"); selectTab("specify"); runSelect(); }
  });

  // ---------- init
  loadMeta().then(function () {
    var qs = new URLSearchParams(window.location.search);
    var q = qs.get("q") || qs.get("query");
    // short names are used by links made before the other catalogues existed
    var p = { catalogue: qs.get("catalogue") || "air_cooled", capacity_kw: qs.get("capacity"), sst_c: qs.get("sst"), ambient_c: qs.get("ambient") };
    FIELDS.forEach(function (k) { if (qs.get(k)) p[k] = qs.get(k); });
    // Privacy: a request is never kept in the address, where browser history and analytics
    // would record it. "Open in Model Finder" in the chat hands it over once, in this tab only.
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
    try {
      var h = JSON.parse(sessionStorage.getItem("bcx-finder-handover") || "null");
      sessionStorage.removeItem("bcx-finder-handover");
      if (h && Date.now() - h.at < 30000 && performance.getEntriesByType("navigation")[0].type === "navigate") p = h.params;
    } catch (e) { /* ignore */ }
    if (FIELDS.some(function (k) { return p[k]; })) {
      selectTab("specify");
      fillForm(p);
      runSelect();
    } else {
      selectTab("describe");
      if (q) { els.nlText.value = q; runAssistant(q); }
    }
  });
})();
