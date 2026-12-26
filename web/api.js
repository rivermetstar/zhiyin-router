let token = location.hash.slice(1);
history.replaceState(null, "", "/");
async function request(path, post) {
  const res = await fetch("/v1/" + path, {
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    ...(post ? { method: "POST", body: JSON.stringify(post) } : {}),
  });
  if (res.status === 401) {
    show($("unlock"), true);
    show($("app"), false);
    throw Error("请输入正确的本机访问密钥。");
  }
  if (!res.ok) throw Error("请求失败，请检查筛选条件和本机服务。");
  return res.json();
}
