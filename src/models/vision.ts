// ImageNet IDs are grouped into coarse, editable hints. Low-evidence frames abstain.
const inRange = (x: number, lo: number, hi: number) => x >= lo && x <= hi
function label(id: number) {
  if (inRange(id, 151, 268)) return '小狗'
  if (inRange(id, 281, 285)) return '猫咪'
  if (inRange(id, 7, 24) || inRange(id, 80, 100) || inRange(id, 127, 146)) return '鸟类'
  if (inRange(id, 0, 397)) return '动物'
  if ([401, 402, 486, 513, 541, 546, 579, 594, 687, 776, 881, 889].includes(id)) return '乐器'
  if ([487, 508, 527, 605, 620, 664, 681, 851].includes(id)) return '数码硬件'
  if ([759, 732, 622].includes(id)) return '相机'
  if ([504, 505, 550, 967].includes(id)) return '咖啡'
  if (inRange(id, 924, 965)) return '美食'
  if ([483, 497, 538, 663, 668, 698, 821, 839].includes(id)) return '建筑'
  if ([970, 972, 975, 979, 980, 671, 672].includes(id)) return '山野'
  if ([973, 976, 977, 978].includes(id)) return '海边旅行'
  if (inRange(id, 984, 990)) return '植物'
  if ([429, 430, 444, 543, 560, 747, 752, 795, 796, 805, 852, 890, 981, 983].includes(id)) return '运动'
  return ''
}

export function inferTags(logits: Float32Array) {
  const best = Math.max(...logits)
  const mass = logits.map(v => Math.exp(v - best))
  let total = 0
  const aggregates = new Map<string, number>()
  mass.forEach((p, index) => {
    total += p
    const group = label(index)
    if (group) aggregates.set(group, (aggregates.get(group) ?? 0) + p)
  })
  return [...aggregates].filter(([, m]) => m / total >= 0.28)
    .sort(([, a], [, b]) => b - a).slice(0, 1).map(([name]) => name)
}
