const samples = demoData.messages
  .map((m) => ({ ...m, tags: classify(m.text), videoKey: m.videoId }))
  .sort((a, b) => b.at - a.at);
async function request(path, post) {
  const [route, params] = path.split("?");
  if (route === "status")
    return { keepText: true, demo: true, revision: 1, topics };
  const f = Object.fromEntries(new URLSearchParams(params));
  const items = samples.filter(
    (m) =>
      (!f.topic || m.tags.includes(f.topic)) &&
      (!f.peer || f.peer === m.peer) &&
      (!f.kind || f.kind === m.kind) &&
      (!f.direction || f.direction === m.direction) &&
      (!f.from || m.at >= +f.from) &&
      (!f.q || m.text.toLowerCase().includes(f.q.toLowerCase())),
  );
  if (route === "history")
    return { items: items.slice(+f.offset, +f.offset + +f.limit) };
  if (route === "report") return summarize(items);
  if (route === "match") return match(summarize(items), post.text);
  throw Error("本页只有虚构演示数据");
}
