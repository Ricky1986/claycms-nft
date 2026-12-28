import { buildNFTIndex } from "./nftIndex";
import { BACKEND_SERVER } from "./indexStore";

// buildNFTIndex 是纯函数，不碰网络，所以这里直接喂假数据断言产出。
//
// 期望值从 BACKEND_SERVER 现拼，不写死 127.0.0.1：那是 .env 里的开发值，
// 写死的话换个环境跑测试就会红，而红的原因是配置变了、不是代码坏了。
const CID = "QmTgKFd2XkfMApdWQsaEtPMhpYtnDBCZUTufjScgNNvsUz";
const PUBLIC_GATEWAY = `https://gateway.pinata.cloud/ipfs/${CID}`;
const BACKEND_IPFS = `${BACKEND_SERVER}/ipfs/${CID}`;

const nft = (over = {}) => ({
  tokenId: 7,
  name: "测试作品",
  description: "描述",
  image: PUBLIC_GATEWAY,
  series: "系列甲",
  price: "0.1",
  seller: "0x1111111111111111111111111111111111111111",
  owner: "0x2222222222222222222222222222222222222222",
  ...over,
});

describe("buildNFTIndex 图片地址改指后端", () => {
  test("REACT_APP_BACKEND_SERVER 必须配上，否则会拼出 undefined/ipfs/...", () => {
    expect(BACKEND_SERVER).toBeTruthy();
  });

  test("Pinata 公共网关换成 后端 + /ipfs/<CID>", () => {
    const [entry] = buildNFTIndex([nft()]);
    expect(entry.image).toBe(BACKEND_IPFS);
  });

  test("裸 CID 补网关时也直接落到后端", () => {
    const [entry] = buildNFTIndex([nft({ image: CID })]);
    expect(entry.image).toBe(BACKEND_IPFS);
  });

  test("ipfs:// 形式同样落到后端", () => {
    const [entry] = buildNFTIndex([nft({ image: `ipfs://${CID}` })]);
    expect(entry.image).toBe(BACKEND_IPFS);
  });

  test("已经是后端地址的，重复制作索引也不会被改写", () => {
    const [entry] = buildNFTIndex([nft({ image: BACKEND_IPFS })]);
    expect(entry.image).toBe(BACKEND_IPFS);
  });

  test("别的网关和非 Pinata 地址原样保留，不硬拼前缀", () => {
    const other = `https://example.com/ipfs/${CID}`;
    const [entry] = buildNFTIndex([nft({ image: other })]);
    expect(entry.image).toBe(other);
  });
});

describe("buildNFTIndex 字段与下架标记", () => {
  test("没填的字段不写这个键", () => {
    const [entry] = buildNFTIndex([nft({ series: "", description: undefined })]);
    expect(entry).not.toHaveProperty("series");
    expect(entry).not.toHaveProperty("description");
    expect(entry.name).toBe("测试作品");
  });

  test("非图片字段原样保留，不做地址替换", () => {
    const [entry] = buildNFTIndex([nft()]);
    expect(entry.tokenId).toBe(7);
    expect(entry.price).toBe("0.1");
    expect(entry.seller).toBe("0x1111111111111111111111111111111111111111");
    expect(entry.description).toBe("描述");
  });

  test("tokenId < 5 或 = 24 打 is_deleted，其余不打", () => {
    const list = buildNFTIndex([
      nft({ tokenId: 4 }),
      nft({ tokenId: 24 }),
      nft({ tokenId: 5 }),
    ]);
    expect(list[0].is_deleted).toBe(true);
    expect(list[1].is_deleted).toBe(true);
    expect(list[2]).not.toHaveProperty("is_deleted");
  });
});
