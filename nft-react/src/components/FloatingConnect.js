import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { shortAddress } from "../utils";
import ConnectWalletHint from "./ConnectWalletHint";
import WalletInstallGuide from "./WalletInstallGuide";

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

// 连接按钮渲染在 Navbar 里。按钮自己的状态就留在这个组件里，不往上提：
// 需要判断「钱包连没连」的地方各自读一次钱包——探索页（ExplorerPage）用 REACT_APP_RPC_URL 建
// JsonRpcProvider，NFTpage / Profile 各自读 window.ethereum，导航栏里那个「我的」
// 走 useWalletAccount（eth_accounts）——谁也不读这里这个 state。
// 唯一的跨组件耦合是旧的 document.querySelector(".enableEthereumButton")，已经删掉了。
//
// 也不需要在路由间保住状态：连接和断开之后都会 window.location.replace() 整页重载，
// 状态本来就会被重建一次。
//
// connectHint / onConnectHintDismiss 是导航栏透传下来的，两个 prop 都指向同一个
// 东西：页面上未连接时点「上架作品」/「+ 上架我的 NFT」要弹的那个指示箭头
// （见 ConnectWalletHint）。箭头指的就是下面这个按钮，所以只有这里量得到它；
// 而「该不该弹」是点了那个上架入口的页面才知道的事。谁也没读谁的状态，
// 只是把两端接上。
function FloatingConnect({ connectHint = false, onConnectHintDismiss }) {
  const [connected, toggleConnect] = useState(false);
  const location = useLocation();
  const [currAddress, updateAddress] = useState("0x");
  const connectBtnRef = useRef(null);
  // 装没装 MetaMask 只在**点击时**判一次，不在渲染时判：
  // 只按挂载那一刻的 window.ethereum 决定按钮长什么样，遇到扩展晚一拍注入
  // （有些钱包不是 document_start 注入的）就会把「连接钱包」错画成安装引导。
  // 点击时那次判断则是准的——用户点的时候探不到，就是真的装不了。
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  async function getAddress() {
    const ethers = require("ethers");
    const provider = new ethers.providers.Web3Provider(window.ethereum);
    const signer = provider.getSigner();
    const addr = await signer.getAddress();
    updateAddress(addr);
  }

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

  async function connectWebsite() {
    // 没装钱包时不能只是 return：按钮点下去毫无反应，用户只会当成网站坏了，
    // 也想不到该去装 MetaMask。改成弹出引导，把「装什么、装完干什么」讲清楚。
    if (!window.ethereum) {
      setShowInstallGuide(true);
      return;
    }
    const chainId = await window.ethereum.request({ method: "eth_chainId" });
    if (chainId !== usedChainId) {
      await switchToUsedChain();
    }
    await window.ethereum
      .request({ method: "eth_requestAccounts" })
      .then(() => {
        localStorage.removeItem("walletDisconnected");
        getAddress();
        toggleConnect(true);
        window.location.replace(location.pathname);
      });
  }

  function disconnectWebsite() {
    updateAddress("0x");
    toggleConnect(false);
    localStorage.setItem("walletDisconnected", "true");
    window.location.replace(location.pathname);
  }

  useEffect(() => {
    if (!window.ethereum) return;
    const disconnected = localStorage.getItem("walletDisconnected");
    if (disconnected === "true") return;

    let val = window.ethereum.isConnected();
    if (val) {
      getAddress();
      toggleConnect(val);
    }

    window.ethereum.on("accountsChanged", function (accounts) {
      window.location.replace(location.pathname);
    });

    // 用户在 MetaMask 里切链后必须刷新，否则界面数据仍来自旧链
    window.ethereum.on("chainChanged", function () {
      window.location.reload();
    });
  }, [location.pathname]);

  // 按钮的文字和配色都由 connected 驱动。
  // 旧的 updateButton() 是直接改 DOM：其中 textContent 那部分本来就是多余的
  // （toggleConnect 调度的渲染会覆盖它），只有 classList 真正生效过，
  // 而那只是因为 className 是个静态字符串、React 从不 diff 它。
  return (
    <>
      <button
        ref={connectBtnRef}
        className={`btn ${connected ? "btn--ghost" : "btn--primary"}`}
        onClick={connected ? disconnectWebsite : connectWebsite}
        title={connected ? "点击断开钱包连接" : "连接 MetaMask 钱包"}
      >
        {connected ? "已连接" : "连接钱包"}
      </button>
      {currAddress !== "0x" && (
        <span className="btn btn--ghost btn--sm" title={currAddress}>
          {shortAddress(currAddress)}
        </span>
      )}

      {/* 弹窗自己 createPortal 到 body，所以挂在这里（导航栏内部）不会被
          .navbar 的层叠上下文和 backdrop-filter 困住，见该组件顶部说明。 */}
      {showInstallGuide && (
        <WalletInstallGuide onClose={() => setShowInstallGuide(false)} />
      )}

      {/* 同理，箭头也是 portal 出去的。不跟着 currAddress 一起判「连没连」：
          用不用得着这个提示由首页在**点击那一刻**问钱包决定，这里只管画。 */}
      {connectHint && (
        <ConnectWalletHint
          anchorRef={connectBtnRef}
          onDismiss={onConnectHintDismiss}
        />
      )}
    </>
  );
}

export default FloatingConnect;
