import { render, screen, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Navbar from "./Navbar";

// 「我的」的显不显示由 useWalletAccount 的一次异步探测决定，首帧 address 还是 null，
// 本来就不渲染——所以断言「不显示」之前必须先把这次探测 flush 掉，否则不管探测
// 结果是什么测试都会绿。act 里那个空 async 函数等的就是它。
function flushProbe() {
  return act(async () => {});
}

// 装一个假的 window.ethereum。isConnected 一律给 false：那是 FloatingConnect 那条
// 路径（它会去 require("ethers")），和这里要测的「我的」入口无关，关掉省得在
// jsdom 里跑一遍真的 ethers。返回值记下被问过的方法，用来确认探测真的发生过。
function installWallet(accounts) {
  const asked = [];
  window.ethereum = {
    isConnected: () => false,
    on: () => {},
    request: ({ method }) => {
      asked.push(method);
      if (method === "eth_accounts") return Promise.resolve(accounts);
      return Promise.resolve(null);
    },
  };
  return asked;
}

afterEach(() => {
  delete window.ethereum;
  localStorage.clear();
});

function renderNavbar() {
  return render(
    <MemoryRouter>
      <Navbar />
    </MemoryRouter>
  );
}

describe("导航栏「我的」入口", () => {
  test("没装钱包时不显示", async () => {
    renderNavbar();
    await flushProbe();

    expect(screen.queryByRole("link", { name: "我的" })).not.toBeInTheDocument();
    // 其余导航项不受影响
    expect(screen.getByRole("link", { name: "探索" })).toBeInTheDocument();
  });

  test("钱包没授权过本站（eth_accounts 回空数组）时不显示", async () => {
    const asked = installWallet([]);
    renderNavbar();
    await flushProbe();

    expect(asked).toContain("eth_accounts");
    expect(screen.queryByRole("link", { name: "我的" })).not.toBeInTheDocument();
  });

  test("连上钱包后显示，并指向 /profile", async () => {
    installWallet(["0x1234567890abcdef1234567890abcdef12345678"]);
    renderNavbar();

    const link = await screen.findByRole("link", { name: "我的" });
    expect(link).toHaveAttribute("href", "/profile");
  });

  test("主动断开过就不显示，哪怕 MetaMask 那边授权还在", async () => {
    const asked = installWallet(["0x1234567890abcdef1234567890abcdef12345678"]);
    localStorage.setItem("walletDisconnected", "true");
    renderNavbar();
    await flushProbe();

    // 标记够用，不必再问钱包——Profile.js 挡的是同一件事
    expect(asked).not.toContain("eth_accounts");
    expect(screen.queryByRole("link", { name: "我的" })).not.toBeInTheDocument();
  });
});
