import Navbar from "./Navbar";
import { Link, useParams } from "react-router-dom";
import MarketplaceJSON from "../Marketplace.json";
import { useEffect, useState } from "react";
import { shortAddress, sameAddress, resolveIpfsUrl } from "../utils";
import { loadIndex, describeError } from "../indexStore";
import { useWalletAccount } from "../useWalletAccount";
import { mockNFTs } from "../mockNFTs";

// 作品详情页。
//
// 数据来自 nft-go2 落盘的 index.json——和「市场」「系列」「作者」「我的」
// 是同一份快照，不再自己去链上抓。这里原来是全站唯一一处直读链上元数据的
// 地方，代价是这个页面必须有一个能签名的钱包才打得开：provider 建成
// Web3Provider(window.ethereum)，浏览器没装 MetaMask 时 ethers 在构造函数里
// 就抛 "missing provider"，后续的赋值一句都执行不到，页面渲染出来是空标题、
// 裂图、价格只剩一个 ETH，而且不报任何错。详情页只是展示，不该要求一个钱包。
//
// 换来的代价和 Profile 一样是「快照」：改价、成交之后要等重新制作索引才会
// 反映到这一页。真正离不开钱包的只剩「立即购买」——executeSale 要签名，
// 那一处照旧连链。
export default function NFTPage() {
  const { tokenId } = useParams();

  // 读取结果。loading 既是初始态，也是切换作品时的过渡态。
  const [view, setView] = useState({ status: "loading" });
  const [message, updateMessage] = useState("");

  // 大图的加载态记的是「这个状态属于哪个图片地址」，不是单独一个标志位。
  // 在 /nftPage/mock-0 和 /nftPage/mock-4 之间跳转时，两件作品用的是同一张图
  // （本地资产，路径完全相同），<img> 的 src 没变，浏览器不会再发一次 load——
  // 只重置标志位的话，图早就画出来了，上面却会一直转圈。
  const [imageState, updateImageState] = useState({ src: null, status: "loading" });

  // 钱包地址。和导航栏的「我的」共用同一个 hook：没装钱包、没连接、主动
  // 断开过，一律回 ""。
  //
  // 以前这个地址来自 signer.getAddress()，能拿到地址就等于钱包一定连着，
  // 所以「未连接」这个状态在本页根本不存在，购买按钮不用判。现在读取不碰
  // 钱包了，它才第一次出现，下面得自己判。
  const currAddress = useWalletAccount();

  useEffect(() => {
    let cancelled = false;
    // 切作品时先把上一件的状态清掉，否则会短暂显示着旧作品的价格和图片
    setView({ status: "loading" });
    updateMessage("");
    updateImageState({ src: null, status: "loading" });

    async function load() {
      // mock 作品不在索引里——index.json 只收链上抓到的那批，这几件是本地的
      if (typeof tokenId === "string" && tokenId.startsWith("mock-")) {
        return mockNFTs.find((n) => String(n.tokenId) === tokenId) ?? null;
      }
      const items = await loadIndex();
      // 索引里的 tokenId 是数字（链上 toNumber 而来），URL 里的是字符串
      return items.find((i) => String(i.tokenId) === tokenId) ?? null;
    }

    load()
      .then((item) => {
        if (cancelled) return;
        setView(item ? { status: "ready", item } : { status: "notFound" });
      })
      .catch((e) => {
        if (cancelled) return;
        // 和别的页面共用同一套错误翻译：服务没开时提示「确认 nft-go2 已启动」
        setView({ status: "error", message: describeError(e) });
      });

    // 切作品时上一个请求可能还在飞，回来会覆盖掉新的那一份
    return () => {
      cancelled = true;
    };
  }, [tokenId]);

  const data = view.status === "ready" ? view.item : {};
  // 图片地址过一遍 resolveIpfsUrl：旧索引里可能还存着 Pinata 的绝对地址，
  // 不换指就会绕过 Go 的 /ipfs/ 缓存。mock 那几件的 image 是构建期生成的
  // 相对路径（/static/media/…），resolveIpfsUrl 对相对路径原样返回。
  const image = resolveIpfsUrl(data.image);
  const imageStatus =
    imageState.src === image ? imageState.status : "loading";

  // 卖家本人不该看到「立即购买」。没连接（currAddress 为空）时也不显示：
  // 以前能走到这一步就说明钱包连着，现在点了只会弹一个 missing provider。
  const isMine =
    !!currAddress &&
    (sameAddress(data.owner, currAddress) ||
      sameAddress(data.seller, currAddress));

  async function buyNFT(tokenId) {
    try {
      // Mock NFT — simulate purchase
      if (typeof tokenId === "string" && tokenId.startsWith("mock-")) {
        updateMessage("Simulating purchase...");
        setTimeout(() => {
          alert("🎉 Mock purchase successful! This is a simulated transaction — no real ETH was spent.");
          updateMessage("");
        }, 1500);
        return;
      }

      const ethers = require("ethers");
      //After adding your Hardhat network to your metamask, this code will get providers and signers
      const provider = new ethers.providers.Web3Provider(window.ethereum);
      const signer = provider.getSigner();

      //Pull the deployed contract instance
      let contract = new ethers.Contract(MarketplaceJSON.address, MarketplaceJSON.abi, signer);
      // 价格用的是索引里那份快照。它本身也是从链上取的（见 fetchNFTs.js），
      // 只是可能已经旧了：executeSale 要求 msg.value 精确等于链上当前的
      // token.price，卖家在制作索引之后改过价的话，这笔交易会 revert。
      // 没有在点击时再读一次链上价格——那正是这次要去掉的依赖。
      const salePrice = ethers.utils.parseUnits(data.price, 'ether')
      updateMessage("Buying the NFT... Please Wait (Upto 5 mins)")
      //run the executeSale function
      let transaction = await contract.executeSale(tokenId, { value: salePrice });
      await transaction.wait();

      alert('You successfully bought the NFT!');
      updateMessage("");
    }
    catch (e) {
      alert("Purchase failed: " + e)
    }
  }

  return (
    <div>
      <Navbar></Navbar>
      <main className="container" style={{ paddingBlock: "40px 0" }}>
        <nav className="crumbs" aria-label="面包屑导航">
          <Link to="/">首页</Link>
          <span className="crumbs__sep">/</span>
          <Link to="/">市场</Link>
          <span className="crumbs__sep">/</span>
          <span className="crumbs__current">#{tokenId}</span>
        </nav>

        {view.status === "loading" && <div className="state">正在读取作品…</div>}
        {view.status === "notFound" && (
          <div className="state">
            没有找到作品 #{tokenId}
            <br />
            {/* loadIndex 默认滤掉标了 is_deleted 的条目，所以链上还在但已下架的
                作品，直接输地址访问也会走到这里。 */}
            它可能已经下架，或者索引还没有制作过。
          </div>
        )}
        {view.status === "error" && (
          <div className="state state--error">
            读取作品失败：{view.message}
            <br />
            请确认 nft-go2 已启动（cd nft-go2 && go run .），
            或检查 .env 里的 REACT_APP_BACKEND_SERVER 是否可用。
          </div>
        )}

        {view.status === "ready" && (
          <section className="item">
            <div className="item__media">
              <div className="item__art">
                <img
                  src={image}
                  alt={data.name}
                  onLoad={() => updateImageState({ src: image, status: "loaded" })}
                  onError={() => updateImageState({ src: image, status: "error" })}
                />
                {/* 指示器放在 <img> 之后：两者都是绝对定位，
                    同级同层的定位元素按 DOM 顺序决定谁在上面。 */}
                {imageStatus === "loading" && !!image && (
                  <div className="item__art-loader" role="status" aria-label="作品图片加载中">
                    <span className="item__art-loader__ring" aria-hidden="true"></span>
                  </div>
                )}
                {/* 失败时不撤指示器就成了一直转的圈，看着像卡死。 */}
                {imageStatus === "error" && (
                  <div className="item__art-loader">
                    <p className="item__art-loader__error">图片加载失败</p>
                  </div>
                )}
                {/* 索引里没写 image 的条目：<img> 不会发请求，也就永远等不到
                    onLoad，一直转圈。以前图是「还没到」，现在它只是「没有」。 */}
                {!image && (
                  <div className="item__art-loader">
                    <p className="item__art-loader__error">暂无图片</p>
                  </div>
                )}
              </div>
            </div>

            <div className="item__details">
              <div className="item__eyebrow">
                {/* 复用系列页的 .item__collection-link 配色，但这里是 <span>：
                    本项目没有系列页，做成链接点了也没地方去。没填系列就不占位。 */}
                {data.series && (
                  <span className="item__collection-link">{data.series}</span>
                )}
                <span className="chip">#{tokenId}</span>
              </div>
              <h1 className="item__title">{data.name}</h1>
              <div className="item__owner">
                <span className="avatar avatar--sm">
                  {(data.owner || "0x").slice(2, 4).toUpperCase()}
                </span>
                <span>持有者 <strong>{shortAddress(data.owner)}</strong></span>
              </div>

              <div className="price-panel">
                <div className="price-panel__head">
                  <span className="price-panel__label">当前价格</span>
                </div>
                <div className="price-panel__price">
                  {data.price}{" "}
                  <span className="eth">ETH</span>
                </div>
                <div className="price-panel__actions">
                  {isMine && <div className="state">你是这个 NFT 的持有者</div>}
                  {!isMine && currAddress && (
                    <button className="btn btn--primary btn--lg" onClick={() => buyNFT(tokenId)}>立即购买</button>
                  )}
                  {!isMine && !currAddress && (
                    <div className="state">连接钱包后可以购买</div>
                  )}
                </div>
                <div className="price-panel__foot">
                  <span>卖家</span>
                  <strong>{shortAddress(data.seller)}</strong>
                </div>
                {message && (
                  <div className="price-panel__foot">
                    <span>{message}</span>
                  </div>
                )}
              </div>

              <div className="item-block">
                <h2 className="item-block__title">描述</h2>
                <p className="item-block__text">{data.description}</p>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  )
}
