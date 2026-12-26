import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Archive } from "../src/store.js";
import { api } from "../src/http.js";
import { brief } from "../src/share.js";
import demo from "../examples/demo.json" with { type: "json" };

for (const kind of ["stdio", "Streamable HTTP"])
  test("MCP client end-to-end, " + kind, { timeout: 20000 }, async (t) => {
    const c = new Client({ name: "smoke-test", version: "1" });
    let transport;
    if (kind === "stdio") {
      transport = new StdioClientTransport({
        command: process.execPath,
        args: [fileURLToPath(new URL("../src/cli.js", import.meta.url)), "mcp"],
      });
    } else {
      const db = new Archive(":memory:", { keepText: true });
      db.ingest(demo.messages);
      const token = "t".repeat(36);
      const server = api(db, { demo: true, token, mcp: true });
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      t.after(() => {
        server.close();
        server.closeAllConnections();
        db.close();
      });
      const url = new URL("http://127.0.0.1:" + server.address().port + "/mcp");
      assert.equal((await fetch(url, { method: "POST" })).status, 401);
      transport = new StreamableHTTPClientTransport(url, {
        requestInit: { headers: { Authorization: "Bearer " + token } },
      });
    }
    t.after(() => c.close());
    await c.connect(transport);
    const list = (await c.listTools()).tools;
    assert.equal(list.length, 6);
    assert(
      list.every(
        (tool) =>
          tool.annotations.readOnlyHint &&
          tool.annotations.openWorldHint === false,
      ),
    );
    const call = async (name, args = {}) => {
      const r = await c.callTool({ name: "douyin_" + name, arguments: args });
      assert(!r.isError);
      assert.deepEqual(r.structuredContent, JSON.parse(r.content[0].text));
      return r.structuredContent;
    };
    assert.equal((await call("status")).messages, 20);
    assert.equal((await call("people", { limit: 2 })).nextOffset, 2);
    assert.equal(
      (await call("people", { topic: "摄影" })).items[0].peer,
      "南星",
    );
    const items = await call("history", { peer: "小满", limit: 3 });
    assert.equal(items.nextOffset, 3);
    assert(items.items.every((i) => !("text" in i) && !("videoId" in i)));
    assert.equal(
      (await call("common", { first: "南星", second: "阿澈" })).items[0].topic,
      "生活",
    );
    assert.deepEqual(
      (await call("match", { text: "小狗第一次去露营" })).items.map(
        (p) => p.peer,
      ),
      ["阿澈", "小满"],
    );
    assert.deepEqual(
      (
        await call("brief", {
          text: "小狗",
          transcript: "湖边露营。湖边露营。",
        })
      ).topics,
      ["萌宠", "户外"],
    );
    const denied = await c.callTool({
      name: "douyin_history",
      arguments: { peer: "A", includeText: true },
    });
    assert(denied.isError);
  });
test("pasted work URLs are recognized offline, no redirects or arbitrary hosts", () => {
  const result = brief({
    text: "https://www.douyin.com/video/1234567890123456789?foo=1 https://v.douyin.com/xx/ https://www.douyin.com.example/video/99999 https://www.douyin.com@evil.invalid/video/88888",
  });
  assert.equal(result.hasShortLink, true);
  assert.deepEqual(result.videoIds, ["1234567890123456789"]);
  assert.equal(result.source, "link_only");
  assert.deepEqual(
    brief({ text: "https://www.douyin.com/?modal_id=999998765432123456" })
      .videoIds,
    ["999998765432123456"],
  );
});
test("supplied captions add tags but are not returned with text", () => {
  const db = new Archive(":memory:", { keepText: true });
  db.ingest([
    { ...demo.messages[0], text: "真的很美", transcript: "山顶的晚霞" },
  ]);
  assert.deepEqual(db.query()[0].tags, ["户外", "生活"]);
  assert(!JSON.stringify(db.query()).includes("晚霞"));
  db.close();
});
