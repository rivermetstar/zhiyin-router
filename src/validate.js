import { topics } from "./topics.js";
export class Problem extends Error {
  constructor(code, status = 400) {
    super(code);
    this.status = status;
  }
}
export function check(ok, code = "invalid_input", status = 400) {
  if (!ok) throw new Problem(code, status);
}
export const record = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
export const identifier = (s) =>
  typeof s === "string" && /^[A-Za-z0-9._-]{1,100}$/.test(s);
export function alias(s) {
  check(
    typeof s === "string" &&
      s.length >= 1 &&
      s.length <= 48 &&
      s === s.trim() &&
      !/[\p{Cc}\p{Cf}<>]/u.test(s),
    "invalid_alias",
  );
  return s;
}
export function integer(x, min, max) {
  check(
    /^(0|[1-9]\d*)$/.test(String(x)) &&
      Number.isSafeInteger(Number(x)) &&
      x >= min &&
      x <= max,
    "invalid_number",
  );
  return Number(x);
}
export function message(m) {
  check(
    record(m) &&
      identifier(m.id) &&
      ["in", "out"].includes(m.direction) &&
      ["text", "video"].includes(m.kind),
    "invalid_message",
  );
  alias(m.peer);
  check(
    Number.isSafeInteger(m.at) && m.at >= 1e12 && m.at <= Date.now() + 86400000,
    "expected_unix_ms",
  );
  check(typeof m.text === "string" && m.text.length <= 4000, "invalid_text");
  if (m.kind === "video") {
    check(identifier(m.videoId), "missing_video_id");
    if (m.transcript !== undefined)
      check(
        typeof m.transcript === "string" && m.transcript.length <= 24000,
        "invalid_transcript",
      );
  } else
    check(
      m.text.trim() && m.videoId === undefined && m.transcript === undefined,
      "invalid_text_message",
    );
  return m;
}
export function filters(query, history = false) {
  const f = {};
  const keys = ["peer", "kind", "direction", "topic", "from", "to", "q"];
  if (history) keys.push("limit", "offset");
  for (const [key, v] of query) {
    check(
      keys.includes(key) && !Object.hasOwn(f, key) && v.length > 0,
      "invalid_filter",
    );
    f[key] = v;
  }
  if (f.peer) alias(f.peer);
  if (f.kind) check(["video", "text"].includes(f.kind), "invalid_kind");
  if (f.topic) check(topics.includes(f.topic), "invalid_topic");
  if (f.direction)
    check(["in", "out"].includes(f.direction), "invalid_direction");
  if (f.q) check(f.q.trim() && f.q.length <= 128, "invalid_query");
  for (const key of ["from", "to"])
    if (f[key]) f[key] = integer(f[key], 0, 8640000000000000);
  check(
    f.from === undefined || f.to === undefined || f.from < f.to,
    "invalid_range",
  );
  if (history) {
    f.limit = integer(f.limit ?? 50, 1, 200);
    f.offset = integer(f.offset ?? 0, 0, 10000000);
  }
  return f;
}
