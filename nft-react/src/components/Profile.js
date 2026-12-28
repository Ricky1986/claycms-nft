import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "./Navbar";
import NFTTile from "./NFTTile";
import { loadIndex, describeError } from "../indexStore";
import { sameAddress } from "../utils";

export default function Profile() {
  // address：null = 还没问过钱包；"" = 问过了，但没有可用地址（未连接/已断开）
  const [address, setAddress] = useState(null);
  // data：null = 还没读索引；[] = 读到了，但一件都不属于这个地址
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);

  // 列表改成读 nft-go2 落盘的 index.json（同「市场」「系列」「作者」那份快照），
  // 不再走合约 getMyNFTs() + 逐个 IPFS 抓元数据那条慢路径。
  //
  // 代价是这份「我的 NFT」也变成了快照：买卖之后要等重新制作索引才会反映出来。
  // 换来的是一页不依赖 RPC 和 IPFS 网关的读取——以前网关抖一下这里就是空白，
  // 而且每个 NFT 都要等一次 IPFS 往返。
  //
  // owner 仍然只有链上才知道，所以钱包还是得连着：索引里没有「我是谁」。
  useEffect(() => {
    let cancelled = false;

    async function load() {
      // 主动断开后 FloatingConnect 会整页重载，这里必须读同一个标记：
      // MetaMask 那边授权还在，eth_accounts 照样回地址，不判的话
      // 刚点了「断开」的人还能看到自己的 NFT。
      if (localStorage.getItem("walletDisconnected") === "true") {
        setAddress("");
        return;
      }
      if (!window.ethereum) {
        setAddress("");
        return;
      }

      // 用 eth_accounts 而不是 getSigner().getAddress()：前者只问已授权的账户，
      // 未连接时回空数组，既不弹窗也不抛。这里也用不上签名——下面读的是索引。
      let accounts = [];
      try {
        accounts = await window.ethereum.request({ method: "eth_accounts" });
      } catch (e) {
        // 钱包不肯回答（比如授权被撤销）等同于没连接。
        // 报「未连接钱包」比抛一个看不懂的钱包错误有用。
        accounts = [];
      }
      if (cancelled) return;

      const addr = accounts[0] ?? "";
      setAddress(addr);
      if (!addr) return;

      const all = await loadIndex();
      if (cancelled) return;
      // 和合约 getMyNFTs() 保持同一口径：owner 或 seller 命中就算「我的」。
      // 本合约里 owner 恒等于市场合约地址（上架后 NFT 就转给了合约），
      // 真正的用户地址只出现在 seller，所以只看 owner 会一件都不剩。
      setData(
        all.filter(
          (item) => sameAddress(item.owner, addr) || sameAddress(item.seller, addr)
        )
      );
    }

    load().catch((e) => {
      if (cancelled) return;
      console.error("读取 NFT 列表失败", e);
      setData([]);
      setLoadError(describeError(e));
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const notConnected = address === "";
  const isLoading = !notConnected && data === null;
  const isEmpty = !notConnected && !isLoading && !loadError && data.length === 0;

  // 价格在索引里是十进制字符串，可能某个条目压根没写（buildNFTIndex 会略过空值），
  // 所以逐项兜底成 0，别让一个缺失的字段把总和变成 NaN。
  const totalPrice = (data ?? []).reduce(
    (sum, item) => sum + (Number(item.price) || 0),
    0
  );

  return (
    <div>
      <Navbar />
      <main className="container" style={{ paddingBlock: "40px 0" }}>
        <nav className="crumbs" aria-label="面包屑导航">
          <Link to="/">首页</Link>
          <span className="crumbs__sep">/</span>
          <span className="crumbs__current">我的 NFT</span>
        </nav>

        <section className="profile-hero">
          <div className="profile-hero__banner"></div>
          <div className="profile-hero__body">
            <div>
              <div className="profile-hero__avatar"></div>
              <h1 className="profile-hero__name">我的 NFT</h1>
              {/* 没有 handle / ENS，只放地址。保持完整不截断，方便复制 */}
              <span className="profile-hero__handle">
                {address || "未连接钱包"}
              </span>
              <div className="profile-hero__stats">
                <div className="profile-hero__stat">
                  <span className="profile-hero__stat-value">
                    {data?.length ?? 0}
                  </span>
                  <span className="profile-hero__stat-label">持有 NFT</span>
                </div>
                <div className="profile-hero__stat">
                  <span className="profile-hero__stat-value">
                    {totalPrice === 0 ? "0" : totalPrice.toPrecision(3)}{" "}
                    <span className="eth">ETH</span>
                  </span>
                  <span className="profile-hero__stat-label">总价值</span>
                </div>
              </div>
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
          {notConnected && (
            <div className="state">连接钱包后显示该地址持有的 NFT</div>
          )}
          {loadError && (
            <div className="state state--error">
              读取 NFT 失败：{loadError}
              <br />
              请确认 nft-go2 已启动（cd nft-go2 && go run .），
              或检查 .env 里的 REACT_APP_BACKEND_SERVER 是否可用。
            </div>
          )}
          {isEmpty && <div className="state">这个地址名下还没有 NFT</div>}

          {!isLoading && data !== null && data.length > 0 && (
            <div className="grid">
              {data.map((value, index) => {
                return (
                  <NFTTile data={value} key={value.tokenId ?? index}></NFTTile>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
