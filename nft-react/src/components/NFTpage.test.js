import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import NFTPage from "./NFTpage";
import { loadIndex } from "../indexStore";
import { useWalletAccount } from "../useWalletAccount";

// 只替掉网络和钱包这两层：页面其余部分（读取、找不到、购买按钮的判定）
// 全走真实实现。jsdom 里没有 window.ethereum，正好就是「没装 MetaMask」
// 那个环境——这页最重要的一条回归就是它得照样读得出东西。
jest.mock("../indexStore", () => ({
  loadIndex: jest.fn(),
  describeError: (e) => String(e),
}));

jest.mock("../useWalletAccount", () => ({ useWalletAccount: jest.fn() }));

// 刻意用 checksum 形式，和钱包回的（全小写）不一样：
// 地址比大小写不敏感这件事得有测试盯着。
const SELLER = "0xAbC0000000000000000000000000000000000001";
const OWNER = "0x00000000000000000000000000000000000000ff";

const ITEM = {
  tokenId: 7,
  name: "星轨 #7",
  description: "测试用",
  series: "Astral Bloom",
  price: "0.42",
  image: "https://backend.test/ipfs/bafy",
  seller: SELLER,
  owner: OWNER,
};

// 索引里的 tokenId 是数字，URL 里的是字符串——两条路径都得能命中
function renderPage(tokenId) {
  render(
    <MemoryRouter initialEntries={[`/nftPage/${tokenId}`]}>
      <Routes>
        <Route path="/nftPage/:tokenId" element={<NFTPage />} />
      </Routes>
    </MemoryRouter>
  );
}

// 每个用例都从「没装 MetaMask」起步，需要的再单独改
beforeEach(() => {
  useWalletAccount.mockReturnValue("");
});

test("没装 MetaMask 也能从索引里读出作品信息", async () => {
  loadIndex.mockResolvedValue([ITEM]);
  renderPage("7");

  expect(await screen.findByText("星轨 #7")).toBeInTheDocument();
  expect(screen.getByText("0.42")).toBeInTheDocument();
  expect(screen.getByText("Astral Bloom")).toBeInTheDocument();
  expect(loadIndex).toHaveBeenCalled();
});

test("没连接钱包时不给购买按钮，改提示先连接", async () => {
  loadIndex.mockResolvedValue([ITEM]);
  renderPage("7");

  await screen.findByText("星轨 #7");
  expect(
    screen.queryByRole("button", { name: "立即购买" })
  ).not.toBeInTheDocument();
  expect(screen.getByText("连接钱包后可以购买")).toBeInTheDocument();
});

test("连接了钱包但不是卖家时显示购买按钮", async () => {
  loadIndex.mockResolvedValue([ITEM]);
  useWalletAccount.mockReturnValue("0x9999999999999999999999999999999999999999");
  renderPage("7");

  await screen.findByText("星轨 #7");
  expect(screen.getByRole("button", { name: "立即购买" })).toBeInTheDocument();
});

test("卖家本人（地址大小写不同）看到的是「持有者」，不是购买按钮", async () => {
  loadIndex.mockResolvedValue([ITEM]);
  useWalletAccount.mockReturnValue(SELLER.toLowerCase());
  renderPage("7");

  await screen.findByText("星轨 #7");
  expect(screen.getByText("你是这个 NFT 的持有者")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "立即购买" })
  ).not.toBeInTheDocument();
});

test("索引里没有这个 tokenId 时说「没有找到」，不装作在读", async () => {
  loadIndex.mockResolvedValue([ITEM]);
  renderPage("999");

  // 用正则：那个 div 里还有下一句提示，整段文本不是精确等于这一句
  expect(await screen.findByText(/没有找到作品 #999/)).toBeInTheDocument();
});

test("索引读不到时报错并给出排查提示", async () => {
  loadIndex.mockRejectedValue(new Error("连不上索引服务"));
  renderPage("7");

  expect(await screen.findByText(/读取作品失败/)).toBeInTheDocument();
});

test("mock 作品走本地那份数据，不读索引", async () => {
  renderPage("mock-1");

  expect(await screen.findByText("Axie Warrior #117")).toBeInTheDocument();
  expect(loadIndex).not.toHaveBeenCalled();
});
