// 作者分组：把 index.json 的 NFT 列表按 seller 字段归组。
//
// 为什么是 seller 而不是 owner：seller 是铸造并挂出这件作品的那个地址，
// 也就是「作者」；owner 会随着转手变化，是当下的持有人，卡片上按
// 「持有者」显示（见 NFTTile）。这两个地址在链上是分开的，不能混用。
//
// 没有 seller 的条目归到「未知作者」，而不是悄悄丢掉——这样作者页的
// 作品数合计始终等于链上总数，对不上时一眼能看出来。系列页对没填 series
// 的条目也是同样的处理（见 series.js 的 UNTITLED）。
//
// 排序与统计都在这里算完：作者页只需要渲染，不用再各算一份口径。

import { groupBySeries } from "./series";

export const UNKNOWN_CREATOR = "未知作者";

// 地址在表格里当标识用。头像没有真实图片可放（链上只有地址），
// 取 0x 之后的前两位——同一地址永远得到同一组字符，稳定的。
// 不用「名字首字母」是因为这里根本没有名字，首字母无从谈起。
export function creatorInitials(address) {
  if (!address || address === UNKNOWN_CREATOR) return "—";
  return address.replace(/^0x/i, "").slice(0, 2).toUpperCase();
}

// 作者名下的系列名，最多列两个，再多就只报个数。
// 复用 groupBySeries 而不是自己扫一遍 series 字段，是为了让「未分类」
// 这个兜底名字在两处保持一致——否则作者页和系列页会对同一个 NFT
// 显示两个不同的系列名。
function seriesLabel(items) {
  const names = groupBySeries(items).map((s) => s.name);
  if (names.length <= 2) return names.join("、");
  return `${names.slice(0, 2).join("、")} 等 ${names.length} 个系列`;
}

export function groupByCreator(items) {
  const list = Array.isArray(items) ? items : [];
  const byCreator = new Map();

  for (const item of list) {
    const raw = item?.seller;
    const address =
      raw === undefined || raw === null || String(raw).trim() === ""
        ? UNKNOWN_CREATOR
        : String(raw).trim();
    if (!byCreator.has(address)) byCreator.set(address, []);
    byCreator.get(address).push(item);
  }

  return [...byCreator.entries()]
    .map(([address, works]) => {
      // 价格在快照里是字符串，也可能是脏数据，先 Number() 再滤掉 NaN
      const prices = works
        .map((item) => Number(item.price))
        .filter((n) => !Number.isNaN(n));

      return {
        address,
        works,
        count: works.length,
        floor: prices.length ? Math.min(...prices) : null,
        ceiling: prices.length ? Math.max(...prices) : null,
        // 同一作者名下作品被几个不同地址持有（口径与系列详情页一致）
        holders: new Set(works.map((item) => item.owner).filter(Boolean)).size,
        seriesLabel: seriesLabel(works),
      };
    })
    // 参照站按 30 日交易额排名，本项目的链上只有挂单价、没有成交历史，
    // 算不出交易额。这里按作品数排——是能诚实算出来的口径。
    .sort((a, b) => b.count - a.count || a.address.localeCompare(b.address));
}
