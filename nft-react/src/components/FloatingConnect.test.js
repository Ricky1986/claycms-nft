import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import FloatingConnect from "./FloatingConnect";

// 点了「连接钱包」之后才挂上来的安装引导，用它判断开没开
function guide() {
  return screen.queryByRole("dialog", { name: "安装 MetaMask" });
}

// 装一个假的 MetaMask。isConnected 一律给 false：那是「已连接」那条路径，
// 会去 require("ethers") 建 Web3Provider，和这里要测的安装引导无关。
//
// eth_requestAccounts 故意返回一个永不 resolve 的 promise：装了钱包的用例只关心
// 「有没有弹安装引导」，不需要把授权之后的 ethers 流程真的跑一遍，停在授权这一步
// 最省事，也免得在 jsdom 里跑真的 ethers。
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

afterEach(() => {
  delete window.ethereum;
  localStorage.clear();
});

function renderConnect() {
  return render(
    <MemoryRouter>
      <FloatingConnect />
    </MemoryRouter>
  );
}

describe("导航栏「连接钱包」按钮", () => {
  test("没装 MetaMask 时点击弹出安装引导，而不是毫无反应", async () => {
    renderConnect();
    expect(guide()).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "连接钱包" }));

    expect(guide()).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "前往安装 MetaMask" })).toHaveAttribute(
      "href",
      "https://metamask.io/download/"
    );
  });

  test("引导挂到 document.body 下，不被导航栏的层叠上下文困住", async () => {
    // 真实布局里 FloatingConnect 就渲染在 .navbar 内部，这里是它的替身。
    // .navbar 有 z-index 和 backdrop-filter（既成层叠上下文，又是 fixed 后代的
    // 包含块），引导若就地渲染，遮罩和面板都会被压在导航条那一层里。
    const { container } = render(
      <MemoryRouter>
        <div className="navbar">
          <FloatingConnect />
        </div>
      </MemoryRouter>
    );

    await userEvent.click(screen.getByRole("button", { name: "连接钱包" }));

    expect(guide()).toBeInTheDocument();
    expect(container.contains(guide())).toBe(false);
    // 直接挂在 body 下，而不是落进 .navbar 那棵子树里
    expect(guide().parentElement).toBe(document.body);
  });

  test("关掉之后不再显示", async () => {
    renderConnect();
    await userEvent.click(screen.getByRole("button", { name: "连接钱包" }));
    expect(guide()).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "关闭" }));
    expect(guide()).not.toBeInTheDocument();
  });

  test("装了 MetaMask 时点击不弹安装引导", async () => {
    installWallet();
    renderConnect();

    await userEvent.click(screen.getByRole("button", { name: "连接钱包" }));

    expect(guide()).not.toBeInTheDocument();
  });
});
