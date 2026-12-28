import { useEffect, useState } from "react";

// 「这个浏览器里现在有没有可用的钱包地址」——一次纯粹的问询，不带任何 React 状态。
//
//    ""   = 没有可用地址：没装钱包、没连接、或者主动断开过；
//    非空 = 已连接，值就是地址。
//
// 口径必须和 Profile.js 一致，否则会出现「导航里有『我的』，点进去却让你先连钱包」
// 这种自相矛盾。两条判断依据都在那边写过，这里再抄一遍是因为它们不显然：
//
//   - 用 eth_accounts 而不是 getSigner().getAddress()：前者只问已授权的账户，
//     未连接时回空数组，既不弹窗也不抛；后者未连接时会 reject。
//   - 主动点过「断开」的必须先被 localStorage 标记挡住——MetaMask 那边授权还在，
//     eth_accounts 照样会回地址，不判的话刚断开的人还看得到「我的」。
//
// 导出这个函数是因为问「连没连钱包」的地方不止一处：点「上架作品」（首页）
// 或「+ 上架我的 NFT」（探索页）的那一刻也要问同一件事（见 HomePage /
// ExplorerPage 的 openSellModal，以及 ConnectWalletHint）。
// 那边自己抄一份的话，只要漏掉上面第二条，刚点过「断开」的人就会开出一个
// 走到一半撞上 window.ethereum 的上架表单。
export async function probeWalletAddress() {
  if (localStorage.getItem("walletDisconnected") === "true") return "";
  if (!window.ethereum) return "";
  try {
    const accounts = await window.ethereum.request({
      method: "eth_accounts",
    });
    return accounts[0] ?? "";
  } catch (e) {
    // 钱包不肯回答（比如授权被撤销）等同于没连接。报「未连接钱包」比抛一个
    // 看不懂的钱包错误有用——和 Profile.js 同一个处理。
    return "";
  }
}

// 导航栏靠它决定「我的」显不显示。返回值在这套约定之上多一个首帧值：
//   null = 还没问过钱包（首帧就是这个）；
//   其余同 probeWalletAddress。
//
// 不用 FloatingConnect 的 connected 那个状态：它来自 window.ethereum.isConnected()，
// 而按 MetaMask 文档，isConnected() 回答的是「provider 还能不能向链发请求」，
// 和账户授权无关——装了 MetaMask 但从没授权过本站时它同样是 true，
// 拿它当「已连接钱包」会漏掉最常见的那种未连接。
//
// 只探一次，不订阅 accountsChanged：换账户由 FloatingConnect 里那个监听触发整页重载
// （connectWebsite / disconnectWebsite 里也是 window.location.replace），
// 重载后这个 hook 会重新问一次，状态自然跟上。
export function useWalletAccount() {
  const [address, setAddress] = useState(null);

  useEffect(() => {
    let cancelled = false;

    probeWalletAddress().then((addr) => {
      if (!cancelled) setAddress(addr);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return address;
}
