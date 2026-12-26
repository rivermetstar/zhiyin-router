import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { Archive } from "../src/store.js";
import { sync, selection } from "../src/sync.js";
import { usingReader, parseWire } from "../src/upstream.js";

const owner = "8100000000000000111",
  UID = "8100000000000000222";
const cursor = "8200000000000000333";
const token = "fictional-local-token";
const settings = { owner, peers: [{ uid: UID, peer: "样本甲" }] };
const chat = {
  conversation_id: "0:1:" + UID + ":" + owner,
  conversation_type: 1,
};
const methods = [
  "check_login_status",
  "list_conversations",
  "get_conversation_history",
  "get_video_detail",
];
const paths = [
  "/login/status",
  "/im/conversations",
  "/im/conversation/history",
  "/video/detail",
];
const raw = (n) => JSON.rawJSON(n);
const tools = methods.map((name) => ({
  name,
  inputSchema: { type: "object" },
}));
// Wire mock: exercise real Streamable HTTP initialization, POSTs and tool calls
// without running any upstream binary, accessing a browser or contacting Douyin.
async function fixture(t, options = {}) {
  let checks = 0,
    tries = 0;
  const calls = [];
  const server = createServer(async (req, res) => {
    const send = (obj, status = 200) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(obj));
    };
    if (req.headers.authorization !== "Bearer " + token) return send({}, 401);
    const isMcp = req.url === "/mcp";
    if (isMcp && req.method === "GET") return send({}, 405);
    let txt = "";
    for await (const c of req) txt += c;
    const b = txt ? parseWire(txt) : {};
    if (isMcp && options.mcpStatus) {
      calls.push("mcp:" + options.mcpStatus);
      return send({}, options.mcpStatus);
    }
    const rpc = (result) => send({ jsonrpc: "2.0", id: b.id, result });
    if (isMcp) {
      if (b.method === "initialize")
        return rpc({
          protocolVersion: b.params.protocolVersion,
          capabilities: { tools: {} },
          serverInfo: { name: "local-test", version: "1" },
        });
      if (b.method === "notifications/initialized") {
        res.writeHead(202);
        return res.end();
      }
      if (b.method === "tools/list") return rpc({ tools });
      if (b.method !== "tools/call") return send({}, 400);
    }
    const method = isMcp
      ? b.params.name
      : methods[paths.findIndex((p) => req.url === "/api/v1" + p)];
    calls.push(method);
    const args = isMcp ? b.params.arguments : b;
    const result = (v) =>
      isMcp
        ? rpc({ content: [{ type: "text", text: JSON.stringify(v) }] })
        : send({ success: true, data: v });
    if (options.transient && !tries++) return send({}, 503);
    if (method === methods[0]) {
      checks++;
      return result({
        logged_in: !options.visitor,
        sec_uid: "mock_account_000",
        uid: options.switch && checks > 1 ? raw(UID) : raw(owner),
      });
    }
    if (method === methods[1])
      return result(
        options.none
          ? []
          : [
              { conversation_type: 2, conversation_id: "9" },
              { ...chat, conversation_id: "0:1:999:888" },
              { ...chat, conversation_id: "0:1:" + owner + ":5" },
              { ...chat, name: "样本昵称", ticket: "not-a-message" },
              ...(options.duplicate ? [chat] : []),
            ],
      );
    if (method === methods[2]) {
      if (
        args.conversation !== chat.conversation_id ||
        args.count !== 50 ||
        !txt.includes('"cursor":' + args.cursor)
      )
        return send({}, 400);
      if (![0, cursor].includes(args.cursor)) return send({}, 400);
      if (options.mcpDownOnRead && isMcp) return send({}, 503);
      const first = {
        ...chat,
        message_type: 8,
        sender: raw(UID),
        server_message_id: raw("8400000000000000444"),
        timestamp_ms: 1750000001000,
        content: {
          itemId: raw("8400000000000000555"),
          content_title: options.blank ? "" : "在家做手冲咖啡",
        },
      };
      const second = {
        ...first,
        sender: raw(owner),
        server_message_id: raw("8400000000000000445"),
        message_type: 7,
        content: { text: "去露营吧" },
      };
      return result({
        ...chat,
        messages: options.empty
          ? []
          : args.cursor === 0
            ? [first, { ...first, message_type: 77 }]
            : [second, first],
        ...(options.wrong ? { conversation_id: "0:1:77:99" } : {}),
        next_cursor: options.empty
          ? 0
          : args.cursor === 0 || options.stall
            ? raw(cursor)
            : 0,
      });
    }
    if (method === methods[3])
      return result({ aweme_id: "8400000000000000555", desc: "夜跑与摄影" });
    send({}, 403);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const db = new Archive();
  t.after(() => {
    server.close();
    server.closeAllConnections();
    db.close();
  });
  return { db, calls, config: { token, port: server.address().port } };
}

for (const mode of ["mcp", "http"])
  test(
    mode + " keeps Go int64, selected peer, page overlap and direction",
    async (t) => {
      const { config, db, calls } = await fixture(t);
      const r = await sync(db, settings, { ...config, mode });
      assert.deepEqual(r, {
        transport: mode,
        empty: 0,
        limited: 0,
        skipped: 1,
        added: 2,
        duplicates: 1,
        revision: 1,
      });
      assert.deepEqual(calls, [
        methods[0],
        methods[1],
        methods[2],
        methods[2],
        methods[0],
      ]);
      assert.deepEqual(
        db.report().people[0].themes.map((x) => x.topic),
        ["咖啡"],
      );
      assert.equal(db.query()[0].text, null);
      assert.equal((await sync(db, settings, { ...config, mode })).added, 0);
      const alt = structuredClone(settings);
      alt.peers[0].peer = "改名";
      await assert.rejects(sync(db, alt, config), /alias_mismatch/);
    },
  );
for (const [options, reason] of [
  [{ mcpStatus: 401 }, "upstream_denied"],
  [{ mcpStatus: 429 }, "rate_limited"],
  [{ visitor: true }, "not_authenticated"],
  [{ switch: true }, "unexpected_account"],
  [{ none: true }, "no_verified_chats"],
  [{ duplicate: true }, "ambiguous_chat"],
  [{ stall: true }, "stalled_cursor"],
  [{ wrong: true }, "wrong_history"],
]) {
  test("stop before commit on " + reason, async (t) => {
    const { db, calls, config } = await fixture(t, options);
    await assert.rejects(sync(db, settings, config), new RegExp(reason));
    assert.equal(db.revision(), 0);
    if (options.mcpStatus) assert.equal(calls.length, 1);
    if (options.duplicate || options.none) assert(!calls.includes(methods[2]));
  });
}
test("restart on HTTP if MCP unavailable mid-read", async (t) => {
  const { db, config, calls } = await fixture(t, { mcpDownOnRead: true });
  const r = await sync(db, settings, config);
  assert.equal(r.transport, "http");
  assert.equal(calls.filter((m) => m === methods[0]).length, 3);
});
test("MCP missing, HTTP retries and capped paging is disclosed", async (t) => {
  const { db, config } = await fixture(t, { mcpStatus: 404, transient: true });
  const r = await sync(db, settings, { ...config, pages: 1 });
  assert.equal(r.transport, "http");
  assert.equal(r.limited, 1);
});
test("optional metadata uses only numeric video id, once per batch", async (t) => {
  const { db, config, calls } = await fixture(t, { blank: true });
  await sync(db, settings, { ...config, enrich: true });
  assert.equal(calls.filter((m) => m === methods[3]).length, 1);
  assert.equal(db.report().people[0].themes[0].topic, "摄影");
});
test("empty history stays visible in the result", async (t) => {
  const { db, config } = await fixture(t, { empty: true });
  const r = await sync(db, settings, config);
  assert.equal(r.empty, 1);
  assert.equal(db.revision(), 0);
});
test("invalid config, unsafe account number and unsupported tools", async (t) => {
  assert.throws(() => selection({ ...settings, peers: [] }));
  assert.throws(() => selection({ ...settings, owner: Number(owner) }));
  const { config } = await fixture(t);
  await assert.rejects(
    usingReader(config, (r) => r.read("write_anything")),
    /unsupported_read/,
  );
  await assert.rejects(
    usingReader({ ...config, token: "" }, (r) => r.read(methods[0])),
    /missing_upstream_token/,
  );
});
