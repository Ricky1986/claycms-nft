// 全站 NFT 元信息索引：把 Marketplace 已经抓到的那份列表，整理成一份 JSON 数组。
//
// 只收录每个 NFT 自己的元信息，不做任何汇总——总数就是数组长度，
// 要按系列分组、要均价，读 JSON 的人自己算。少一层自己的口径，
// 索引就不用跟着展示需求改来改去。
//
// 纯函数，不碰网络：列表是某一刻的快照，索引必须描述同一张快照。
// 重新去链上取一次不仅慢，还可能拿到和列表对不上的结果。

import { resolveIpfsUrl } from "./utils";

// 白名单而不是把 item 整体展开：链上 item 将来多出来的内部字段
// （比如给 UI 用的临时值）不该悄悄漏进索引里。顺序即 JSON 的键顺序。
const FIELDS = [
  "tokenId",
  "name",
  "description",
  "image",
  "series",
  "price",
  "seller",
  "owner",
];

// undefined、null、空串、纯空白都算「没填」。
const hasValue = (v) => v !== undefined && v !== null && String(v).trim() !== "";

export function buildNFTIndex(items) {
  const list = Array.isArray(items) ? items : [];

  return list.map((item) => {
    const entry = {};
    for (const key of FIELDS) {
      // 没填的字段就不写这个键，而不是补一个 null——系列是选填的，
      // 少了就是少了，让它在 JSON 里缺席比填个占位值更诚实。
      if (!hasValue(item[key])) continue;
      // 元数据里的 image 可能是裸 CID 或 ipfs:// 形式，索引里存成能直接打开的地址，
      // 并且改指自己的后端（resolveIpfsUrl 里那两步，见 utils.js）。
      // 索引是整站读的那一份，图片地址在这里换一次，各页面取到的就都是新的。
      entry[key] = key === "image" ? resolveIpfsUrl(item[key]) : item[key];
    }
    // 下架的 NFT 在索引里打标记，读索引的人据此过滤，而不是直接删条目。
    // 前端那半在 indexStore.js 的 loadIndex() 里统一做，各页面不用自己判。
    // tokenId 由链上 toNumber() 而来，是 number；<4 或 =24 判为下架。
    if (item.tokenId < 5 || item.tokenId === 24) {
      entry.is_deleted = true;
    }
    return entry;
  });
}
