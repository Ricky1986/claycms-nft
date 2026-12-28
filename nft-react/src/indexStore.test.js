import axios from "axios";
import { loadIndex } from "./indexStore";
import { fetchNFTsFromChain } from "./fetchNFTs";
import { buildNFTIndex } from "./nftIndex";

jest.mock("axios");
jest.mock("./fetchNFTs", () => ({ fetchNFTsFromChain: jest.fn() }));
jest.mock("./nftIndex", () => ({ buildNFTIndex: jest.fn() }));

// loadIndex 在服务端回 404「还没有保存过索引」时，自动走一遍制作索引：
// 链上抓取 → buildNFTIndex → POST 保存 → 重新 GET。
describe("loadIndex 自动制作索引", () => {
  beforeEach(() => jest.clearAllMocks());

  test("404 时自动构建、保存，然后重试读取", async () => {
    const items = [{ tokenId: 1, image: "ipfs://cid" }];
    const built = [{ tokenId: 1, image: "/ipfs/cid" }];
    fetchNFTsFromChain.mockResolvedValue(items);
    buildNFTIndex.mockReturnValue(built);

    axios.get
      .mockRejectedValueOnce({ response: { status: 404 } })
      .mockResolvedValueOnce({ data: built });
    axios.post.mockResolvedValue({ data: { ok: true, records: 1 } });

    await expect(loadIndex()).resolves.toEqual(built);
    expect(fetchNFTsFromChain).toHaveBeenCalledTimes(1);
    expect(buildNFTIndex).toHaveBeenCalledWith(items);
    expect(axios.post).toHaveBeenCalledWith(
      expect.stringContaining("/index.json"),
      built,
      expect.anything()
    );
    expect(axios.get).toHaveBeenCalledTimes(2);
  });

  test("连不上索引服务时不自动构建，直接把错误抛给调用方", async () => {
    axios.get.mockRejectedValueOnce(new Error("Network Error"));

    await expect(loadIndex()).rejects.toThrow("Network Error");
    expect(fetchNFTsFromChain).not.toHaveBeenCalled();
    expect(axios.post).not.toHaveBeenCalled();
  });

  test("保存失败时抛出保存错误，不重试读取", async () => {
    fetchNFTsFromChain.mockResolvedValue([{ tokenId: 1 }]);
    buildNFTIndex.mockReturnValue([{ tokenId: 1 }]);
    axios.get.mockRejectedValueOnce({ response: { status: 404 } });
    axios.post.mockRejectedValue({
      response: { status: 500, data: "磁盘满了" },
    });

    // saveIndex 把失败包成 {success:false}，自动构建要把它变成 rejection。
    await expect(loadIndex()).rejects.toThrow("磁盘满了");
    expect(axios.get).toHaveBeenCalledTimes(1);
  });
});
