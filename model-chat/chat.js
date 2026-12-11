/*
 * BLUECOLD "Ask for a model" chat — site-wide floating assistant.
 *
 * The user types requirements in their own words; the server (/api/assistant)
 * extracts capacity, SST and ambient, and the deterministic selection engine
 * picks the most suitable unit from verified catalogue data. The chat keeps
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
  var STORE = "bcx-chat-v1";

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
  var state = { open: false, context: null, history: [] };
  try { var saved = JSON.parse(sessionStorage.getItem(STORE) || "null"); if (saved) state = saved; } catch (e) { /* ignore */ }
  function save() {
    try { state.history = state.history.slice(-40); sessionStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* ignore */ }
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
  function finderLink(p) {
    return FINDER + "?capacity=" + encodeURIComponent(p.capacity_kw) + "&sst=" + encodeURIComponent(p.sst_c) + "&ambient=" + encodeURIComponent(p.ambient_c);
  }
  function specRows(u) {
    var s = u.specifications || {};
    return [
      ["Suction connection", s.suction_connection ? esc(s.suction_connection) : null],
      ["Discharge connection", s.discharge_connection ? esc(s.discharge_connection) : null],
      ["Weight", s.weight_kg != null ? fmt(s.weight_kg, "kg") : null],
      ["Size (L × W × H)", s.length_mm != null ? esc(s.length_mm + " × " + s.width_mm + " × " + s.height_mm) + " mm" : null],
    ];
  }
  function known(p) {
    var parts = [];
    if (p.capacity_kw != null) parts.push(fmt(p.capacity_kw, "kW"));
    if (p.sst_c != null) parts.push(fmt(p.sst_c, "°C SST"));
    if (p.ambient_c != null) parts.push(fmt(p.ambient_c, "°C ambient"));
    return parts.join(", ");
  }

  // ---------------------------------------------------------------- answers (HTML built from server data only)
  function answerRecommended(data) {
    var res = data.result, r = res.recommended, p = r.performance;
    var html = '<span class="bcx-tag">Most suitable model</span><div class="bcx-model">' + esc(r.model) + "</div>" +
      kv([
        ["Cooling capacity", "<strong>" + fmt(p.cooling_capacity_kw, "kW") + "</strong> (you need " + fmt(r.required_capacity_kw, "kW") + ")"],
        ["Margin", signed(r.capacity_margin_kw, "kW") + " (" + signed(r.capacity_margin_pct, "%") + ")"],
        ["Conditions", fmt(p.sst_c, "°C SST") + " · " + fmt(p.ambient_temperature_c, "°C ambient")],
        ["Power input", fmt(p.power_input_kw, "kW")],
        ["Condensing SDT", fmt(p.condensing_sdt_c, "°C")],
        ["Compressor", esc(r.compressor_type + " · " + r.refrigerant)],
      ].concat(specRows(r)));
    if (data.explanation && data.explanation.source === "ai" && data.explanation.text) html += "<p>" + esc(data.explanation.text) + "</p>";
    else {
      var smaller = (res.rejected || []).filter(function (x) { return x.reason_code === "insufficient_capacity"; }).length;
      if (smaller) html += "<p>It is the smallest unit that meets your load: " + smaller + " smaller unit" + (smaller > 1 ? "s don't" : " doesn't") + " reach " + fmt(r.required_capacity_kw, "kW") + " at this condition.</p>";
    }
    if (res.alternatives.length) {
      html += "<p><strong>Next larger options:</strong></p><ul class=\"bcx-alt\">" + res.alternatives.slice(0, 3).map(function (a) {
        return "<li>" + esc(a.model) + " — " + fmt(a.performance.cooling_capacity_kw, "kW") + ", " + fmt(a.performance.power_input_kw, "kW") + " input</li>";
      }).join("") + "</ul>";
    }
    html += mentionedVerdict(data);
    html += '<div class="bcx-links"><a href="' + esc(finderLink(res.input)) + '">Full specifications &amp; all options</a><a href="' + CONTACT + '">Talk to an engineer</a></div>' +
      '<div class="bcx-note">From verified catalogue data at exactly this SST and ambient. Ask "make it 8 kW" or "what about 41 ambient" to change one value.</div>';
    return html;
  }

  function answerNoMatch(data) {
    var res = data.result;
    var html = '<span class="bcx-tag bcx-no">No suitable model</span><p>No suitable model was found in the available BLUECOLD catalogue for ' + esc(known(res.input)) + ".</p>";
    html += "<ul class=\"bcx-alt\">" + (res.no_match_reasons || []).map(function (r) {
      return "<li>" + esc(r.message) + (r.suggestion ? " " + esc(r.suggestion) : "") + "</li>";
    }).join("") + "</ul>";
    html += mentionedVerdict(data);
    html += '<div class="bcx-links"><a href="' + CONTACT + '">Contact the technical team</a></div>' +
      '<div class="bcx-note">You can change a value, e.g. "use 38 ambient" or "SST -10".</div>';
    return html;
  }

  // "Is R63/2CES-3Y enough?" -> verdict for the model the user named
  function mentionedVerdict(data) {
    if (!data.units || !data.units.length || !data.result) return "";
    var res = data.result;
    return data.units.map(function (u) {
      if (res.recommended && res.recommended.id === u.id) return "<p>✓ " + esc(u.model) + " is the recommended unit.</p>";
      var alt = (res.alternatives || []).filter(function (a) { return a.id === u.id; })[0];
      if (alt) return "<p>✓ " + esc(u.model) + " is also suitable (" + fmt(alt.performance.cooling_capacity_kw, "kW") + "), but larger than needed.</p>";
      var rej = (res.rejected || []).filter(function (x) { return x.id === u.id; })[0];
      if (rej) return '<p><span class="bcx-tag bcx-no">Not suitable</span> ' + esc(u.model) + ": " + esc(rej.reason) + "</p>";
      return "";
    }).join("");
  }

  function answerUnits(data) {
    var p = data.parse.params;
    var html = data.units.map(function (u) {
      var rows = [
        ["Compressor", esc(u.compressor_type + " · " + u.refrigerant)],
        ["Capacity range", u.capacity_range_kw ? esc(u.capacity_range_kw[0] + " – " + u.capacity_range_kw[1]) + " kW" : null],
        ["Rated SST", u.rated_sst_range_c ? esc(u.rated_sst_range_c[0] + " to " + u.rated_sst_range_c[1]) + " °C" : null],
        ["Rated ambients", u.rated_ambients_c && u.rated_ambients_c.length ? esc(u.rated_ambients_c.join(", ")) + " °C" : null],
      ].concat(specRows(u));
      var c = u.at_condition;
      if (c && c.status === "verified") rows.unshift(["At " + c.sst_c + " °C SST / " + c.ambient_temperature_c + " °C", "<strong>" + fmt(c.cooling_capacity_kw, "kW") + "</strong>, " + fmt(c.power_input_kw, "kW") + " input, SDT " + fmt(c.condensing_sdt_c, "°C")]);
      else if (c) rows.unshift(["At " + c.sst_c + " °C SST / " + c.ambient_temperature_c + " °C", c.status === "not_rated" ? "No catalogue data at this condition" : "Held for verification"]);
      return '<div class="bcx-model">' + esc(u.model) + "</div>" +
        (u.status !== "verified" ? '<span class="bcx-tag bcx-warn">Data under review</span>' : "") + kv(rows);
    }).join("");
    if (data.parse.missing.length) html += "<p>To check whether it fits your job, tell me your " + esc(missingText(data.parse.missing)) + ".</p>";
    return html;
  }

  function missingText(m) {
    var names = { capacity_kw: "required cooling capacity (kW)", sst_c: "evaporating temperature (SST, °C)", ambient_c: "ambient temperature (°C)" };
    var list = m.map(function (k) { return names[k]; });
    return list.length > 1 ? list.slice(0, -1).join(", ") + " and " + list[list.length - 1] : list[0];
  }

  function answerClarify(data) {
    var p = data.parse;
    var html = "";
    var have = known(p.params);
    (p.notes || []).forEach(function (n) { html += "<p>" + esc(n) + "</p>"; });
    if (have) html += "<p>Got it so far: <strong>" + have + "</strong>.</p>";
    if (p.ambiguities && p.ambiguities.length) html += "<ul class=\"bcx-alt\">" + p.ambiguities.map(function (a) { return "<li>" + esc(a) + "</li>"; }).join("") + "</ul>";
    if (p.missing.length) html += "<p>Please tell me the " + esc(missingText(p.missing)) + ".</p>";
    if (/room or product temperature/.test(p.clarification || "")) html += '<p class="bcx-note">A room temperature is not the SST: the evaporating temperature is usually several degrees lower. If you are not sure, our engineers can help.</p>';
    if (!have && !(p.ambiguities && p.ambiguities.length)) html += '<p class="bcx-note">Example: "6 kW at -10 °C SST and 38 °C ambient".</p>';
    return html;
  }

  // ---------------------------------------------------------------- DOM
  var root = document.createElement("div");
  root.className = "bcx";
  root.innerHTML =
    '<button type="button" class="bcx-launch" aria-controls="bcx-panel" aria-expanded="false">' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>Ask for a model</button>' +
    '<section class="bcx-panel" id="bcx-panel" role="dialog" aria-label="BLUECOLD model selection assistant" hidden>' +
    '<div class="bcx-head"><div class="bcx-grow"><h2>BLUECOLD Model Assistant</h2><p>Condensing unit selection from verified catalogue data</p></div>' +
    '<button type="button" class="bcx-icon" data-act="reset" title="Start a new requirement">New</button>' +
    '<button type="button" class="bcx-icon" data-act="close" aria-label="Close chat">✕</button></div>' +
    '<div class="bcx-log" role="log" aria-live="polite"></div>' +
    '<div class="bcx-chips"></div>' +
    '<form class="bcx-form"><label class="bcx-grow" style="display:flex;flex:1"><span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Your message</span>' +
    '<textarea class="bcx-input" rows="1" maxlength="1000" placeholder="e.g. 6 kW at -10 °C SST, 38 °C ambient"></textarea></label>' +
    '<button type="submit" class="bcx-send">Send</button></form></section>';

  var style = document.createElement("style");
  style.textContent = CSS;

  var launch, panel, log, chips, form, input, busy = false;

  function addMsg(role, html, remember) {
    var d = document.createElement("div");
    d.className = "bcx-msg " + (role === "user" ? "bcx-user" : "bcx-bot");
    d.innerHTML = html;
    log.appendChild(d);
    log.scrollTop = role === "bot" && d.offsetHeight > log.clientHeight * 0.6 ? d.offsetTop - 12 : log.scrollHeight;
    if (remember !== false) { state.history.push({ role: role, html: html }); save(); }
    return d;
  }

  var WELCOME = "<p>Hi! Tell me your <strong>required cooling capacity</strong>, <strong>evaporating temperature (SST)</strong> and <strong>ambient temperature</strong>, and I'll find the most suitable BLUECOLD condensing unit.</p>" +
    "<p class=\"bcx-note\">You can also ask about a model, e.g. \"specs of R43/2GES-2Y\".</p>";
  var EXAMPLES = ["6 kW at -10 °C SST and 38 °C ambient", "5.3 kW, SST 2 °C, ambient 30 °C", "10 kW at -10 SST, 41 ambient"];

  function renderChips() {
    chips.innerHTML = state.history.length > 1 ? "" : EXAMPLES.map(function (e) { return '<button type="button" class="bcx-chip">' + esc(e) + "</button>"; }).join("");
  }

  function restore() {
    log.innerHTML = "";
    if (!state.history.length) addMsg("bot", WELCOME);
    else state.history.forEach(function (m) { addMsg(m.role, m.html, false); });
    renderChips();
  }

  function setOpen(open) {
    state.open = open; save();
    panel.hidden = !open;
    launch.hidden = open;
    fit();
    launch.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) { log.scrollTop = log.scrollHeight; setTimeout(function () { input.focus(); }, 0); }
    else launch.focus();
  }

  function send(text) {
    text = String(text || "").trim();
    if (!text || busy) return;
    busy = true;
    addMsg("user", esc(text));
    chips.innerHTML = "";
    var typing = addMsg("bot", '<span class="bcx-typing" aria-label="Looking up the catalogue"><i></i><i></i><i></i></span>', false);
    fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: text, context: state.context }) })
      .then(function (r) { return r.json().catch(function () { return { ok: false, error: "Unexpected server response (" + r.status + ")." }; }); })
      .then(function (data) {
        typing.remove();
        if (!data || !data.ok) { addMsg("bot", "<p>" + esc((data && data.error) || "Sorry, something went wrong.") + "</p>"); return; }
        state.context = data.parse.params;
        var html;
        var aboutModel = data.units && data.units.length && (data.parse.from_context || []).length === 3;
        if (aboutModel) html = answerUnits(data) + mentionedVerdict(data);
        else if (data.result) html = data.result.status === "recommended" ? answerRecommended(data) : data.result.status === "no_match" ? answerNoMatch(data) : "<p>" + esc((data.result.errors || []).map(function (e) { return e.message; }).join(" ")) + "</p>";
        else if (data.units && data.units.length) html = answerUnits(data);
        else html = answerClarify(data);
        addMsg("bot", html);
      })
      .catch(function () {
        typing.remove();
        addMsg("bot", '<p>I couldn\'t reach the selection service. Please try again, or use the <a href="' + FINDER + '">Model Finder</a>.</p>');
      })
      .then(function () { busy = false; save(); });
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

    restore();
    if (state.open) { panel.hidden = false; launch.hidden = true; }
    fit();
    if (window.visualViewport) { visualViewport.addEventListener("resize", fit); visualViewport.addEventListener("scroll", fit); }
    window.addEventListener("resize", fit);

    launch.addEventListener("click", function () { setOpen(true); });
    root.querySelector('[data-act="close"]').addEventListener("click", function () { setOpen(false); });
    root.querySelector('[data-act="reset"]').addEventListener("click", function () {
      state.context = null; state.history = []; save(); restore(); input.focus();
    });
    panel.addEventListener("keydown", function (e) { if (e.key === "Escape") setOpen(false); });
    form.addEventListener("submit", function (e) { e.preventDefault(); var t = input.value; input.value = ""; send(t); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); var t = input.value; input.value = ""; send(t); }
    });
    chips.addEventListener("click", function (e) { var c = e.target.closest(".bcx-chip"); if (c) send(c.textContent); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
