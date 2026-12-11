// Simple static server for the Blue Cold site clone.
// Usage:  node index.js        (then open http://localhost:3000)
//         PORT=8080 node index.js
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;

// Load .env for local development (Vercel injects environment variables itself).
const envFile = path.join(ROOT, ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}

const PORT = process.env.PORT || 3002;

// API routes: the same handlers Vercel runs as serverless functions from /api.
const API = {
  "/api/select": require("./api/select"),
  "/api/assistant": require("./api/assistant"),
  "/api/catalogue": require("./api/catalogue"),
};

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
};

function send404(res) {
  const notFound = path.join(ROOT, "404", "index.html");
  res.writeHead(404, { "Content-Type": MIME[".html"] });
  if (fs.existsSync(notFound)) fs.createReadStream(notFound).pipe(res);
  else res.end("<h1>404 Not Found</h1>");
}

const server = http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    res.writeHead(400);
    return res.end("Bad request");
  }

  const api = API[urlPath.replace(/\/$/, "")];
  if (api) return api(req, res);

  // Never serve dotfiles (.env, .git), dependencies or build tooling
  if (/(^|\/)\./.test(urlPath) || /^\/(node_modules|tools|lib|api)(\/|$)/.test(urlPath)) return send404(res);

  // Resolve inside ROOT only (blocks ../ path traversal)
  let filePath = path.normalize(path.join(ROOT, urlPath));
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  fs.stat(filePath, (err, stat) => {
    if (!err && stat.isDirectory()) {
      // Redirect /folder -> /folder/ so relative links work
      if (!urlPath.endsWith("/")) {
        res.writeHead(301, { Location: req.url.replace(/^([^?]*)/, "$1/") });
        return res.end();
      }
      filePath = path.join(filePath, "index.html");
    }

    fs.stat(filePath, (err2, stat2) => {
      if (err2 || !stat2.isFile()) return send404(res);
      const type = MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream";
      res.writeHead(200, { "Content-Type": type, "Content-Length": stat2.size });
      fs.createReadStream(filePath).pipe(res);
    });
  });
});

// Start on PORT; if it's busy, try the next port automatically.
function start(port, triesLeft = 10) {
  server.once("error", (err) => {
    if (err.code === "EADDRINUSE" && triesLeft > 0) {
      console.log(`Port ${port} is busy, trying ${port + 1}...`);
      start(port + 1, triesLeft - 1);
    } else {
      console.error(err.message);
      process.exit(1);
    }
  });
  server.listen(port, () => {
    console.log(`Blue Cold site running at http://localhost:${port}`);
    console.log("Press Ctrl+C to stop.");
  });
}

start(Number(PORT));
