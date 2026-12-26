import { DatabaseSync } from "node:sqlite";
import { randomBytes, createHmac } from "node:crypto";
import { classify, summarize } from "./topics.js";
import { check, message } from "./validate.js";

export class Archive {
  constructor(file = ":memory:", { keepText = false } = {}) {
    this.db = new DatabaseSync(file);
    this.keepText = keepText;
    this.db.exec(`
      PRAGMA busy_timeout=4000;
      PRAGMA journal_mode=WAL;
      PRAGMA secure_delete=ON;
      CREATE TABLE IF NOT EXISTS config(k TEXT PRIMARY KEY,v TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS peer_map(alias TEXT PRIMARY KEY,uid_key TEXT UNIQUE NOT NULL);
      CREATE TABLE IF NOT EXISTS messages(
        key TEXT PRIMARY KEY, peer TEXT NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL,
        direction TEXT NOT NULL, videoKey TEXT, tags TEXT NOT NULL, body TEXT
      );
      CREATE INDEX IF NOT EXISTS by_time ON messages(at DESC);
      CREATE INDEX IF NOT EXISTS by_person ON messages(peer,at DESC);
      CREATE TABLE IF NOT EXISTS changes(seq INTEGER PRIMARY KEY AUTOINCREMENT, added INTEGER, ts INTEGER);
    `);
    this.db
      .prepare("INSERT OR IGNORE INTO config VALUES ('salt',?)")
      .run(randomBytes(32).toString("hex"));
    const salt = this.db.prepare("SELECT v FROM config WHERE k='salt'").get().v;
    this.key = (...data) =>
      createHmac("sha256", salt).update(JSON.stringify(data)).digest("hex");
  }
  close() {
    this.db.close();
  }
  revision() {
    return this.db
      .prepare("SELECT coalesce(max(seq),0) AS n FROM changes")
      .get().n;
  }
  changes(after) {
    return this.db
      .prepare(
        "SELECT seq,added,ts FROM changes WHERE seq>? ORDER BY seq LIMIT 100",
      )
      .all(after);
  }
  // One local archive belongs to one source/account. Alias changes must be explicit
  // in a new archive, never silently merging histories of two different people.
  checkSource(source, peers = []) {
    const existing = this.db
      .prepare("SELECT v FROM config WHERE k='source'")
      .get();
    check(
      !existing || existing.v === this.key("source", source),
      "different_archive_source",
      409,
    );
    const same = this.db.prepare(
      "SELECT alias,uid_key FROM peer_map WHERE alias=? OR uid_key=?",
    );
    for (const { peer, uid } of peers) {
      const k = this.key("peer", uid);
      check(
        same.all(peer, k).every((r) => r.alias === peer && r.uid_key === k),
        "alias_mismatch",
        409,
      );
    }
  }
  ingest(rows, { source = "file", peers = [] } = {}) {
    check(Array.isArray(rows) && rows.length <= 50000, "invalid_batch");
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.checkSource(source, peers);
      if (rows.length) {
        this.db
          .prepare("INSERT OR IGNORE INTO config VALUES ('source',?)")
          .run(this.key("source", source));
        const addPeer = this.db.prepare(
          "INSERT OR IGNORE INTO peer_map VALUES (?,?)",
        );
        for (const { peer, uid } of peers)
          addPeer.run(peer, this.key("peer", uid));
      }
      const append = this.db
        .prepare(`INSERT INTO messages(key,peer,at,kind,direction,videoKey,tags,body)
        VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(key) DO NOTHING`);
      let added = 0;
      for (const row of rows) {
        const m = message(row);
        const key = this.key("message", m.peer, m.id);
        const video =
          m.kind === "video" ? this.key("clip", m.peer, m.videoId) : null;
        added += append.run(
          key,
          m.peer,
          m.at,
          m.kind,
          m.direction,
          video,
          JSON.stringify(
            classify(m.transcript ? m.text + " " + m.transcript : m.text),
          ),
          this.keepText ? m.text : null,
        ).changes;
      }
      if (added)
        this.db
          .prepare("INSERT INTO changes(added,ts) VALUES (?,?)")
          .run(added, Date.now());
      const revision = this.revision();
      this.db.exec("COMMIT");
      return { added, duplicates: rows.length - added, revision };
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  query(f = {}, summary = false, showText = this.keepText) {
    const clauses = [],
      params = [];
    function where(expr, val) {
      clauses.push(expr);
      params.push(val);
    }
    if (f.peer) where("peer=?", f.peer);
    if (f.kind) where("kind=?", f.kind);
    if (f.direction) where("direction=?", f.direction);
    if (f.from !== undefined) where("at>=?", f.from);
    if (f.to !== undefined) where("at<?", f.to);
    if (f.topic)
      where("EXISTS (SELECT 1 FROM json_each(tags) WHERE value=?)", f.topic);
    if (f.q) {
      check(this.keepText, "text_search_disabled", 403);
      where("instr(lower(body),lower(?))>0", f.q);
    }
    const fields = summary
      ? "videoKey"
      : this.keepText && showText
        ? "body as text"
        : "NULL as text";
    const sql =
      "SELECT peer,at,kind,direction,tags," +
      fields +
      " FROM messages " +
      (clauses.length ? "WHERE " + clauses.join(" AND ") : "") +
      " ORDER BY at DESC,key";
    const rows = summary
      ? this.db.prepare(sql).all(...params)
      : this.db
          .prepare(sql + " LIMIT ? OFFSET ?")
          .all(...params, f.limit ?? 50, f.offset ?? 0);
    return rows.map((r) => ({ ...r, tags: JSON.parse(r.tags) }));
  }
  report(f = {}) {
    return summarize(this.query(f, true));
  }
  erase(peer) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const { changes: removed } = this.db
        .prepare("DELETE FROM messages WHERE peer=?")
        .run(peer);
      this.db.prepare("DELETE FROM peer_map WHERE alias=?").run(peer);
      if (removed)
        this.db
          .prepare("INSERT INTO changes(added,ts) VALUES(0,?)")
          .run(Date.now());
      this.db.exec("COMMIT");
      return { removed };
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
}
