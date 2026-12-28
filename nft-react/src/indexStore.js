import axios from "axios";

// ==========================================================================
// 索引的存取
// --------------------------------------------------------------------------
// 索引以前存在 IPFS 上（Pinata）。但 CID 是内容哈希——内容一变 CID 就变，
// 所以「每次都存到同一个地址」在 IPFS 上根本做不到，只能每次拿到一个新地址。
//
// 现在改由 Go 服务 nft-go2 托管：地址固定，内容随便覆盖。
// 代价是放弃了内容寻址——文件在服务端手里，谁能改、改成什么，
// 没有第三方能验证（IPFS 那套「CID 就是内容的指纹」的性质在这里是没有的）。
//
// 注意这只影响「索引」。每个 NFT 自己的元数据仍然走 pinata.js 上 IPFS，
// 那是铸造时写进链上的，本来也改不了。
// ==========================================================================

// 后端地址走 .env，和 REACT_APP_RPC_URL 一个路子。只认配置，不留兜底：
// 有兜底的话，「换了后端却忘了改 .env」会伪装成一切正常——页面照样跑，
// 只是一直连着本机那个服务，很难发现。宁可让它在没配时就报错。
//
// 变量名只有一个，值随构建变化：npm start 读 .env（本机 8787），
// npm run build 时 CRA 会再用 .env.production 里的同名项把它覆盖掉。
// 所以这行不用为生产环境分叉——构建时进程里已经只剩一个值了。
//
// 这里只导出基址，不带 /index.json——接口路径由用到的地方现拼（本文件下面
// 两处 axios 调用，和 NFTIndex / NFTIndexReader 里的链接）。
export const BACKEND_SERVER = process.env.REACT_APP_BACKEND_SERVER;

// 把 axios 的异常翻译成一句人能看懂的话。
//
// 优先用服务端返回的正文：nft-go2 在出错时会写明原因
// （比如「索引顶层必须是 JSON 数组」「还没有保存过索引」），比 axios 默认的
// "Request failed with status code 400" 有用得多。
//
// 导出是因为读取那边也要用同一套翻译——读失败和写失败会遇到同样的
// 「服务没开」和「服务端报错」两种情况，两边各写一份迟早会不一致。
export function describeError(e) {
  const body = e.response?.data;
  if (typeof body === "string" && body.trim()) return body.trim();
  // 最常见的失败其实是「服务没开」，这条要说清楚，否则只看到 Network Error 无从下手
  if (e.code === "ERR_NETWORK" || e.message === "Network Error") {
    return "连不上索引服务，请确认服务已启动、地址可访问";
  }
  return e.message || String(e);
}

// 保存索引。index 必须是数组——就是 buildNFTIndex 的产出格式。
//
// 和 pinata.js 的 uploadJSONToIPFS 保持同一个约定：从不 reject，
// 失败也 resolve 成 {success:false, message}，由调用方读返回值判断成败。
export async function saveIndex(index) {
  try {
    const res = await axios.post(`${BACKEND_SERVER}/index.json`, index, {
      headers: { "Content-Type": "application/json" },
    });
    return { success: true, ...res.data };
  } catch (e) {
    return { success: false, message: describeError(e) };
  }
}

// 逻辑下架：nftIndex.js 给下架的作品打 is_deleted:true，读的人据此过滤。
//
// 只认布尔 true，外加手改 index.json 时容易写成的字符串 "true"。其余
// （false、"false"、缺失、别的什么值）一律当作没下架——宁可多显示一个，
// 也别因为写错个值就把一件正常作品藏了，那种错误在页面上看不出来。
function isDeleted(item) {
  return item?.is_deleted === true || item?.is_deleted === "true";
}

// 自动制作索引：服务端还没有 index.json 时，替用户走一遍「制作索引」。
//
// 只由 loadIndex 的 404 分支触发。多个页面/StrictMode 可能同时读索引，
// 用一个模块级 Promise 把并发的构建合并成一次，否则每个调用方都会各抓一遍
// 链上数据、各存一份。
//
// nftIndex/fetchNFTs 用动态 import：它们（通过 utils）又依赖本文件的
// BACKEND_SERVER，静态 import 会形成循环。放到运行时加载既避开循环，也让
// ethers 那部分等到真正要用时再执行。
let autoBuild = null;

async function buildAndSaveIndex() {
  const [{ fetchNFTsFromChain }, { buildNFTIndex }] = await Promise.all([
    import("./fetchNFTs"),
    import("./nftIndex"),
  ]);

  console.info("index.json 不存在，正在自动制作索引…");
  const items = await fetchNFTsFromChain();
  const index = buildNFTIndex(items);
  const res = await saveIndex(index);
  if (!res.success) {
    throw new Error(res.message || "自动制作索引失败");
  }
  return res;
}

function ensureIndexBuilt() {
  if (!autoBuild) {
    autoBuild = buildAndSaveIndex().finally(() => {
      autoBuild = null;
    });
  }
  return autoBuild;
}

// 读取索引。失败会 reject，由调用方 catch（和保存不同，
// 因为读取的调用方本来就要处理「还没保存过」这种情况）。
//
// 服务端明确回 404「还没有保存过索引」时，会自动制作并保存一份，然后重试。
// 连不上、5xx 不触发：那说明服务本身有问题，自动抓一遍链上数据也存不进去，
// 只会把真正的错误盖掉。
//
// 默认把下架的条目滤掉。滤在这一层、而不是各页面渲染前各自滤一遍，是因为
// 首页的统计格、ticker、热门系列和作者分组全是从同一份列表派生的——只在
// tile 那一层滤，下架作品照样会被算进总数、照样能撑起一个空系列。滤在源头，
// 派生出去的数字才是一套口径；以后新增页面也不用记得补这一步。
//
// 要拿原样的快照（「读取索引」弹窗要显示 nft-go2 上真正存了什么，
// 包括那些被标记下架、前端不渲染的条目）就传 includeDeleted: true。
export async function loadIndex({ includeDeleted = false } = {}) {
  let res;
  try {
    res = await axios.get(`${BACKEND_SERVER}/index.json`);
  } catch (e) {
    if (e?.response?.status !== 404) throw e;
    await ensureIndexBuilt();
    // 存完再读一次。还是 404 的话把这次的错误抛给调用方，别假装成功。
    res = await axios.get(`${BACKEND_SERVER}/index.json`);
  }
  // nft-go2 回的是 application/json，axios 会直接解析好。
  // 仍然防一手字符串：中间的代理有可能把它当纯文本回。
  const data = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
  // 不是数组就原样返回，让调用方看到服务端到底回了什么。
  // 在这里对非数组调 .filter 只会抛一个和索引服务对不上的 TypeError。
  if (includeDeleted || !Array.isArray(data)) return data;
  return data.filter((item) => !isDeleted(item));
}
