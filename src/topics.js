// Based on the everyday topics from Zhiyin Router (MIT). Kept deliberately small:
// the result describes a set of shares, never the identity of a person.
const groups = {
  萌宠: /小狗|小猫|猫咪|猫猫|猫爪|狗子|狗狗|奶狗|修勾|宠物|遛狗|萨摩耶|柯基|柴犬|金毛|边牧|布偶猫|橘猫|哈士奇|汪星人|🐶|🐱/u,
  户外: /户外|夜爬|徒步|登山|露营|帐篷|溯溪|骑行|爬山|山顶|山野|野餐|步道|越野跑/,
  旅行: /旅行|旅游|自由行|风景|自驾|游记|民宿|度假|机票|景点|城市漫步/,
  美食: /菜谱|好吃|餐厅|烘焙|美食|甜品|拉面|早餐|吃饭|做饭|探店|火锅|甜点|蛋糕|烧烤|面包|晚餐|牛肉面|小吃|下厨/,
  咖啡: /咖啡|手冲|拿铁|意式浓缩|冷萃|coffee|espresso|latte/i,
  摄影: /摄影|拍照|相机|构图|胶片|街拍|调色|快门|扫街|长焦|人像|运镜/,
  运动: /跑步|晨跑|跑鞋|马拉松|健身|球赛|羽毛球|足球|网球|游泳|篮球|帕梅拉|跳绳|瑜伽/,
  游戏: /打游戏|电竞|游戏|上分|通关|开黑|王者荣耀|原神|英雄联盟|主机游戏|steam/i,
  影视: /电影|剧评|影评|追剧|电视剧|纪录片|动漫|动画片|番剧|电影院|导演/,
  音乐: /音乐|现场演出|现场版|演唱会|吉他|歌单|翻唱|乐队|摇滚|新歌|这首歌|爵士|钢琴|单曲/,
  生活: /晴天|夕阳|晚霞|天气.{0,5}好|阳光|落日|日出|日落|遛弯|下雪|花开|放晴|蓝天|出太阳|好天气/,
  科技: /大模型|数码|开源|编程|程序员|显卡|机器人|智能体|人工智能|芯片|电脑|手机评测|\bai\b/i,
  阅读: /小说|书单|书评|散文|文学|读书|阅读|诗集|这本书/,
  搞笑: /段子|搞笑|笑死|笑晕|整活|喜剧|脱口秀|爆笑|哈哈哈/,
};
export const topics = Object.keys(groups);
export function classify(text) {
  const clean = text.normalize("NFKC").replace(/https?:\/\/\S+/gi, " ");
  if (
    /别再发|别发给我|不爱看|不喜欢|看腻了|没兴趣|讨厌|不感兴趣|验证码|身份证|银行卡|收款码|转账/.test(
      clean,
    )
  )
    return [];
  return topics.filter((t) => groups[t].test(clean));
}

const day = 86_400_000;
export function summarize(rows) {
  const buckets = new Map();
  for (const r of rows) {
    if (!buckets.has(r.peer)) buckets.set(r.peer, []);
    buckets.get(r.peer).push(r);
  }
  const asOf = rows.reduce((t, r) => Math.max(t, r.at), 0);
  const people = [];
  for (const [peer, events] of buckets) {
    const incoming = events.filter((e) => e.direction === "in");
    const seen = new Set(),
      hits = new Map();
    let videos = 0,
      untagged = 0;
    // Newest first. Repeated shares of one work by one peer cast a single vote.
    for (const row of incoming) {
      if (row.videoKey) {
        if (seen.has(row.videoKey)) continue;
        seen.add(row.videoKey);
      }
      const video = row.kind === "video";
      if (video) videos++;
      if (!row.tags.length) untagged++;
      for (const t of row.tags) {
        const h = hits.get(t) ?? {
          topic: t,
          count: 0,
          videos: 0,
          texts: 0,
          score: 0,
          last: row.at,
        };
        h.count++;
        if (video) h.videos++;
        else h.texts++;
        h.score +=
          (video ? 2 : 1) * Math.pow(0.5, (asOf - row.at) / (45 * day));
        hits.set(t, h);
      }
    }
    const themes = [...hits.values()].sort(
      (a, b) => b.score - a.score || b.last - a.last || b.count - a.count,
    );
    for (const h of themes) h.score = Number(h.score.toFixed(4));
    const label = themes
      .slice(0, 3)
      .map((h) => h.topic + " " + h.count + " 次")
      .join("、");
    people.push({
      peer,
      incoming: incoming.length,
      outgoing: events.length - incoming.length,
      videos,
      untagged,
      last: events[0].at,
      themes,
      summary: label
        ? "收到 " + videos + " 个不同视频。常见话题有" + label + "。"
        : "暂时没有足够的主题线索。",
    });
  }
  return { asOf, messages: rows.length, people };
}

export function match(report, text) {
  const query = classify(text);
  const people = report.people
    .map((p) => {
      const reasons = p.themes.filter((h) => query.includes(h.topic));
      return {
        peer: p.peer,
        reasons,
        score: Number(reasons.reduce((s, h) => s + h.score, 0).toFixed(4)),
      };
    })
    .filter((p) => p.reasons.length)
    .sort((a, b) => b.score - a.score);
  return { query, people };
}
