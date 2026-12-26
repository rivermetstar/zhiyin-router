// Read-only contract of yunsur/douyin-mcp v0.1.0. The model cannot supply a
// URL, tool name, filesystem path, cookie, or a new destination for the token.
import { setTimeout as sleep } from "node:timers/promises";
import { check, integer, Problem } from "./validate.js";

const routes = Object.freeze({
  check_login_status: ["GET", "/login/status"],
  list_conversations: ["POST", "/im/conversations"],
  get_conversation_history: ["POST", "/im/conversation/history"],
  get_video_detail: ["POST", "/video/detail"],
});
const limit = 12 * 1024 * 1024;
const asError = (code, status = 502) => new Problem(code, status);

export function parseWire(text) {
  // Native JSON.parse would round Go int64 IDs. Reject imprecise exponents.
  try {
    return JSON.parse(text, (_k, v, ctx) => {
      if (
        typeof v !== "number" ||
        Number.isSafeInteger(v) ||
        !Number.isInteger(v)
      )
        return v;
      check(/^-?\d+$/.test(ctx?.source), "unsafe_integer", 502);
      return ctx.source;
    });
  } catch {
    throw asError("bad_upstream_json");
  }
}

async function bounded(response) {
  check(
    Number(response.headers.get("content-length") ?? 0) <= limit,
    "response_too_large",
    502,
  );
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body ?? []) {
    total += chunk.byteLength;
    check(total <= limit, "response_too_large", 502);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function guard(status, mcp) {
  if (status === 401 || status === 403) throw asError("upstream_denied", 401);
  if (status === 429) throw asError("rate_limited", 429);
  if (mcp && [404, 405, 501].includes(status)) throw asError("mcp_unavailable");
  if ([408, 502, 503, 504].includes(status))
    throw asError("transport_down", 503);
  if (status >= 300) throw asError("upstream_refused");
}

function httpReader(base, auth, timeout) {
  return {
    mode: "http",
    close: async () => {},
    async read(method, args = {}) {
      check(Object.hasOwn(routes, method), "unsupported_read");
      const [verb, path] = routes[method];
      for (let attempt = 0; attempt <= 2; attempt++) {
        try {
          const res = await fetch(base + "/api/v1" + path, {
            method: verb,
            headers: auth,
            redirect: "manual",
            body: verb === "POST" ? JSON.stringify(args) : undefined,
            signal: AbortSignal.timeout(timeout),
          });
          guard(res.status, false);
          const result = parseWire(await bounded(res));
          check(
            result?.success === true && Object.hasOwn(result, "data"),
            "invalid_envelope",
            502,
          );
          return result.data;
        } catch (e) {
          if (e instanceof Problem && e.message !== "transport_down") throw e;
          if (attempt === 2) throw asError("transport_down", 503);
          await sleep(180 * 2 ** attempt);
        }
      }
    },
  };
}

async function mcpReader(base, auth, timeout, enrich) {
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { StreamableHTTPClientTransport } =
    await import("@modelcontextprotocol/sdk/client/streamableHttp.js");
  const client = new Client({ name: "zhiyin-douyin", version: "0.1.0" });
  const url = new URL(base + "/mcp");
  let failure;
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: { headers: auth },
    reconnectionOptions: {
      maxRetries: 0,
      initialReconnectionDelay: 1000,
      maxReconnectionDelay: 1000,
      reconnectionDelayGrowFactor: 1,
    },
    fetch: async (resource, init = {}) => {
      try {
        check(String(resource) === url.href, "unexpected_endpoint", 502);
        const signal = AbortSignal.any([
          AbortSignal.timeout(timeout),
          ...(init.signal ? [init.signal] : []),
        ]);
        const r = await fetch(url, { ...init, redirect: "manual", signal });
        // The optional server event stream may return 405 on stateless servers.
        if (init.method === "GET" && r.status === 405) return r;
        guard(r.status, true);
        if (init.method !== "GET" && r.body) {
          let size = 0;
          const body = r.body.pipeThrough(
            new TransformStream({
              transform(chunk, controller) {
                size += chunk.byteLength;
                check(size <= limit, "response_too_large", 502);
                controller.enqueue(chunk);
              },
            }),
          );
          return new Response(body, { status: r.status, headers: r.headers });
        }
        return r;
      } catch (e) {
        const err = e instanceof Problem ? e : asError("transport_down", 503);
        if (init.method !== "GET") failure = err;
        throw err;
      }
    },
  });
  const close = async () => {
    await client.close().catch(() => {});
  };
  const translate = (e) =>
    failure ??
    (e instanceof Problem
      ? e
      : e?.code === -32001
        ? asError("transport_down", 503)
        : asError("mcp_protocol_error"));
  try {
    await client.connect(transport, { timeout });
    const names = new Set();
    let cursor;
    for (let i = 0; i < 10; i++) {
      const page = await client.listTools(cursor ? { cursor } : {}, {
        timeout,
      });
      for (const t of page.tools) names.add(t.name);
      cursor = page.nextCursor;
      if (!cursor) break;
    }
    for (const name of Object.keys(routes)) {
      if (name === "get_video_detail" && !enrich) continue;
      check(names.has(name), "mcp_unavailable", 502);
    }
    return {
      mode: "mcp",
      close,
      async read(name, args = {}) {
        check(
          Object.hasOwn(routes, name) && names.has(name),
          "unsupported_read",
        );
        try {
          const r = await client.callTool(
            { name, arguments: args },
            undefined,
            { timeout },
          );
          check(
            !r.isError &&
              r.content?.length === 1 &&
              r.content[0].type === "text",
            "mcp_read_failed",
            502,
          );
          return parseWire(r.content[0].text);
        } catch (e) {
          throw translate(e);
        }
      },
    };
  } catch (e) {
    await close();
    throw translate(e);
  }
}

// Restart the whole verified read on fallback. Never combine partial data,
// never route around an auth challenge or an application/rate limit error.
export async function usingReader(config, task) {
  const {
    mode = "auto",
    token,
    port = 18080,
    timeout = 12000,
    enrich = false,
  } = config;
  check(["auto", "mcp", "http"].includes(mode), "invalid_transport");
  check(
    typeof token === "string" && /^[\x21-\x7e]{16,512}$/.test(token),
    "missing_upstream_token",
  );
  const base = "http://127.0.0.1:" + integer(port, 1024, 65535);
  integer(timeout, 100, 60000);
  const headers = {
    authorization: "Bearer " + token,
    "content-type": "application/json",
  };
  if (mode !== "http") {
    let reader;
    try {
      reader = await mcpReader(base, headers, timeout, enrich);
      return await task(reader);
    } catch (e) {
      if (
        mode !== "auto" ||
        !(e instanceof Problem) ||
        !["transport_down", "mcp_unavailable"].includes(e.message)
      )
        throw e;
    } finally {
      if (reader) await reader.close();
    }
  }
  return task(httpReader(base, headers, timeout));
}
