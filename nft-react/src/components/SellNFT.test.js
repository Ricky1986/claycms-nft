import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import SellNFT from "./SellNFT";
import { useWalletAccount } from "../useWalletAccount";

// 只替掉「钱包连没连」这一次探测：表单、按钮、安装引导全走真实实现，
// 否则测的就不是这个组件了。连上之后由 useConnectWallet 负责，那个 hook
// 不 mock——它和导航栏用的是同一份代码，这里测的就是「两边一致」。
jest.mock("../useWalletAccount", () => ({ useWalletAccount: jest.fn() }));

const CONNECTED = "0x1234567890abcdef1234567890abcdef12345678";

// 点了「连接钱包」之后才挂上来的安装引导，用它判断开没开
function guide() {
  return screen.queryByRole("dialog", { name: "安装 MetaMask" });
}

// 装一个假的 MetaMask。eth_requestAccounts 故意返回一个永不 resolve 的 promise：
// 装了钱包的用例只关心「有没有弹安装引导」，不需要把授权之后的整页重载真的跑一遍。
function installWallet() {
  window.ethereum = {
    isConnected: () => false,
    on: () => {},
    request: ({ method }) => {
      if (method === "eth_requestAccounts") return new Promise(() => {});
      return Promise.resolve(null);
    },
  };
}

// 每个用例都从「没装 MetaMask、没连接」起步，要连上的自己改
beforeEach(() => {
  useWalletAccount.mockReturnValue("");
});

afterEach(() => {
  delete window.ethereum;
  localStorage.clear();
});

function renderSell() {
  render(
    <MemoryRouter>
      <SellNFT isOpen onClose={() => {}} onListed={() => {}} />
    </MemoryRouter>
  );
}

describe("上架弹窗里没连接钱包时", () => {
  test("只给一个「连接钱包」，不渲染表单", () => {
    renderSell();

    expect(screen.getByText("连接钱包后可以上架")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "连接钱包" })).toBeInTheDocument();

    // 表单整块都不该在：字段、拖拽区、提交按钮
    expect(screen.queryByLabelText("名称")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("价格（ETH）")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "上架" })).not.toBeInTheDocument();
  });

  test("没装 MetaMask 时点击弹出安装引导，和导航栏那个按钮一样", async () => {
    renderSell();
    expect(guide()).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "连接钱包" }));

    expect(guide()).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "前往安装 MetaMask" })).toHaveAttribute(
      "href",
      "https://metamask.io/download/"
    );
  });

  test("装了 MetaMask 时点击不弹安装引导", async () => {
    installWallet();
    renderSell();

    await userEvent.click(screen.getByRole("button", { name: "连接钱包" }));

    expect(guide()).not.toBeInTheDocument();
  });
});

describe("上架弹窗里连接了钱包时", () => {
  test("显示表单，不再显示「连接钱包」", () => {
    useWalletAccount.mockReturnValue(CONNECTED);
    renderSell();

    expect(screen.getByLabelText("名称")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "上架" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "连接钱包" })).not.toBeInTheDocument();
    expect(screen.queryByText("连接钱包后可以上架")).not.toBeInTheDocument();
  });
});
