import { BACKEND_SERVER } from "./indexStore";

// Pinata 上传后返回的是 https://gateway.pinata.cloud/ipfs/<CID> 形式的完整地址。
//
// 早期实现在这里把它改写成 ipfs.io，但 ipfs.io 现在已经不再对普通 HTTP 网关
// 请求提供内容，一律返回 429（提示改用 service worker gateway），改写反而把
// 本来能用的地址变成了不能用的。所以这里保持地址原样，只在拿到裸 CID 时才补网关。
//
// 这个网关同时也是铸造时被写进链上元数据的那一个，所以 resolveIpfsUrl 里
// 「要改指后端的前缀」就是它——两处用的是同一个常量，不会各写一份而分叉。
const FALLBACK_GATEWAY = "https://gateway.pinata.cloud/ipfs/";

export const GetIpfsUrlFromPinata = (pinataUrl) => {
    if (!pinataUrl) return pinataUrl;
    // 已经是完整 URL，直接可用
    if (/^https?:\/\//i.test(pinataUrl)) return pinataUrl;
    // 相对路径不是 CID：本站的 /ipfs/<CID>（生产同源构建的索引里就是这个形态）、
    // 构建期生成的 /static/media/…（mock 作品）。当裸 CID 再拼一次会变成
    // gateway.pinata.cloud/ipfs//ipfs/<CID> 这种坏地址。
    if (/^\.{0,2}\//.test(pinataUrl)) return pinataUrl;
    // 裸 CID 或 ipfs:// 形式才需要拼上网关前缀
    const cid = pinataUrl.replace(/^ipfs:\/\//, "");
    return FALLBACK_GATEWAY + cid;
};

// 把公共网关地址换成「后端 + /ipfs/<CID>」。
//
// 只认公共网关这一个前缀，其余一律原样返回——已经指向后端的、别人的网关、
// 非 Pinata 的地址，都不属于「换成后端」的范畴，硬拼前缀只会把好地址改成坏地址。
//
// BACKEND_SERVER 没配时这里会拼出 "undefined/ipfs/..."，是个能被浏览器
// 当相对路径解析掉的坏地址。不兜底是有意的，和 indexStore.js 里那份是同一个
// 理由：兜底会让「忘了配 .env」伪装成一切正常。真没配的话，索引的存取本身
// 也早就连不上了，轮不到图片地址这一层。地址逻辑本身有 utils.test.js 盯着。
function toBackendIpfs(url) {
    if (typeof url !== "string") return url;
    // 已经是本站的 /ipfs/<CID>（生产同源构建），原样返回。
    if (url.startsWith("/ipfs/")) return url;

    // 把 https://<任意 Pinata 网关>/ipfs/<CID> 换成后端。
    // 不能只认 gateway.pinata.cloud：铸造时写进元数据的可能是专用网关，
    // 例如 https://xxx.mypinata.cloud/ipfs/<CID>。漏掉这些主机名的后果是
    // 图片绕过 Go 的 /ipfs/ 缓存，浏览器直连公网。
    const m = /^https?:\/\/([^/]+)\/ipfs\/(.+)$/i.exec(url);
    if (!m) return url;
    const host = m[1].toLowerCase();
    const isPinata =
        host === "pinata.cloud" ||
        host.endsWith(".pinata.cloud") ||
        host.endsWith(".mypinata.cloud");
    if (!isPinata) return url;

    return `${BACKEND_SERVER}/ipfs/${m[2]}`;
}

// 把一个 IPFS 地址解析成能直接打开的地址，并且不落在公共网关上。
//
// 页面拿到的地址有两种来源，形态不一样：
//   - 链上元数据里的（详情页拿到的 tokenURI、meta.image）：裸 CID、ipfs://、
//     或 Pinata 公共网关的完整地址，三种都可能；
//   - index.json 里的：制作索引时已经补过网关并改指后端了。
// 所以要「补网关」再「改指后端」两步。这里合成一个函数导出，而不是让每个调用方
// 自己排这两步：顺序反了（先改指后端再补网关）或漏掉后一步，产出的都是一个
// 看着正常、实则又绕回公共网关的地址，页面上只会表现为慢或图裂。
//
// nft-go2 有 GET /ipfs/<CID> 端点（见 nft-go2/main.go），首次从上游网关取回后
// 就缓存在本地，之后同样一个 CID 不再走公网——换上游只改服务的 -gateway，
// 存下来的这批地址是死的，不用重做。元数据 JSON 和图片走的是同一个端点。
export const resolveIpfsUrl = (url) => toBackendIpfs(GetIpfsUrlFromPinata(url));

// 比地址。大小写不保证：钱包回的 eth_accounts 是全小写，链上和索引里的是
// checksum 形式，手改 index.json 时又可能写成全小写。不统一小写的话，
// 卖家本人看自己挂的作品会被判成「不是我的」，页面上显示成可购买。
//
// 两边都必须是字符串：地址可能整个缺席——索引里没这个键、或还没连接钱包
// （那边给的是 ""）。这时按「不是同一个人」处理，而不是让 undefined.toLowerCase() 抛错。
export const sameAddress = (a, b) =>
    typeof a === "string" && typeof b === "string" &&
    a.toLowerCase() === b.toLowerCase();

// 地址在卡片、详情页这些地方当标识用，全量 42 个字符太占地方。
export const shortAddress = (address) => {
    if (!address || address.length < 12) return address;
    return `${address.slice(0, 6)}…${address.slice(-4)}`;
};

// 给每个 token 固定分配一个 .art--n1..n8 渐变底，作为图片加载完成前的占位。
// 用字符码求和而不是 Number(tokenId)：mock 数据的 tokenId 是 "mock-0" 这种字符串，
// Number() 会得到 NaN，取模后拼出 .art--nNaN 这个不存在的类名。
export const artVariant = (tokenId) => {
    const sum = [...String(tokenId)].reduce((n, c) => n + c.charCodeAt(0), 0);
    return `art--n${(sum % 8) + 1}`;
};
