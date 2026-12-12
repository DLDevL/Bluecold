/*
 * Minimal helpers so the same handlers run on Vercel serverless functions
 * (api/*.js) and on the local static server (index.js).
 */
const MAX_BODY = 16 * 1024;

function readJson(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "object") return Promise.resolve(req.body);
    try { return Promise.resolve(JSON.parse(String(req.body) || "{}")); } catch { return Promise.reject(new Error("invalid JSON")); }
  }
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error("request body too large")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}); }
      catch { reject(new Error("invalid JSON")); }
    });
    req.on("error", reject);
  });
}

function send(res, status, body) {
  const json = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(json);
}

// Best-effort per-instance rate limit for endpoints that may call the AI API.
const hits = new Map();
function rateLimited(req, limit = 30, windowMs = 60_000) {
  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "local").split(",")[0].trim();
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > limit;
}

function handler(methods, fn) {
  return async (req, res) => {
    if (!methods.includes(req.method)) {
      res.setHeader("Allow", methods.join(", "));
      return send(res, 405, { ok: false, error: `Method ${req.method} not allowed` });
    }
    try {
      await fn(req, res);
    } catch (e) {
      if (e.expose) { console.error(e.message); return send(res, 503, { ok: false, error: e.message }); } // e.g. a catalogue file is missing
      const status = /invalid JSON|too large/.test(e.message) ? 400 : 500;
      send(res, status, { ok: false, error: status === 400 ? e.message : "Internal error" });
      if (status === 500) console.error(e);
    }
  };
}

module.exports = { readJson, send, rateLimited, handler };
