import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import ExplorerPage from "./ExplorerPage";
import { loadIndex } from "../indexStore";

// 只替掉网络那一层：页面的渲染、上架入口那一道门走的都是真实实现。
jest.mock("../indexStore", () => ({
  loadIndex: jest.fn(),
  describeError: (e) => String(e),
}));

const ITEMS = [
  {
    name: "星轨 #1",
    description: "测试用",
    series: "Astral Bloom",
    price: "0.01",
    image: "ipfs://bafyone",
    creator: "0x1234567890abcdef1234567890abcdef12345678",
  },
];

const ADDRESS = "0x1234567890abcdef1234567890abcdef12345678";

// 必须等首屏数据真的落地再断言：loadIndex 是异步的，不等的话 promise 会在 act
// 之外 resolve，刷一片警告；断言也会跑在「正在读取 NFT…」那一帧上。
async function renderExplorer() {
  const result = render(
    <MemoryRouter>
      <ExplorerPage />
    </MemoryRouter>
  );
  await screen.findByText("星轨 #1");
  return result;
}

// 弹窗挂上去之后才有，用它判断开没开
function dialog() {
  return screen.queryByRole("dialog", { name: "上架我的 NFT" });
}

// 未连接时那条路上挂出来的是它（ConnectWalletHint 的 role="status"）
function connectHint() {
  return screen.queryByRole("status");
}

// 装一个「已连接」的假钱包。上架入口在点击那一刻问一次 eth_accounts，
// 连着才开弹窗；不装 window.ethereum 就是「没装/没连」。
//
// isConnected / on 是给导航栏里的 FloatingConnect 用的：它挂载时会问这两样。
// isConnected 一律给 false——那是「已连接」那条分支，会去 require("ethers")
// 建 Web3Provider，和这里要测的门禁无关（Navbar.test.js 里同一个处理）。
function installWallet(accounts = [ADDRESS]) {
  window.ethereum = {
    isConnected: () => false,
    on: () => {},
    request: ({ method }) =>
      method === "eth_accounts" ? Promise.resolve(accounts) : Promise.resolve(null),
  };
}

beforeEach(() => {
  loadIndex.mockResolvedValue(ITEMS);
  localStorage.clear();
  installWallet();
});

afterEach(() => {
  delete window.ethereum;
});

// 必须用 act 包住：入口现在要先异步问一次钱包（eth_accounts）才知道该开弹窗
// 还是弹提示，那一步会在 userEvent 自己的 act 之外 resolve。
async function clickSellEntry() {
  await act(async () => {
    await userEvent.click(screen.getByRole("button", { name: "+ 上架我的 NFT" }));
  });
}

test("连了钱包时点「+ 上架我的 NFT」就地开上架弹窗", async () => {
  await renderExplorer();
  expect(dialog()).not.toBeInTheDocument();

  await clickSellEntry();
  expect(dialog()).toBeInTheDocument();
});

// ==========================================================================
// 没连接钱包时
// --------------------------------------------------------------------------
// 和首页的「上架作品」「立即开始」走同一道门：不开那个注定走不到头的上架表单，
// 改成弹出指向连接钱包按钮的箭头提示。
// ==========================================================================

describe("没连接钱包时点「+ 上架我的 NFT」", () => {
  beforeEach(() => {
    delete window.ethereum;
  });

  test("不开上架弹窗，改成弹出指向连接钱包按钮的箭头提示", async () => {
    await renderExplorer();
    expect(connectHint()).not.toBeInTheDocument();

    await clickSellEntry();

    expect(connectHint()).toHaveTextContent("请先连接钱包");
    expect(dialog()).not.toBeInTheDocument();
    // 箭头指向的那个按钮就在同一页的导航栏里
    expect(screen.getByRole("button", { name: "连接钱包" })).toBeInTheDocument();
    // 屏幕其余部分被深色遮罩压住（四块围着洞里拼一圈）
    expect(document.querySelectorAll(".connect-hint__scrim")).toHaveLength(4);
  });

  test("提示挂在 document.body 下，不被导航栏的层叠上下文困住", async () => {
    const { container } = await renderExplorer();

    await clickSellEntry();

    expect(container.contains(connectHint())).toBe(false);
    expect(connectHint().parentElement).toBe(document.body);
  });

  test("点过「断开」的也算未连接，哪怕 MetaMask 那边授权还在", async () => {
    // 装了钱包、eth_accounts 也会回地址，只有 localStorage 那个标记说他断开了。
    // 这条口径统一在 probeWalletAddress 里——页面自己抄一份判断就会漏掉它。
    installWallet();
    localStorage.setItem("walletDisconnected", "true");
    await renderExplorer();

    await clickSellEntry();

    expect(connectHint()).toBeInTheDocument();
    expect(dialog()).not.toBeInTheDocument();
  });
});
