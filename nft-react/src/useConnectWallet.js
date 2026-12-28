import { useState } from "react";
import { useLocation } from "react-router";

// 「连接钱包」这一个动作，导航栏和上架弹窗共用。
//
// 抽出来是因为两处必须**完全**一样：先探有没有钱包（没有就弹安装引导）、
// 再对齐链、再要授权，最后整页重载。任何一步在某一处少写了，用户就会遇到
// 「导航栏点得动、弹窗里点不动」这种没法解释的差别。
//
// 只收「连接」这一件事：断开（disconnectWebsite）只有导航栏有——上架弹窗
// 里没有地方能表达「断开」之后要变成什么样，所以留在 FloatingConnect 里。
//
// 连接成功后整页重载（window.location.replace），不在这里维护任何状态：
// 重载之后这个组件树本来就会被重建一次，地址交给 useWalletAccount 重新问。
// 与「连没连」有关的地方各自读一次钱包，口径见 useWalletAccount。

// 目标链固定为 Sepolia；.env 里可用 REACT_APP_CHAIN_ID 覆盖
const usedChainId = process.env.REACT_APP_CHAIN_ID || "0xaa36a7"; // 默认 Sepolia (chainId 11155111)

// MetaMask 里没有这个网络时 wallet_switchEthereumChain 会失败，需要用它来添加
const usedChainParams = {
  chainId: usedChainId,
  chainName: process.env.REACT_APP_CHAIN_NAME || "Sepolia",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: [process.env.REACT_APP_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com"],
  blockExplorerUrls: [process.env.REACT_APP_BLOCK_EXPLORER_URL].filter(Boolean),
};

async function switchToUsedChain() {
  try {
    await window.ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: usedChainId }],
    });
  } catch (error) {
    // 4902: 钱包里没有这个网络；部分钱包会包在 originalError 里
    const code = error?.code ?? error?.data?.originalError?.code;
    if (code !== 4902) throw error;
    await window.ethereum.request({
      method: "wallet_addEthereumChain",
      params: [usedChainParams],
    });
  }
}

// 返回 { connectWallet, showInstallGuide, closeInstallGuide }。
//
// connectWallet() 连上之后返回地址，其余情况返回 null（没装钱包，或用户拒绝了
// 授权——后者是钱包抛出来的 rejection，调用方自己决定要不要 catch）。
// 返回值只有导航栏用得上（它要把地址显示在按钮旁边），上架弹窗拿不到也不影响：
// 那边接下整页重载，重载后的新页面自己会读到地址。
export function useConnectWallet() {
  const location = useLocation();
  // 装没装 MetaMask 只在**点击时**判一次，不在渲染时判：
  // 只按挂载那一刻的 window.ethereum 决定按钮长什么样，遇到扩展晚一拍注入
  // （有些钱包不是 document_start 注入的）就会把「连接钱包」错画成安装引导。
  // 点击时那次判断则是准的——用户点的时候探不到，就是真的装不了。
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  async function connectWallet() {
    // 没装钱包时不能只是 return：按钮点下去毫无反应，用户只会当成网站坏了，
    // 也想不到该去装 MetaMask。改成弹出引导，把「装什么、装完干什么」讲清楚。
    if (!window.ethereum) {
      setShowInstallGuide(true);
      return null;
    }
    const chainId = await window.ethereum.request({ method: "eth_chainId" });
    if (chainId !== usedChainId) {
      await switchToUsedChain();
    }
    const accounts = await window.ethereum.request({
      method: "eth_requestAccounts",
    });
    localStorage.removeItem("walletDisconnected");
    window.location.replace(location.pathname);
    return accounts?.[0] ?? null;
  }

  return {
    connectWallet,
    showInstallGuide,
    closeInstallGuide: () => setShowInstallGuide(false),
  };
}
