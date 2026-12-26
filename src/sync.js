import { alias, check, integer, record } from "./validate.js";
import { usingReader } from "./upstream.js";

function uid(v) {
  const id = String(v);
  check(
    (typeof v === "string" || Number.isSafeInteger(v)) &&
      /^[1-9]\d{0,18}$/.test(id) &&
      BigInt(id) <= 9223372036854775807n,
    "invalid_id",
  );
  return id;
}
export function selection(settings) {
  const owner = uid(settings?.owner);
  check(
    Array.isArray(settings.peers) &&
      settings.peers.length > 0 &&
      settings.peers.length <= 100,
    "select_1_to_100_peers",
  );
  const peers = settings.peers.map((p) => ({
    uid: uid(p?.uid),
    peer: alias(p.peer),
  }));
  check(
    !peers.some((p) => p.uid === owner) &&
      ["peer", "uid"].every(
        (k) => new Set(peers.map((p) => p[k])).size === peers.length,
      ),
    "ambiguous_selection",
  );
  return { owner, peers };
}

async function verify(reader, expected) {
  const a = await reader.read("check_login_status");
  check(
    a?.logged_in === true &&
      typeof a.sec_uid === "string" &&
      /^[\w-]{10,256}$/.test(a.sec_uid),
    "not_authenticated",
    401,
  );
  const owner = uid(a.uid);
  check(!expected || owner === expected, "unexpected_account", 409);
  return owner;
}

export async function discover(reader, expected) {
  const owner = await verify(reader, expected);
  const rows = await reader.read("list_conversations", { type: 1 });
  check(Array.isArray(rows), "invalid_conversations", 502);
  const chats = [];
  for (const c of rows) {
    if (c?.conversation_type !== 1 || typeof c.conversation_id !== "string")
      continue;
    const p = /^0:1:([1-9]\d{0,18}):([1-9]\d{0,18})$/.exec(c.conversation_id);
    if (!p || p[1] === p[2] || !(p[1] === owner || p[2] === owner)) continue;
    const other = uid(p[1] === owner ? p[2] : p[1]);
    const name =
      typeof c.name === "string"
        ? c.name.replace(/[\p{Cc}\p{Cf}]/gu, "").slice(0, 48)
        : "";
    chats.push({ uid: other, conversation: c.conversation_id, name });
  }
  check(chats.length, "no_verified_chats", 409);
  return { owner, chats };
}

const title = (c) =>
  [c?.content_title, c?.desc, c?.title]
    .find((v) => typeof v === "string" && v.trim())
    ?.slice(0, 4000) ?? "";
function normalize(row, chat, owner) {
  check(
    row?.conversation_id === chat.conversation && row.conversation_type === 1,
    "wrong_chat",
    409,
  );
  if (![7, 8].includes(row.message_type)) return;
  const sender = uid(row.sender);
  check(sender === chat.uid || sender === owner, "unknown_sender", 409);
  const c = row.content;
  if (!record(c)) return;
  const msg = {
    peer: chat.peer,
    id: uid(row.server_message_id),
    at: row.timestamp_ms,
    direction: sender === owner ? "out" : "in",
  };
  if (row.message_type === 7) {
    if (typeof c.text !== "string" || !c.text.trim()) return;
    return { ...msg, kind: "text", text: c.text.slice(0, 4000) };
  }
  const video = c.itemId ?? c.item_id ?? c.aweme_id;
  if (!video || Number(c.awemeType) === 68) return;
  return { ...msg, kind: "video", videoId: uid(video), text: title(c) };
}

export async function sync(archive, settings, config = {}) {
  const { owner, peers } = selection(settings);
  const pages = integer(config.pages ?? 5, 1, 100);
  const binding = { source: "douyin:" + owner, peers };
  archive.checkSource(binding.source, peers);
  return usingReader(config, async (reader) => {
    const { chats } = await discover(reader, owner);
    // Validate every selection before requesting anyone's history.
    const chosen = peers.map((p) => {
      const list = chats.filter((c) => c.uid === p.uid);
      check(list.length === 1, "missing_or_ambiguous_chat", 409);
      return { ...p, conversation: list[0].conversation };
    });
    const batch = [],
      details = new Map();
    let skipped = 0,
      limited = 0,
      empty = 0;
    for (const chat of chosen) {
      const visited = new Set();
      let cursor = "0";
      for (let i = 0; i < pages; i++) {
        visited.add(cursor);
        const page = await reader.read("get_conversation_history", {
          conversation: chat.conversation,
          cursor: JSON.rawJSON(cursor),
          count: 50,
          unread_only: false,
        });
        check(
          page?.conversation_id === chat.conversation &&
            page.conversation_type === 1,
          "wrong_history",
          409,
        );
        check(
          Array.isArray(page.messages) && page.messages.length <= 50,
          "invalid_history",
          502,
        );
        if (!i && !page.messages.length) empty++;
        for (const row of page.messages) {
          const m = normalize(row, chat, owner);
          if (!m) {
            skipped++;
            continue;
          }
          if (config.enrich && m.kind === "video" && !m.text) {
            if (!details.has(m.videoId) && details.size < 20) {
              const raw = await reader.read("get_video_detail", {
                video: m.videoId,
              });
              const d = raw?.aweme_detail ?? raw;
              if (d?.aweme_id != null)
                check(uid(d.aweme_id) === m.videoId, "wrong_video", 409);
              details.set(m.videoId, title(d));
            }
            m.text = details.get(m.videoId) ?? "";
          }
          check(batch.length < 50000, "batch_limit");
          batch.push(m);
        }
        if (["0", "-1"].includes(String(page.next_cursor))) break;
        cursor = uid(page.next_cursor);
        check(
          !visited.has(cursor) && page.messages.length > 0,
          "stalled_cursor",
          502,
        );
        if (i === pages - 1) limited++;
      }
    }
    await verify(reader, owner);
    return {
      transport: reader.mode,
      empty,
      limited,
      skipped,
      ...archive.ingest(batch, binding),
    };
  });
}
