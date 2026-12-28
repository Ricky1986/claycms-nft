import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import HomePage from "./HomePage";
import { loadIndex } from "../indexStore";

// 只替掉网络那一层：首页其余的分组、统计、渲染全走真实实现，
// 否则测的就不是这个页面了。
jest.mock("../indexStore", () => ({
  loadIndex: jest.fn(),
  describeError: (e) => String(e),
}));

// 首页的 hero 和底部 CTA 各有一个上架入口，两边都从 items 派生别的区块，
// 所以给两条真实形状的数据，让页面处于「有内容」的正常状态。
const ITEMS = [
  {
    name: "星轨 #1",
    description: "测试用",
    series: "Astral Bloom",
    price: "0.01",
    image: "ipfs://bafyone",
    creator: "0x1234567890abcdef1234567890abcdef12345678",
  },
  {
    name: "星轨 #2",
    description: "测试用",
    series: "Astral Bloom",
    price: "0.02",
    image: "ipfs://bafytwo",
    creator: "0x1234567890abcdef1234567890abcdef12345678",
  },
];

// 必须等首屏数据真的落地再断言：loadIndex 是异步的，不等的话 promise 会在 act
// 之外 resolve，刷一片警告；而且断言会跑在「读取中」那一帧上，测不到真实 DOM。
// 「热门系列」只在 hasData 时渲染，拿它当加载完成的标志。
async function renderHome() {
  const result = render(
    <MemoryRouter>
      <HomePage />
    </MemoryRouter>
  );
  await screen.findByText("热门系列");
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

const ADDRESS = "0x1234567890abcdef1234567890abcdef12345678";

// 装一个「已连接」的假钱包。首页的上架入口在点击那一刻问一次 eth_accounts，
// 连着才开弹窗；不装 window.ethereum 就是「没装/没连」，见下面那一组用例。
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

// 点一个上架入口。必须用 act 包住：首页现在要先异步问一次钱包（eth_accounts）
// 才知道该开弹窗还是弹提示，那一步会在 userEvent 自己的 act 之外 resolve，
// 不裹的话 React 会刷一片「not wrapped in act」，更糟的是断言会跑在状态更新之前。
async function clickSellEntry(name) {
  await act(async () => {
    await userEvent.click(screen.getByRole("button", { name }));
  });
}

test("首屏「上架作品」就地开上架弹窗，不跳 /profile", async () => {
  await renderHome();
  expect(dialog()).not.toBeInTheDocument();

  // 是 button 不是 link——跳转和就地开弹窗的差别就在这里
  const btn = screen.getByRole("button", { name: "上架作品" });
  expect(btn).not.toHaveAttribute("href");

  await clickSellEntry("上架作品");
  expect(dialog()).toBeInTheDocument();
});

test("底部 CTA「立即开始」开的是同一个上架弹窗，不跳 /explorer", async () => {
  await renderHome();

  await clickSellEntry("立即开始");
  expect(dialog()).toBeInTheDocument();
});

test("弹窗关掉后不再显示", async () => {
  await renderHome();
  await clickSellEntry("上架作品");
  expect(dialog()).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "关闭" }));
  expect(dialog()).not.toBeInTheDocument();
});

test("两个入口共用同一个弹窗状态，不会各开一个", async () => {
  await renderHome();
  await clickSellEntry("上架作品");
  await clickSellEntry("立即开始");

  expect(screen.getAllByRole("dialog", { name: "上架我的 NFT" })).toHaveLength(1);
});

// ==========================================================================
// 没连接钱包时
// --------------------------------------------------------------------------
// 上面那组都装在「已连接」的钱包上，这组把它拆掉——没装 MetaMask 的浏览器
// 是最常见的未连接形状。
// ==========================================================================

describe("没连接钱包时点「上架」", () => {
  beforeEach(() => {
    delete window.ethereum;
  });

  test("不开上架弹窗，改成弹出指向连接钱包按钮的箭头提示", async () => {
    await renderHome();
    expect(connectHint()).not.toBeInTheDocument();

    await clickSellEntry("上架作品");

    expect(connectHint()).toHaveTextContent("请先连接钱包");
    expect(dialog()).not.toBeInTheDocument();
    // 箭头指向的那个按钮就在同一页的导航栏里
    expect(screen.getByRole("button", { name: "连接钱包" })).toBeInTheDocument();
    // 屏幕其余部分被深色遮罩压住（四块围着洞里拼一圈），几何另有一组用例
    expect(document.querySelectorAll(".connect-hint__scrim")).toHaveLength(4);
  });

  test("底部 CTA「立即开始」走同一道门，不另开一个口子", async () => {
    await renderHome();

    await clickSellEntry("立即开始");

    expect(connectHint()).toBeInTheDocument();
    expect(dialog()).not.toBeInTheDocument();
  });

  test("提示挂在 document.body 下，不被导航栏的层叠上下文困住", async () => {
    const { container } = await renderHome();

    await clickSellEntry("上架作品");

    expect(container.contains(connectHint())).toBe(false);
    expect(connectHint().parentElement).toBe(document.body);
  });

  test("按 Esc 收掉，不是一直赖在屏幕上", async () => {
    await renderHome();
    await clickSellEntry("上架作品");
    expect(connectHint()).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(connectHint()).not.toBeInTheDocument());
  });

  test("点过「断开」的也算未连接，哪怕 MetaMask 那边授权还在", async () => {
    // 装了钱包、eth_accounts 也会回地址，只有 localStorage 那个标记说他断开了。
    // 这条口径统一在 probeWalletAddress 里——首页自己抄一份判断就会漏掉它，
    // 然后给刚点过「断开」的人开出一个用不了的上架表单。
    installWallet();
    localStorage.setItem("walletDisconnected", "true");
    await renderHome();

    await clickSellEntry("上架作品");

    expect(connectHint()).toBeInTheDocument();
    expect(dialog()).not.toBeInTheDocument();
  });
});
