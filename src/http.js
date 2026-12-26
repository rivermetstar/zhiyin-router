import { brief } from "./share.js";
import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { topics, match } from "./topics.js";
import { Problem, check, filters, integer } from "./validate.js";

async function json(req) {
  check(
    req.headers["content-type"]?.split(";")[0].trim() === "application/json",
    "json_only",
    415,
  );
  const chunks = [];
  let n = 0;
  for await (const c of req) {
    n += c.length;
    check(n <= 2 * 1024 * 1024, "body_too_large", 413);
    chunks.push(c);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Problem("invalid_json");
  }
}

function subscribe(db, req, res) {
  let last = integer(
    req.headers["last-event-id"] ?? db.revision(),
    0,
    Number.MAX_SAFE_INTEGER,
  );
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "X-Accel-Buffering": "no",
  });
  res.write("retry: 3000\n: ready\n\n");
  let idle = 0;
  function poll() {
    if (res.writableNeedDrain) return;
    try {
      const latest = db.revision();
      if (last > latest) {
        last = latest;
        res.write("id: " + last + "\nevent: reset\ndata: {}\n\n");
      }
      for (const item of db.changes(last)) {
        last = item.seq;
        if (
          !res.write(
            "id: " +
              last +
              "\nevent: changed\ndata: " +
              JSON.stringify(item) +
              "\n\n",
          )
        )
          break;
      }
      if (++idle === 15) {
        idle = 0;
        res.write(": alive\n\n");
      }
    } catch {
      res.end();
    }
  }
  const timer = setInterval(poll, 1000);
  res.on("close", () => clearInterval(timer));
  poll();
}

export function api(
  db,
  { token, demo = false, allowImport = false, mcp = false },
) {
  check(/^[a-zA-Z0-9_-]{32,128}$/.test(token ?? ""), "invalid_api_token");
  const expected = Buffer.from("Bearer " + token);
  const assets = new Map(
    [
      ["/", "index.html", "text/html"],
      ["/api.js", "api.js", "text/javascript"],
      ["/app.js", "app.js", "text/javascript"],
      ["/style.css", "style.css", "text/css"],
    ].map(([path, file, mime]) => [
      path,
      [readFileSync(new URL("../web/" + file, import.meta.url)), mime],
    ]),
  );
  const server = createServer(
    { requestTimeout: 15000, headersTimeout: 10000 },
    async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'; img-src 'self' data:",
      );
      const send = (data, status = 200) => {
        res.writeHead(status, {
          "Content-Type": "application/json; charset=utf-8",
        });
        res.end(JSON.stringify(data));
      };
      try {
        const origin = "http://127.0.0.1:" + server.address().port;
        check(
          "http://" + req.headers.host === origin &&
            (!req.headers.origin || req.headers.origin === origin),
          "origin_denied",
          403,
        );
        check(
          req.url?.startsWith("/") && !req.url.startsWith("//"),
          "invalid_url",
        );
        const u = new URL(req.url, origin);
        const path = u.pathname;
        if (req.method === "GET" && assets.has(path)) {
          const [body, type] = assets.get(path);
          res.writeHead(200, { "Content-Type": type + "; charset=utf-8" });
          return res.end(body);
        }
        const auth = Buffer.from(req.headers.authorization ?? "");
        check(
          expected.length === auth.length && timingSafeEqual(expected, auth),
          "unauthorized",
          401,
        );
        if (path === "/mcp" && mcp) {
          if (req.method !== "POST") {
            res.setHeader("Allow", "POST");
            return send({ error: "post_only" }, 405);
          }
          const body = await json(req);
          check(!Array.isArray(body), "no_batch");
          const { mcpPost } = await import("./mcp.js");
          await mcpPost(db, demo, req, res, body);
          return;
        }
        if (req.method === "GET") {
          if (path === "/v1/status")
            return send({
              demo,
              keepText: db.keepText,
              allowImport,
              mcp,
              topics,
              revision: db.revision(),
            });
          if (path === "/v1/report")
            return send(db.report(filters(u.searchParams)));
          if (path === "/v1/history")
            return send({ items: db.query(filters(u.searchParams, true)) });
          if (path === "/v1/events") return subscribe(db, req, res);
        } else if (req.method === "POST") {
          if (path === "/v1/brief") return send(brief((await json(req)) ?? {}));
          if (path === "/v1/match") {
            const body = await json(req);
            check(
              typeof body?.text === "string" &&
                body.text.trim() &&
                body.text.length <= 1000,
              "invalid_text",
            );
            return send(match(db.report(filters(u.searchParams)), body.text));
          }
          if (path === "/v1/import") {
            check(allowImport, "import_disabled", 403);
            const data = await json(req);
            return send(db.ingest(data?.messages));
          }
        }
        throw new Problem("not_found", 404);
      } catch (e) {
        if (res.headersSent) return res.end();
        if (e instanceof Problem) return send({ error: e.message }, e.status);
        send({ error: "local_error" }, 500);
      }
    },
  );
  server.maxConnections = 64;
  server.on("clientError", (_e, socket) => socket.destroy());
  return server;
}
