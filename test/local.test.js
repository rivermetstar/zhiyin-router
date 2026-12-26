import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Archive } from "../src/store.js";
import { api } from "../src/http.js";
import { classify, match } from "../src/topics.js";
import { filters } from "../src/validate.js";
import demo from "../examples/demo.json" with { type: "json" };

test("repeat clip, negation, multiple topics and evidence", () => {
  const a = new Archive();
  const { added } = a.ingest(demo.messages);
  assert.equal(added, 20);
  assert.equal(a.ingest(demo.messages).added, 0);
  const report = a.report();
  const p = report.people.find((x) => x.peer === "小满");
  assert.equal(p.videos, 4);
  assert.equal(p.themes[0].count, 4);
  assert.equal(p.outgoing, 1);
  assert.equal(report.people.length, 4);
  assert.deepEqual(classify("我不喜欢露营"), []);
  assert.deepEqual(classify("https://example.invalid/小狗"), []);
  assert.deepEqual(
    match(report, "小狗第一次去露营").people.map((x) => x.peer),
    ["阿澈", "小满"],
  );
  assert.deepEqual(match(report, "这个真不错").people, []);
  assert.equal(a.report({ direction: "out" }).people[0].themes.length, 0);
  assert.equal(a.erase("小满").removed, 7);
  assert.equal(a.report().people.length, 3);
  a.close();
});

test("no plaintext by default, survives restart, prevents source mixing", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "zhiyin-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "db.sqlite");
  let a = new Archive(file);
  a.ingest(demo.messages);
  a.close();
  const buf = readFileSync(file);
  assert(!buf.includes(Buffer.from(demo.messages[0].text)));
  a = new Archive(file);
  assert.equal(a.ingest(demo.messages).duplicates, 20);
  assert.equal(a.changes(0).length, 1);
  assert.throws(
    () => a.ingest(demo.messages, { source: "douyin:1000" }),
    /different_archive_source/,
  );
  assert.throws(() => a.query({ q: "小狗" }), /text_search_disabled/);
  a.close();
});
test("failed import is atomic, filters validate", () => {
  const a = new Archive(":memory:", { keepText: true });
  assert.throws(
    () => a.ingest([demo.messages[0], { ...demo.messages[1], at: 1234 }]),
    /expected_unix_ms/,
  );
  assert.equal(a.report().messages, 0);
  a.ingest(demo.messages);
  assert.equal(a.query({ q: "小狗" }).length, 3);
  const first = demo.messages[0].at;
  assert.equal(a.query({ from: first, to: first + 86400000 }).length, 1);
  assert.equal(
    a.query({ kind: "video", topic: "萌宠", direction: "in" }).length,
    5,
  );
  for (const q of [
    "foo=a",
    "peer=a&peer=a",
    "limit=-2",
    "offset=x",
    "kind=foo",
    "from=3&to=2",
  ]) {
    assert.throws(() => filters(new URLSearchParams(q), true));
  }
  a.close();
});

async function local(t, allowImport = false) {
  const db = new Archive();
  const token = "z".repeat(40);
  const server = api(db, { token, allowImport });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    server.closeAllConnections();
    db.close();
  });
  const base = "http://127.0.0.1:" + server.address().port;
  const get = (p, extra = {}) =>
    fetch(base + p, {
      headers: { authorization: "Bearer " + token, ...extra },
    });
  const post = (p, obj) =>
    fetch(base + p, {
      method: "POST",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      body: JSON.stringify(obj),
    });
  return { base, get, post, db };
}
test("API requires local origin and token; import is opt-in", async (t) => {
  const { base, get, post, db } = await local(t);
  db.ingest(demo.messages);
  assert.equal((await fetch(base + "/v1/status")).status, 401);
  assert.equal(
    (await get("/v1/history", { origin: "https://other.invalid" })).status,
    403,
  );
  assert.equal((await post("/v1/import", demo)).status, 403);
  assert.equal((await get("/v1/history?limit=300")).status, 400);
  assert.equal((await get("/v1/history?q=test")).status, 403);
  assert.equal((await get("/v1/send")).status, 404);
  assert.equal(
    (await get("/v1/report?kind=video").then((x) => x.json())).messages,
    16,
  );
  const items = (await get("/v1/history?limit=2").then((x) => x.json())).items;
  assert.equal(items.length, 2);
  assert.equal(items[0].text, null);
  assert(!("videoKey" in items[0]));
  assert.equal(
    (await post("/v1/match", { text: "去露营吧" }).then((x) => x.json())).people
      .length,
    1,
  );
});
test(
  "SSE replays from Last-Event-ID and emits live, no message or person data",
  { timeout: 6000 },
  async (t) => {
    const { get, post } = await local(t, true);
    const insert = async (rows) =>
      post("/v1/import", { messages: rows }).then((r) => r.json());
    assert.equal((await insert(demo.messages.slice(0, 2))).added, 2);
    const stream = await get("/v1/events", { "last-event-id": "0" });
    const reader = stream.body.getReader();
    let s = "";
    async function until(part) {
      while (!s.includes(part)) {
        const { value, done } = await reader.read();
        assert(!done);
        s += new TextDecoder().decode(value);
      }
    }
    await until("id: 1");
    await insert(demo.messages);
    await until("id: 2");
    assert.match(s, /"added":18/);
    assert(!s.includes("小满"));
    assert(!s.includes("视频"));
    await reader.cancel();
  },
);
