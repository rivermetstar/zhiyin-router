const $ = (id) => document.getElementById(id);
const show = (node, visible) => (node.hidden = !visible);
const el = (tag, text, css = "") => {
  const item = document.createElement(tag);
  item.className = css;
  item.textContent = text;
  return item;
};
let statusInfo,
  people = [],
  chosen,
  offset,
  params,
  matchText = "",
  version = 0,
  revision,
  baseTime;

const date = new Intl.DateTimeFormat("zh-CN", {
  month: "2-digit",
  day: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Shanghai",
  hour12: false,
});
function fail(e) {
  $("error").textContent = e.message || "暂时无法读取，请稍后再试。";
  show($("error"), true);
}
function personList() {
  $("total").textContent = people.length;
  $("list").replaceChildren();
  if (!people.length)
    $("list").append(el("p", "没有匹配的记录。试试重置筛选。"));
  for (const person of people) {
    const btn = el("button", "", "person");
    btn.setAttribute("aria-pressed", String(person.peer === chosen));
    const desc = el("div", "");
    desc.append(
      el("b", person.peer),
      el(
        "small",
        (person.reasons ?? person.themes)
          .slice(0, 2)
          .map((h) => h.topic + " " + h.count + " 次")
          .join(" · ") || "暂无话题",
      ),
    );
    btn.append(el("span", [...person.peer][0], "avatar"), desc);
    btn.onclick = () => {
      chosen = person.peer;
      personList();
      records(false, ++version).catch(fail);
    };
    $("list").append(btn);
  }
}
async function records(more, id) {
  if (!more) {
    offset = 0;
    $("records").replaceChildren();
    $("heading").textContent = chosen ? chosen + " 的记录" : "分享记录";
    $("summary").textContent =
      people.find((p) => p.peer === chosen)?.summary ?? "没有可显示的记录。";
  }
  show($("more"), false);
  if (!chosen) return;
  const u = new URLSearchParams(params);
  u.set("peer", chosen);
  u.set("offset", offset);
  u.set("limit", 11);
  const { items } = await request("history?" + u);
  if (id !== version) return;
  for (const r of items.slice(0, 10)) {
    const video = r.kind === "video";
    const row = el("div", "", "row"),
      detail = el("div", "");
    const info = [
      date.format(r.at),
      r.direction === "in" ? "收到" : "发出",
      video ? "视频" : "文字",
      ...r.tags,
    ];
    detail.append(
      el("p", r.text ?? "正文未保存"),
      el("small", info.join(" · ")),
    );
    row.append(el("span", video ? "▶" : "文", "symbol"), detail);
    $("records").append(row);
  }
  offset += 10;
  show($("more"), items.length > 10);
}
async function refresh() {
  const id = ++version;
  show($("error"), false);
  const q = new URLSearchParams();
  for (const field of ["topic", "kind", "direction", "q"])
    if ($(field).value.trim()) q.set(field, $(field).value.trim());
  if ($("period").value)
    q.set(
      "from",
      Math.max(
        0,
        (statusInfo.demo ? baseTime : Date.now()) -
          86400000 * Number($("period").value),
      ),
    );
  const r = await request("report?" + q);
  const matches = matchText
    ? await request("match?" + q, { text: matchText })
    : null;
  if (id !== version) return;
  params = q;
  show($("result"), !!matches);
  $("counts").textContent =
    r.people.length + " 位联系人 · " + r.messages + " 条记录 · 北京时间";
  people = r.people;
  if (matches) {
    people = matches.people.map((m) => ({
      ...r.people.find((p) => p.peer === m.peer),
      ...m,
    }));
    $("result").textContent = people.length
      ? "找到 " +
        people.length +
        " 位同好　" +
        people
          .map((p) => p.peer + " · " + p.reasons.map((h) => h.topic).join("、"))
          .join("　")
      : "暂时找不到对应的话题，试试换个说法。";
  }
  if (!people.some((p) => p.peer === chosen)) chosen = people[0]?.peer;
  personList();
  await records(false, id);
}
async function start() {
  statusInfo = await request("status");
  revision = statusInfo.revision;
  const r = await request("report");
  baseTime = r.asOf;
  $("mode").textContent = statusInfo.demo ? "虚构数据 · 本机演示" : "本机归档";
  show($("q"), statusInfo.keepText);
  if (statusInfo.demo) $("prompt").value = "小狗第一次去露营";
  $("topic").length = 1;
  for (const t of statusInfo.topics) $("topic").add(new Option(t, t));
  show($("unlock"), false);
  show($("app"), true);
  await refresh();
}
$("unlock").onsubmit = (e) => {
  e.preventDefault();
  token = $("secret").value;
  $("secret").value = "";
  start().catch(fail);
};
$("match").onsubmit = (e) => {
  e.preventDefault();
  matchText = $("prompt").value.trim();
  chosen = undefined;
  refresh().catch(fail);
};
$("filters").onsubmit = (e) => {
  e.preventDefault();
  refresh().catch(fail);
};
$("filters").onchange = (e) => {
  if (e.target.tagName === "SELECT") refresh().catch(fail);
};
$("filters").onreset = () => {
  matchText = "";
  chosen = undefined;
  setTimeout(() => refresh().catch(fail), 0);
};
$("more").onclick = () => records(true, version).catch(fail);
if (token) start().catch(fail);
else show($("unlock"), true);
setInterval(async () => {
  if (!statusInfo || statusInfo.demo || document.hidden || $("app").hidden)
    return;
  try {
    const s = await request("status");
    if (s.revision !== revision) {
      await refresh();
      revision = s.revision;
    }
  } catch (e) {
    fail(e);
  }
}, 10000);
