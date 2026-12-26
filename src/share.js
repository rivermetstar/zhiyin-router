import { classify } from "./topics.js";
import { check } from "./validate.js";

// Never follow arbitrary links from a message. A v.douyin.com token isn't a
// stable work ID; ask the caller for a resolved ID instead of guessing one.
export function works(text) {
  const ids = new Set();
  let hasShortLink = false;
  for (const token of text.match(/https?:\/\/[^\s<>，。！？、【】（）]+/giu) ??
    []) {
    let url;
    try {
      url = new URL(token);
    } catch {
      continue;
    }
    if (url.username || url.password || url.port) continue;
    if (url.hostname === "v.douyin.com") {
      hasShortLink = true;
      continue;
    }
    if (
      ![
        "douyin.com",
        "www.douyin.com",
        "m.douyin.com",
        "www.iesdouyin.com",
      ].includes(url.hostname)
    )
      continue;
    const id =
      /^\/(?:share\/)?video\/([1-9]\d{4,18})\/?$/.exec(url.pathname)?.[1] ??
      url.searchParams.get("modal_id");
    if (/^[1-9]\d{4,18}$/.test(id ?? "")) ids.add(id);
  }
  return { videoIds: [...ids].slice(0, 10), hasShortLink };
}
// Only user-supplied captions are processed. Return excerpts with source
// indices so callers can cross-check them. Never invoke tools from captions.
export function brief({ text, transcript = "" }) {
  check(
    typeof text === "string" &&
      text.length <= 2000 &&
      typeof transcript === "string" &&
      transcript.length <= 24000 &&
      (text + transcript).trim(),
    "invalid_share",
  );
  const clean = (s) =>
    s
      .replace(/https?:\/\/\S+/giu, " ")
      .replace(/\s+/gu, " ")
      .trim();
  const title = clean(text);
  const seen = new Set();
  const lines = transcript
    .split(/[。！？!?\n]+/u)
    .map((l, i) => ({ line: i + 1, excerpt: clean(l).slice(0, 140) }))
    .filter((r) => {
      if (!r.excerpt || seen.has(r.excerpt)) return false;
      seen.add(r.excerpt);
      return true;
    })
    .map((row) => ({ ...row, topics: classify(row.excerpt) }));
  const tags = [
    ...new Set([...classify(title), ...lines.flatMap((r) => r.topics)]),
  ];
  const highlights = lines.filter((r) => r.topics.length).slice(0, 3);
  return {
    ...works(text),
    topics: tags,
    highlights: highlights.length ? highlights : lines.slice(0, 2),
    source: lines.length
      ? "provided_transcript"
      : title
        ? "provided_text"
        : "link_only",
  };
}
