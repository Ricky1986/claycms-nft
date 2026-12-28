import { Link } from "react-router-dom";
import Navbar from "./Navbar";
import SellNFT from "./SellNFT";
import NFTTile from "./NFTTile";
import { useEffect, useState } from "react";
import { loadIndex, describeError } from "../indexStore";
import { probeWalletAddress } from "../useWalletAccount";

export default function ExplorerPage() {
  // null = 尚未读取完成；[] = 读取成功但没有 NFT
  const [data, updateData] = useState(null);
  const [loadError, updateLoadError] = useState(null);
  const [showSellModal, setShowSellModal] = useState(false);
  // 未连接钱包时点了上架入口 → 弹箭头提示（箭头由导航栏里的连接按钮画）。
  // 和首页那个 showConnectHint 是同一个东西，理由见 openSellModal。
  const [showConnectHint, setShowConnectHint] = useState(false);

  // 读取 NFT 列表：不再逐个去 IPFS 抓元数据，而是读 nft-go2 落盘的 index.json。
  // 那是「制作索引」存下来的全站快照，字段和以前链上抓回来的一致。
  async function fetchNFTs() {
    return loadIndex();
  }

  async function loadNFTs() {
    try {
      updateData(await fetchNFTs());
      updateLoadError(null);
    } catch (e) {
      // 不静默回退到示例数据：那样会把真实故障伪装成「一切正常」，
      // 用户看到的是假 NFT，却不知道链上读取已经挂了
      console.error("读取 NFT 列表失败", e);
      updateData([]);
      updateLoadError(describeError(e));
    }
  }

  useEffect(() => {
    loadNFTs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isLoading = data === null;
  const isEmpty = !isLoading && !loadError && data.length === 0;

  // 没连钱包就只弹提示、不开弹窗：SellNFT 从选图片上传那一步起就要走 window.ethereum，
  // 没连接的人开出来的是一个注定走不到头的表单（点「上架」会撞上 TypeError，
  // 被 catch 成一句 "Upload error"）。指一下右上角比开一扇假门有用。
  //
  // 和首页的 openSellModal 是同一条口径，没抽成一个 hook 是因为它只做两件事：
  // 问一次钱包、按结果设一个本页自己的 state。真要共用，得把「提示开没开」
  // 也提上去，反倒多一层。
  //
  // 在**点击的那一刻**问钱包，而不是渲染时读一个「连没连」的状态：渲染时那份
  // 状态是挂载那一刻问出来的，钱包扩展晚一拍注入、或者网站在另一个标签页里被
  // 授权过，都会让它和点击时的真实情况对不上。口径（含「主动断开过」那条）
  // 统一在 probeWalletAddress 里，不在这里重写。
  async function openSellModal() {
    const address = await probeWalletAddress();
    if (!address) {
      setShowConnectHint(true);
      return;
    }
    setShowSellModal(true);
  }

  return (
    <div>
      <Navbar
        connectHint={showConnectHint}
        onConnectHintDismiss={() => setShowConnectHint(false)}
      />
      <main className="container">
        <section style={{ paddingBlock: "40px 0" }}>
          <nav className="crumbs" aria-label="面包屑导航">
            <Link to="/">首页</Link>
            <span className="crumbs__sep">/</span>
            <span className="crumbs__current">探索</span>
          </nav>
          <div className="page-head">
            <div>
              <h1 className="page-title">探索 NFT</h1>
              <p className="page-sub">浏览链上全部在售作品。</p>
            </div>
            <div className="page-head__actions">
              <button
                type="button"
                className="btn btn--primary"
                onClick={openSellModal}
              >
                + 上架我的 NFT
              </button>
            </div>
          </div>
        </section>

        <section style={{ paddingBlock: "32px 0" }}>
          <div className="toolbar">
            <span className="toolbar__count">
              共 <strong>{data?.length ?? 0}</strong> 个结果
            </span>
          </div>

          {/* 状态提示放在 .grid 外面：.grid 是四列网格，放进去只会占掉其中一格 */}
          {isLoading && <div className="state">正在读取 NFT…</div>}
          {loadError && (
            <div className="state state--error">
              读取 NFT 失败：{loadError}
              <br />
              请确认 nft-go2 已启动（cd nft-go2 && go run .），
              或检查 .env 里的 REACT_APP_BACKEND_SERVER 是否可用。
            </div>
          )}
          {isEmpty && (
            <div className="state">
              这条链上还没有 NFT，点「+ 上架我的 NFT」铸造第一个吧
            </div>
          )}

          {!isLoading && data.length > 0 && (
            <div className="grid">
              {data.map((value, index) => {
                return <NFTTile data={value} key={index}></NFTTile>;
              })}
            </div>
          )}
        </section>
      </main>

      <SellNFT
        isOpen={showSellModal}
        onClose={() => setShowSellModal(false)}
        onListed={loadNFTs}
      />
    </div>
  );
}
