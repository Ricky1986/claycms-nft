// 系列分组：把 index.json 的 NFT 列表按 series 字段归组。
//
// series 是选填的元数据字段：早期铸造的 NFT 没有，读到 undefined 是正常的。
// 没有填系列的 NFT 归到「未分类」，这样任何一条 NFT 都不会从系列页上消失，
// 而不是被悄悄丢掉。分组结果按作品数降序、再按名称，保证每次渲染顺序稳定。
//
// 系列列表页（Collections）和系列详情页（CollectionDetail）共用这份逻辑，
// 两边对「哪些系列、各自几件」的口径才不会各写一份然后悄悄对不上。

export const UNTITLED = "未分类";

export function groupBySeries(items) {
  const list = Array.isArray(items) ? items : [];
  const bySeries = new Map();

  for (const item of list) {
    const raw = item?.series;
    const name =
      raw === undefined || raw === null || String(raw).trim() === ""
        ? UNTITLED
        : String(raw).trim();
    if (!bySeries.has(name)) bySeries.set(name, []);
    bySeries.get(name).push(item);
  }

  return [...bySeries.entries()]
    .map(([name, items]) => ({ name, items }))
    .sort(
      (a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name)
    );
}
