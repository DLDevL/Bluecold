/*
 * BLUECOLD "Ask for a model" chat — site-wide floating assistant.
 *
 * The user types requirements in their own words; the server (/api/assistant)
 * works out the product and its requirement (capacity, SST, ambient, air
 * flow...) and the deterministic selection engine picks the most suitable
 * model from the Excel catalogues. The chat keeps
 * the values from earlier messages, so users can answer one value at a time
 * or change one ("make it 8 kW"). The text box is never disabled.
 */
(function () {
  "use strict";
  if (window.__bcxChat) return;
  window.__bcxChat = true;

  var API = "/api/assistant";
  var FINDER = "/model-finder/index.html";
  var CONTACT = "/company/contact-us/index.html";
  var STORE = "bcx-chat-handover";
  var FINDER_STORE = "bcx-finder-handover"; // also read by model-finder.js

  var CSS = [
    ".bcx{--b:#448bca;--bd:#2f6fa8;--n:#001e42;--m:#62636b;--l:#dfe3e8;--s:#f4f7fa;font-family:'DM Sans',Arial,sans-serif;font-size:15px;line-height:1.45;color:#1b1b1b}",
    ".bcx *{box-sizing:border-box}",
    ".bcx-launch{position:fixed;right:20px;bottom:20px;z-index:2147483000;display:flex;align-items:center;gap:8px;border:0;border-radius:999px;background:var(--n);color:#fff;font:600 15px 'DM Sans',Arial,sans-serif;padding:12px 18px;cursor:pointer;box-shadow:0 8px 24px rgba(0,30,66,.25)}",
    ".bcx-launch:hover{background:#0a2d5c}.bcx-launch:focus-visible{outline:3px solid var(--b);outline-offset:2px}",
    ".bcx-launch svg{width:20px;height:20px;flex:none}",
    ".bcx-panel{position:fixed;right:20px;bottom:20px;z-index:2147483001;width:400px;max-width:calc(100vw - 24px);height:600px;max-height:calc(100vh - 40px);background:#fff;border-radius:14px;box-shadow:0 16px 48px rgba(0,30,66,.28);display:flex;flex-direction:column;overflow:hidden}",
    ".bcx-panel[hidden]{display:none}",
    ".bcx-head{background:var(--n);color:#fff;padding:14px 16px;display:flex;align-items:center;gap:10px}",
    ".bcx-head h2{font:700 16px Exo,'DM Sans',Arial,sans-serif;margin:0;color:#fff;line-height:1.2}",
    ".bcx-head p{margin:2px 0 0;font-size:12px;color:#b9d3ec}",
    ".bcx-head .bcx-grow{flex:1;min-width:0}",
    ".bcx-icon{background:transparent;border:0;color:#fff;cursor:pointer;padding:6px 8px;border-radius:6px;font:600 13px 'DM Sans',Arial,sans-serif}",
    ".bcx-icon:hover{background:rgba(255,255,255,.12)}.bcx-icon:focus-visible{outline:2px solid #9cc9ee}",
    ".bcx-cat{display:flex;align-items:center;gap:8px;padding:8px 16px;border-bottom:1px solid var(--l);background:#fff;font-size:13px;font-weight:600;color:var(--n)}",
    ".bcx-cat select{flex:1;min-width:0;border:1px solid #c9d1da;border-radius:8px;background:#fff;color:#1b1b1b;padding:6px 8px;height:34px;font:14px 'DM Sans',Arial,sans-serif}",
    ".bcx-cat select:focus{outline:none;border-color:var(--b);box-shadow:0 0 0 3px rgba(68,139,202,.2)}",
    ".bcx-log{position:relative;flex:1;overflow-y:auto;padding:16px;background:var(--s);display:flex;flex-direction:column;gap:10px}",
    ".bcx-msg{max-width:88%;padding:10px 13px;border-radius:12px;white-space:normal;word-wrap:break-word}",
    ".bcx-bot{background:#fff;border:1px solid var(--l);align-self:flex-start;border-bottom-left-radius:4px}",
    ".bcx-user{background:var(--b);color:#fff;align-self:flex-end;border-bottom-right-radius:4px}",
    ".bcx-msg p{margin:0 0 6px}.bcx-msg p:last-child{margin-bottom:0}",
    ".bcx-model{font:700 18px Exo,'DM Sans',Arial,sans-serif;color:var(--n);margin:2px 0 6px}",
    ".bcx-kv{width:100%;border-collapse:collapse;margin:6px 0;font-size:14px}",
    ".bcx-kv th,.bcx-kv td{text-align:left;padding:4px 0;border-bottom:1px solid #eef0f3;vertical-align:top;font-size:14px}",
    ".bcx-kv th{font-weight:500;color:var(--m);padding-right:10px;width:48%}.bcx-kv td{font-weight:600}",
    ".bcx-tag{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#1f7a4d;background:#e8f5ee;border-radius:999px;padding:2px 8px}",
    ".bcx-tag.bcx-no{color:#b3261e;background:#fdecea}.bcx-tag.bcx-warn{color:#9a5b12;background:#fff4e5}",
    ".bcx-alt{margin:6px 0 0;padding-left:18px}.bcx-alt li{font-size:14px;margin:2px 0}",
    ".bcx-note{font-size:12px;color:var(--m);margin-top:6px}",
    ".bcx-links{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}",
    ".bcx-links a,.bcx-msg a{display:inline;margin:0;padding:0;color:var(--bd);font-weight:600;font-size:14px;text-decoration:underline;line-height:1.4}",
    ".bcx-chips{display:flex;flex-wrap:wrap;gap:6px;padding:0 16px 10px;background:var(--s)}",
    ".bcx-chip{border:1px solid var(--l);background:#fff;color:var(--n);border-radius:999px;padding:5px 11px;font:500 13px 'DM Sans',Arial,sans-serif;cursor:pointer}",
    ".bcx-chip:hover{border-color:var(--b)}",
    ".bcx-form{display:flex;gap:8px;padding:12px;border-top:1px solid var(--l);background:#fff}",
    ".bcx-input{flex:1;min-width:0;border:1px solid #c9d1da;border-radius:10px;padding:10px 12px;font:15px 'DM Sans',Arial,sans-serif;resize:none;height:44px;max-height:120px;color:#1b1b1b}",
    ".bcx-input:focus{outline:none;border-color:var(--b);box-shadow:0 0 0 3px rgba(68,139,202,.2)}",
    ".bcx-send{border:0;border-radius:10px;background:var(--b);color:#fff;font:600 15px 'DM Sans',Arial,sans-serif;padding:0 16px;cursor:pointer;min-width:64px}",
    ".bcx-send:hover{background:var(--bd)}.bcx-send:focus-visible{outline:2px solid var(--n);outline-offset:2px}",
    ".bcx-typing{display:inline-flex;gap:4px;align-items:center}.bcx-typing i{width:6px;height:6px;border-radius:50%;background:#9aa7b5;animation:bcx-b 1s infinite}",
    ".bcx-typing i:nth-child(2){animation-delay:.15s}.bcx-typing i:nth-child(3){animation-delay:.3s}",
    "@keyframes bcx-b{0%,80%,100%{opacity:.3}40%{opacity:1}}",
    "@media (prefers-reduced-motion:reduce){.bcx-typing i{animation:none}}",
    "@media (max-width:520px){.bcx-panel{right:0;bottom:0;width:100vw;max-width:100vw;height:100%;max-height:100%;border-radius:0}.bcx-launch{right:12px;bottom:12px}}",
  ].join("\n");

  // ---------------------------------------------------------------- state
  // catalogue: the one the user picked, "" = detect from the message; catalogues: the list to pick from
  var state = { open: false, context: null, history: [], catalogue: "", catalogues: [] };
  /*
   * Privacy: the conversation lives in this page's memory only, so a refresh,
   * closing the tab or reopening the site deletes it. The one exception is
   * following a link to another page of this site: it is handed over through
   * sessionStorage (this tab only), and the next page deletes it on reading.
   */
  try {
    var nav = performance.getEntriesByType("navigation")[0];
    var saved = JSON.parse(sessionStorage.getItem(STORE) || "null");
    sessionStorage.removeItem(STORE);
    ["bcx-chat-v1", "bcx-chat-v2"].forEach(function (k) { sessionStorage.removeItem(k); }); // left by earlier versions
    if (saved && nav && nav.type === "navigate" && Date.now() - saved.at < 30000) state = saved.state;
  } catch (e) { /* ignore */ }

  var leaving = null; // set when a link to another page of this site is clicked
  function onLinkClick(e) {
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    if ((a.target && a.target !== "_self") || a.hasAttribute("download") || a.origin !== location.origin || (a.pathname === location.pathname && a.hash)) return;
    leaving = { at: Date.now(), finder: a.getAttribute("data-finder") };
  }
  function onPageHide() {
    if (!leaving || Date.now() - leaving.at > 10000) return;
    try {
      sessionStorage.setItem(STORE, JSON.stringify({ at: Date.now(), state: { open: state.open, catalogue: state.catalogue, catalogues: state.catalogues, context: state.context, history: state.history.slice(-40) } }));
      if (leaving.finder) sessionStorage.setItem(FINDER_STORE, JSON.stringify({ at: Date.now(), params: JSON.parse(leaving.finder) }));
    } catch (e) { /* ignore */ }
    leaving = null;
  }

  // ---------------------------------------------------------------- helpers
  function esc(v) {
    return String(v === null || v === undefined ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function fmt(v, unit) {
    if (v === null || v === undefined || (typeof v === "number" && !isFinite(v))) return "—";
    return esc(v) + (unit ? " " + esc(unit) : "");
  }
  function signed(v, unit) { return v === null || v === undefined ? "—" : (v > 0 ? "+" : "") + fmt(Math.round(v * 1000) / 1000, unit); }
  function kv(rows) {
    return '<table class="bcx-kv"><tbody>' + rows.filter(function (r) { return r[1] !== null && r[1] !== undefined && r[1] !== "—"; })
      .map(function (r) { return "<tr><th>" + esc(r[0]) + "</th><td>" + r[1] + "</td></tr>"; }).join("") + "</tbody></table>";
  }
  // the values travel with the click, not in the address: addresses end up in browser history and analytics
  function finderLink(catalogue, input) {
    var p = { catalogue: catalogue };
    Object.keys(input).forEach(function (k) { if (k !== "refrigerant") p[k] = input[k]; });
    return 'href="' + FINDER + '" data-finder="' + esc(JSON.stringify(p)) + '"';
  }
  function specRows(u) {
    return Object.keys(u.specifications || {}).map(function (k) { var v = u.specifications[k]; return [k, v === null ? "not given" : esc(v)]; });
  }
  function name(u) { return esc(u.model) + (u.variant ? " (" + esc(u.variant) + ")" : ""); }
  function ratingText(u) { return u.ratings.map(function (r) { return fmt(r.value, r.unit); }).join(", "); }
  function notes(list) {
    return list && list.length ? '<p><span class="bcx-tag bcx-warn">Please note</span></p><ul class="bcx-alt">' + list.map(function (w) { return "<li>" + esc(w.message || w) + "</li>"; }).join("") + "</ul>" : "";
  }
  var KNOWN = {
    capacity_kw: ["", "kW"], sst_c: ["", "°C SST"], ambient_c: ["", "°C ambient"], air_flow_m3h: ["", "m3/hr"], surface_area_m2: ["", "m2"], family: ["family ", ""],
    max_power_kw: ["power input up to ", "kW"], max_sdt_c: ["SDT up to ", "°C"],
    min_air_throw_m: ["throw at least ", "m"], max_length_mm: ["length up to ", "mm"], max_width_mm: ["width up to ", "mm"], max_height_mm: ["height up to ", "mm"],
  };
  function known(p) {
    var parts = Object.keys(KNOWN).filter(function (k) { return p[k] != null; }).map(function (k) { return KNOWN[k][0] + fmt(p[k], KNOWN[k][1]); });
    if (p.electric_defrost != null) parts.push(p.electric_defrost ? "electric defrost" : "no electric defrost");
    return parts.join(", ");
  }

  // ---------------------------------------------------------------- answers (HTML built from server data only)
  function answerRecommended(data) {
    var res = data.result, r = res.recommended, p = r.performance;
    var rows = [];
    r.ratings.forEach(function (x) {
      rows.push([x.label, "<strong>" + fmt(x.value, x.unit) + "</strong> (you need " + fmt(x.required, x.unit) + ")"], ["Margin", signed(x.margin_pct, "%")]);
    });
    if (res.conditions) rows.push(
      ["Conditions", fmt(p.sst_c, "°C SST") + " · " + fmt(p.ambient_c, "°C ambient")],
      ["Power input", fmt(p.power_kw, "kW")], ["Condensing SDT", fmt(p.sdt_c, "°C")], ["COP", fmt(p.cop)]);
    var earlier = {};
    (data.parse.from_context || []).forEach(function (k) { if (res.input[k] !== undefined) earlier[k] = res.input[k]; });
    var kept = known(earlier);
    var html = (data.parse.notes || []).map(function (x) { return "<p>" + esc(x) + "</p>"; }).join("") +
      (kept ? '<p class="bcx-note">Kept from your earlier messages: ' + kept + "</p>" : "") +
      '<span class="bcx-tag">Most suitable model</span>' + (p.status === "interpolated" ? ' <span class="bcx-tag bcx-warn">Interpolated</span>' : "") +
      '<div class="bcx-model">' + esc(r.model) + '</div><div class="bcx-note">' + esc(r.catalogue_label) + "</div>" + kv(rows.concat(specRows(r)));
    if (data.explanation && data.explanation.source === "ai" && data.explanation.text) html += "<p>" + esc(data.explanation.text) + "</p>";
    html += notes(res.warnings);
    if (res.alternatives.length) {
      html += "<p><strong>Next larger options:</strong></p><ul class=\"bcx-alt\">" + res.alternatives.map(function (a) {
        return "<li>" + name(a) + " — " + ratingText(a) + (a.performance.power_kw != null ? ", " + fmt(a.performance.power_kw, "kW") + " input" : "") + "</li>";
      }).join("") + "</ul>";
    }
    html += mentionedVerdict(data);
    html += '<div class="bcx-links"><a ' + finderLink(res.catalogue.id, res.input) + '>Open in Model Finder</a><a href="' + CONTACT + '">Talk to an engineer</a></div>';
    return html;
  }

  function answerNoMatch(data) {
    var res = data.result;
    var html = '<span class="bcx-tag bcx-no">No suitable model</span><p>No suitable model was found in the ' + esc(res.catalogue.label) + " catalogue for " + known(res.input) + ".</p>";
    html += "<ul class=\"bcx-alt\">" + (res.no_match_reasons || []).map(function (r) {
      return "<li>" + esc(r.message) + (r.suggestion ? " " + esc(r.suggestion) : "") + "</li>";
    }).join("") + "</ul>";
    if (res.largest_available) html += "<p><strong>Largest model available:</strong></p><div class=\"bcx-model\">" + name(res.largest_available) + "</div>" + kv([["Rating", ratingText(res.largest_available)]].concat(specRows(res.largest_available)));
    html += notes((data.parse.notes || []).concat(res.warnings || [])) + mentionedVerdict(data);
    html += '<div class="bcx-links"><a href="' + CONTACT + '">Contact the technical team</a></div>' +
      '<div class="bcx-note">You can change one value in your next message.</div>';
    return html;
  }

  // "Is R63/2CES-3Y enough?" -> verdict for the model the user named
  function mentionedVerdict(data) {
    if (!data.units || !data.units.length || !data.result) return "";
    var res = data.result;
    return data.units.map(function (u) {
      if (res.recommended && res.recommended.id === u.id) return "<p>✓ " + name(u) + " is the recommended model.</p>";
      var alt = (res.qualifying || []).filter(function (a) { return a.id === u.id; })[0];
      if (alt) return "<p>✓ " + name(u) + " is also suitable (" + ratingText(alt) + "), but " + esc(res.recommended.model) + " is the closer fit.</p>";
      var rej = (res.rejected || []).filter(function (x) { return x.id === u.id; })[0];
      if (rej) return '<p><span class="bcx-tag bcx-no">Not suitable</span> ' + name(u) + ": " + esc(rej.reason) + "</p>";
      return "";
    }).join("");
  }

  function answerUnits(data) {
    var html = data.units.map(function (u) {
      var rows = [], c = u.at_condition;
      if (c && c.status !== "not_rated") rows.push(["At " + c.sst_c + " °C SST / " + c.ambient_c + " °C" + (c.status === "interpolated" ? " (interpolated)" : ""), "<strong>" + fmt(c.capacity_kw, "kW") + "</strong>, " + fmt(c.power_kw, "kW") + " input" + (c.sdt_c != null ? ", SDT " + fmt(c.sdt_c, "°C") : "")]);
      else if (c) rows.push(["At " + c.sst_c + " °C SST / " + c.ambient_c + " °C", esc(c.reason)]);
      if (u.rated_sst_range_c) rows.push(
        ["Capacity range", esc(u.capacity_range_kw[0] + " – " + u.capacity_range_kw[1]) + " kW"],
        ["Rated SST", esc(u.rated_sst_range_c[0] + " to " + u.rated_sst_range_c[1]) + " °C"],
        ["Rated ambients", esc(u.rated_ambients_c.join(", ")) + " °C"]);
      return '<div class="bcx-model">' + name(u) + '</div><div class="bcx-note">' + esc(u.catalogue_label) + "</div>" + kv(rows.concat(specRows(u))) +
        notes((u.excluded ? ["This model is never recommended: " + u.excluded] : []).concat(u.notes || []));
    }).join("");
    var missing = (data.parse.missing || []).filter(function (k) { return k !== "catalogue"; });
    if (missing.length) html += "<p>To check whether it fits your job, tell me your " + esc(missingText(missing)) + ".</p>";
    return html;
  }

  function missingText(m) {
    var names = { capacity_kw: "required cooling capacity (kW)", sst_c: "evaporating temperature (SST, °C)", ambient_c: "ambient temperature (°C)", air_flow_or_surface_area: "required air flow (m3/hr) or surface area (m2)" };
    var list = m.map(function (k) { return names[k] || k; });
    return list.length > 1 ? list.slice(0, -1).join(", ") + " and " + list[list.length - 1] : list[0];
  }

  function answerClarify(data) {
    var p = data.parse;
    var html = "";
    var have = known(p.params);
    (p.notes || []).forEach(function (x) { html += "<p>" + esc(x) + "</p>"; });
    if (have) html += "<p>Got it so far: <strong>" + have + "</strong>.</p>";
    if (p.ambiguities && p.ambiguities.length) html += "<ul class=\"bcx-alt\">" + p.ambiguities.map(function (a) { return "<li>" + esc(a) + "</li>"; }).join("") + "</ul>";
    if (p.clarification) html += "<p>" + esc(p.clarification) + "</p>";
    return html;
  }

  // ---------------------------------------------------------------- DOM
  var root = document.createElement("div");
  root.className = "bcx";
  root.innerHTML =
    '<button type="button" class="bcx-launch" aria-controls="bcx-panel" aria-expanded="false">' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>Ask for a model</button>' +
    '<section class="bcx-panel" id="bcx-panel" role="dialog" aria-label="BLUECOLD model selection assistant" hidden>' +
    '<div class="bcx-head"><div class="bcx-grow"><h2>BLUECOLD Model Assistant</h2><p>Condensing units, evaporators, blast freezers, condensers</p></div>' +
    '<button type="button" class="bcx-icon" data-act="reset" title="Start a new requirement">New</button>' +
    '<button type="button" class="bcx-icon" data-act="close" aria-label="Close chat">✕</button></div>' +
    '<label class="bcx-cat">Catalogue<select></select></label>' +
    '<div class="bcx-log" role="log" aria-live="polite"></div>' +
    '<div class="bcx-chips"></div>' +
    '<form class="bcx-form" autocomplete="off"><label class="bcx-grow" style="display:flex;flex:1"><span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Your message</span>' +
    '<textarea class="bcx-input" rows="1" maxlength="1000" placeholder="e.g. ammonia evaporator, 50 kW"></textarea></label>' +
    '<button type="submit" class="bcx-send">Send</button></form></section>';

  var style = document.createElement("style");
  style.textContent = CSS;

  var launch, panel, log, chips, form, input, picker, busy = false;

  function addMsg(role, html, remember) {
    var d = document.createElement("div");
    d.className = "bcx-msg " + (role === "user" ? "bcx-user" : "bcx-bot");
    d.innerHTML = html;
    log.appendChild(d);
    log.scrollTop = role === "bot" && d.offsetHeight > log.clientHeight * 0.6 ? d.offsetTop - 12 : log.scrollHeight;
    if (remember !== false) { state.history.push({ role: role, html: html }); }
    return d;
  }

  var WELCOME = "<p>Hi! Choose a catalogue above or tell me <strong>which product</strong> you need, and your <strong>cooling capacity</strong>, and I'll find the most suitable BLUECOLD model.</p>" +
    "<ul class=\"bcx-alt\"><li>Condensing units also need the evaporating temperature (SST), and air cooled ones the ambient temperature.</li>" +
    "<li>Freon evaporators are selected by air flow (m3/hr) or surface area (m2).</li></ul>" +
    "<p class=\"bcx-note\">You can also ask about a model, e.g. \"specs of R43/2GES-2Y\".</p>";
  var EXAMPLES = ["Air cooled condensing unit, 6 kW at -10 °C SST, 38 °C ambient", "Water cooled condensing unit, 20 kW at -10 SST", "Ammonia evaporator, 50 kW", "Freon evaporator, 10000 m3/hr"];

  function setChips(list) {
    chips.innerHTML = list.map(function (e) { return '<button type="button" class="bcx-chip">' + esc(e) + "</button>"; }).join("");
  }
  function renderChips() { setChips(state.history.length > 1 ? [] : EXAMPLES); }

  function renderCatalogues() {
    picker.innerHTML = '<option value="">Detect from my message</option>' + state.catalogues.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.label) + "</option>"; }).join("");
    picker.value = state.catalogue;
  }
  // fetched when the chat is first opened; until then (or if it fails) the product is read from the message
  function loadCatalogues() {
    if (state.catalogues.length) return;
    fetch("/api/catalogue").then(function (r) { return r.json(); }).then(function (m) {
      if (!m.ok) return;
      state.catalogues = m.catalogues.map(function (c) { return { id: c.id, label: c.label }; });
      renderCatalogues();
    }).catch(function () { /* tried again the next time the chat is opened */ });
  }
  function pickCatalogue() {
    state.catalogue = picker.value;
    if (state.catalogue) setChips([]); // the suggestions name other products
    else {
      if (state.context) state.context.catalogue = null; // back to detecting: forget the earlier product
      renderChips();
    }
  }

  function restore() {
    renderCatalogues();
    log.innerHTML = "";
    if (!state.history.length) addMsg("bot", WELCOME);
    else state.history.forEach(function (m) { addMsg(m.role, m.html, false); });
    renderChips();
  }

  var session = 0; // an answer that arrives after a reset belongs to the deleted chat
  function reset() { session++; busy = false; state.context = null; state.history = []; state.catalogue = ""; restore(); }

  function setOpen(open) {
    state.open = open;
    panel.hidden = !open;
    launch.hidden = open;
    fit();
    launch.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) { loadCatalogues(); log.scrollTop = log.scrollHeight; setTimeout(function () { input.focus(); }, 0); }
    else launch.focus();
  }

  function send(text) {
    text = String(text || "").trim();
    if (!text || busy) return;
    busy = true;
    addMsg("user", esc(text));
    chips.innerHTML = "";
    var typing = addMsg("bot", '<span class="bcx-typing" aria-label="Looking up the catalogue"><i></i><i></i><i></i></span>', false);
    var mine = session;
    fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: text, catalogue: state.catalogue || null, context: state.context }) })
      .then(function (r) { return r.json().catch(function () { return { ok: false, error: "Unexpected server response (" + r.status + ")." }; }); })
      .then(function (data) {
        if (mine !== session) return;
        typing.remove();
        if (!data || !data.ok) { addMsg("bot", "<p>" + esc((data && data.error) || "Sorry, something went wrong.") + "</p>"); return; }
        state.context = data.parse.params;
        var html;
        if (data.about_model) html = answerUnits(data) + mentionedVerdict(data);
        else if (data.result) html = data.result.status === "recommended" ? answerRecommended(data) : data.result.status === "no_match" ? answerNoMatch(data) : "<p>" + esc((data.result.errors || []).map(function (e) { return e.message; }).join(" ")) + "</p>";
        else if (data.units && data.units.length) html = answerUnits(data);
        else html = answerClarify(data);
        addMsg("bot", html);
        // the product choices are offered as buttons
        setChips((data.parse.catalogue_options || []).map(function (o) { return o.label; }));
      })
      .catch(function () {
        if (mine !== session) return;
        typing.remove();
        addMsg("bot", '<p>I couldn\'t reach the selection service. Please try again, or use the <a href="' + FINDER + '">Model Finder</a>.</p>');
      })
      .then(function () { if (mine === session) busy = false; });
  }

  function fit() {
    var vv = window.visualViewport;
    if (!vv) return;
    var small = vv.width <= 520;
    if (small && !panel.hidden) {
      panel.style.cssText = "left:" + vv.offsetLeft + "px;top:" + vv.offsetTop + "px;right:auto;bottom:auto;width:" + vv.width + "px;height:" + vv.height + "px;max-width:none;max-height:none";
    } else panel.style.cssText = "";
    launch.style.cssText = small ? "right:auto;bottom:auto;left:" + Math.max(8, vv.offsetLeft + vv.width - launch.offsetWidth - 12) + "px;top:" + Math.max(8, vv.offsetTop + vv.height - launch.offsetHeight - 12) + "px" : "";
  }

  function init() {
    document.head.appendChild(style);
    document.body.appendChild(root);
    launch = root.querySelector(".bcx-launch");
    panel = root.querySelector(".bcx-panel");
    log = root.querySelector(".bcx-log");
    chips = root.querySelector(".bcx-chips");
    form = root.querySelector(".bcx-form");
    input = root.querySelector(".bcx-input");
    picker = root.querySelector(".bcx-cat select");

    restore();
    if (state.open) { panel.hidden = false; launch.hidden = true; loadCatalogues(); }
    fit();
    if (window.visualViewport) { visualViewport.addEventListener("resize", fit); visualViewport.addEventListener("scroll", fit); }
    window.addEventListener("resize", fit);
    document.addEventListener("click", onLinkClick);
    window.addEventListener("pagehide", onPageHide);
    // the Back button can bring back a frozen copy of the page: drop its old chat
    window.addEventListener("pageshow", function (e) { if (e.persisted) { leaving = null; reset(); input.value = ""; setOpen(false); } });

    launch.addEventListener("click", function () { setOpen(true); });
    root.querySelector('[data-act="close"]').addEventListener("click", function () { setOpen(false); });
    root.querySelector('[data-act="reset"]').addEventListener("click", function () {
      reset(); input.focus();
    });
    panel.addEventListener("keydown", function (e) { if (e.key === "Escape") setOpen(false); });
    form.addEventListener("submit", function (e) { e.preventDefault(); var t = input.value; input.value = ""; send(t); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); var t = input.value; input.value = ""; send(t); }
    });
    picker.addEventListener("change", pickCatalogue);
    chips.addEventListener("click", function (e) { var c = e.target.closest(".bcx-chip"); if (c) send(c.textContent); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
