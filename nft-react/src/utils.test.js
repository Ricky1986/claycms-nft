import { resolveIpfsUrl } from "./utils";
import { BACKEND_SERVER } from "./indexStore";

// resolveIpfsUrl 管两件事：把裸地址补成完整地址，再把地址从公共网关改指后端。
// 详情页（NFTpage）拿到的 tokenURI / image 走的就是这里，是页面上唯一还会
// 直连公共网关的地方——写坏了的表现是「图慢」而不是「报错」，所以逐条钉住。
//
// 期望值从 BACKEND_SERVER 现拼，不写死 127.0.0.1：那是 .env 里的开发值，
// 写死的话换个环境跑测试就会红，而红的原因是配置变了、不是代码坏了。
const CID = "QmTgKFd2XkfMApdWQsaEtPMhpYtnDBCZUTufjScgNNvsUz";
const PUBLIC_GATEWAY = `https://gateway.pinata.cloud/ipfs/${CID}`;
const BACKEND_IPFS = `${BACKEND_SERVER}/ipfs/${CID}`;

describe("resolveIpfsUrl 一律落到后端", () => {
  test("REACT_APP_BACKEND_SERVER 必须配上，否则会拼出 undefined/ipfs/...", () => {
    expect(BACKEND_SERVER).toBeTruthy();
  });

  test("Pinata 公共网关换成 后端 + /ipfs/<CID>", () => {
    expect(resolveIpfsUrl(PUBLIC_GATEWAY)).toBe(BACKEND_IPFS);
  });

  test("Pinata 专用网关（*.mypinata.cloud）也要换成后端", () => {
    const dedicated = `https://blush-realistic-chimpanzee-659.mypinata.cloud/ipfs/${CID}`;
    expect(resolveIpfsUrl(dedicated)).toBe(BACKEND_IPFS);
  });

  test("已经是本站相对的 /ipfs/<CID> 时原样返回，不重复拼接", () => {
    expect(resolveIpfsUrl(`/ipfs/${CID}`)).toBe(`/ipfs/${CID}`);
  });

  test("构建期资产路径（/static/media/…）原样返回", () => {
    const asset = "/static/media/alien.0123abcd.png";
    expect(resolveIpfsUrl(asset)).toBe(asset);
  });

  test("裸 CID 补网关时也直接落到后端", () => {
    expect(resolveIpfsUrl(CID)).toBe(BACKEND_IPFS);
  });

  test("ipfs:// 形式同样落到后端", () => {
    expect(resolveIpfsUrl(`ipfs://${CID}`)).toBe(BACKEND_IPFS);
  });
});

describe("resolveIpfsUrl 不改写不该改写的地址", () => {
  test("已经是后端地址的，再解析一次也不会被改写", () => {
    // index.json 里的地址就是这个形态：各页面读回来还会再过一次解析，
    // 必须幂等，否则会拼成 后端/ipfs/http://后端/ipfs/...
    expect(resolveIpfsUrl(BACKEND_IPFS)).toBe(BACKEND_IPFS);
  });

  test("别的网关和非 Pinata 地址原样保留，不硬拼前缀", () => {
    const other = `https://example.com/ipfs/${CID}`;
    expect(resolveIpfsUrl(other)).toBe(other);
  });

  test("没填的地址原样返回，不拼出一个 /ipfs/undefined", () => {
    // 系列是选填字段，早期元数据里 image 缺失时读到的就是 undefined
    expect(resolveIpfsUrl(undefined)).toBeUndefined();
    expect(resolveIpfsUrl(null)).toBeNull();
    expect(resolveIpfsUrl("")).toBe("");
  });
});
