import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "./Navbar";
import CollectionCard from "./CollectionCard";
import NFTTile from "./NFTTile";
import SellNFT from "./SellNFT";
import { loadIndex, describeError } from "../indexStore";
import { groupBySeries } from "../series";
import { groupByCreator, creatorInitials, UNKNOWN_CREATOR } from "../creators";
import { probeWalletAddress } from "../useWalletAccount";
import { resolveIpfsUrl, shortAddress } from "../utils";

// ==========================================================================
// 首页
// --------------------------------------------------------------------------
// 参照站 nft-zh-site/index.html 的 1:1 样式对照页，数据换成 index.json 里的
// 真实内容。设计体系（nebula.css/pages.css/zh-cn.css）早就逐字移植过来了，
// 但首页的 .hero / .ticker / .cta 三块此前在本项目里一处都没用过，
// 这个页面就是把它们用起来，顺带验证真实数据撑不撑得住这套样式。
// （.footer 原来也只有这里用，现已提到 index.js 当全站页脚，本页不再渲染。）
//
// 一个贯穿全页的取舍：**静态营销位能换成真实数据就换，换不掉的不编**。
// 参照站首屏写着「交易额 $2.4B」「128K 收藏者」，本项目的链上只有挂单价、
// 没有成交历史，这些数字一个都算不出来。所以统计格换成了真能算出来的三个
// （作品数 / 系列数 / 挂单总额），而不是照抄一组和实际数据无关的假数字。
// 同样的理由见下面 CTA 和「当前出价」两处的注释。
// ==========================================================================

const SERIES_SHOWN = 4; // 参照站首页「热门系列」是 4 张
const CREATORS_SHOWN = 4; // 参照站首页「顶级创作者」是 4 位
const CARDS_PER_PAGE = 8; // 「加载更多」每次追加一屏，和参照站首页一屏 8 张对齐

// price 在索引里是字符串（不是数字），也可能是脏数据。全站口径统一：
// 先 Number() 再滤掉 NaN，算不出来的当没有价，而不是当 0。
function pricesOf(items) {
  const list = Array.isArray(items) ? items : [];
  return list.map((item) => Number(item?.price)).filter((n) => !Number.isNaN(n));
}

function totalOf(items) {
  return pricesOf(items).reduce((sum, n) => sum + n, 0);
}

// ==========================================================================
// 首屏
// ==========================================================================

// 精选作品：取第一件带 series 的。早期那两条没有系列的测试数据名字就叫
// "asd"，拿来当门面没有意义；一件都没有系列时才退回第一件。
function pickFeatured(items) {
  return items.find((item) => item?.series) ?? items[0] ?? null;
}

function Hero({ items, groupCount, isLoading, onSell }) {
  const featured = pickFeatured(items);

  // 挂单总额是把字符串价格累加出来的，浮点会飘：44 × 0.01 在 JS 里得到的是
  // 0.44000000000000006。显示前收敛到两位，否则统计格上就是这么一串。
  const total = totalOf(items).toFixed(2);

  // 读取中显示破折号，而不是先亮一个 0 再跳成真实值
  const stat = (value) => (isLoading ? "—" : value);

  return (
    <section className="hero container">
      <div className="hero__content">
        <h1 className="hero__title">
          发现并收藏
          <span className="gradient-text">非凡的</span>
          数字艺术
        </h1>
        <p className="hero__subtitle">
          浏览、购买并上架链上数字艺术品。
        </p>
        <div className="hero__cta">
          <Link className="btn btn--primary btn--lg" to="/explorer">
            探索市场
            <svg
              viewBox="0 0 24 24"
              fill="none"
              width="18"
              height="18"
              aria-hidden="true"
            >
              <path
                d="M5 12h14M13 6l6 6-6 6"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </Link>
          {/* 和探索页首屏那个按钮一致：直接开上架弹窗，不再跳去 /profile
              （个人中心仍在导航栏里，只是首屏这个入口就近解决） */}
          <button
            type="button"
            className="btn btn--outline btn--lg"
            onClick={onSell}
          >
            上架作品
          </button>
        </div>

        <div className="hero__stats">
          <div className="stat">
            <span className="stat__value">{stat(items.length)}</span>
            <span className="stat__label">作品总数</span>
          </div>
          <div className="stat">
            <span className="stat__value">{stat(groupCount)}</span>
            <span className="stat__label">系列</span>
          </div>
          <div className="stat">
            {/* 单位单独拿出来跟着数字缩小；读取中整格是「—」，不该拖一个 ETH */}
            <span className="stat__value">
              {stat(total)}
              {!isLoading && <>{" "}<span className="eth">ETH</span></>}
            </span>
            <span className="stat__label">挂单总额</span>
          </div>
        </div>
      </div>

      {/* 一件作品都没有（读取中/出错/链上为空）时整个右栏不渲染，
          .hero 的两列网格会留出空列，好过摆一张空卡片 */}
      <div className="hero__visual">
        {featured && (
          <div className="feature-card">
            <div className="feature-card__media art art--hero">
              <img
                src={resolveIpfsUrl(featured.image)}
                alt={featured.name}
                loading="lazy"
              />
              {/* 合约里没有拍卖：executeSale 要求 msg.value 与 price 精确
                  相等，所以「正在拍卖」和倒计时都是假的（NFTTile 已就同
                  一件事做过同样的取舍），这里显示真实的挂单状态和编号 */}
              <span className="art__badge">在售</span>
              <div className="art__time">#{featured.tokenId}</div>
            </div>
            <div className="feature-card__body">
              <div className="feature-card__title-row">
                <h3 className="feature-card__title">{featured.name}</h3>
                {/* 参照站这里是「1 of 1」，本项目的合约没有版数概念，
                    换成真实存在的系列名 */}
                {featured.series && (
                  <span className="chip">{featured.series}</span>
                )}
              </div>
              <div className="feature-card__owner">
                <span className="avatar avatar--sm">
                  {creatorInitials(featured.seller)}
                </span>
                <span>
                  创作者 <strong>{shortAddress(featured.seller)}</strong>
                </span>
              </div>
              <div className="feature-card__foot">
                <div>
                  {/* 参照站写的是「当前出价」，但链上没有出价这回事，
                      这个数字就是挂单价本身 */}
                  <span className="feature-card__label">挂单价格</span>
                  <div className="feature-card__price">
                    {String(featured.price)}{" "}
                    <span className="eth">ETH</span>
                  </div>
                </div>
                <Link
                  className="btn btn--primary btn--sm"
                  to={`/nftPage/${featured.tokenId}`}
                >
                  购买
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

// ==========================================================================
// 滚动标签
// ==========================================================================

// 参照站写死了六个品类词并重复两遍，为的是让 .ticker__track 的位移看起来
// 无缝。这里换成真实的系列名，同样重复两遍——只有一组的话滚到末尾会露白。
function Ticker({ names }) {
  return (
    <section className="ticker" aria-hidden="true">
      <div className="ticker__track">
        {[...names, ...names].map((name, i) => (
          <span key={i}>◆ {name}</span>
        ))}
      </div>
    </section>
  );
}

// ==========================================================================
// 探索 NFT：按系列筛选 + 分批展开
// ==========================================================================

// 参照站这两个控件（tab、加载更多）都是纯摆设。本项目不做点了没反应的
// 控件——Creators.js 拒绝照抄假的周期筛选、拒绝做点不动的分页，是同一条
// 取舍——所以两个都做成真的。
function ExploreGrid({ groups, items }) {
  const [active, setActive] = useState("all");
  const [visibleCount, setVisibleCount] = useState(CARDS_PER_PAGE);

  // 从分组结果里反查作品，而不是再写一遍 series.js 里「空 series 归未分类」
  // 那段判断。两处判断迟早会对不上，到那时「未分类」这个 tab 就会筛不出东西。
  const filtered = useMemo(() => {
    if (active === "all") return items;
    return groups.find((g) => g.name === active)?.items ?? [];
  }, [active, groups, items]);

  const shown = filtered.slice(0, visibleCount);

  // 切 tab 时把进度重置回一屏。不重置的话，从 44 件的「全部」切到 8 件的
  // 系列会直接显示满屏，看起来像筛选根本没生效。
  function select(name) {
    setActive(name);
    setVisibleCount(CARDS_PER_PAGE);
  }

  return (
    <section className="section container">
      <div className="section__head">
        <div>
          <h2 className="section__title">探索 NFT</h2>
          <p className="section__subtitle">按系列筛选链上全部在售作品</p>
        </div>
        <div className="tabs" role="tablist">
          <button
            className={`tab${active === "all" ? " is-active" : ""}`}
            type="button"
            onClick={() => select("all")}
          >
            全部
          </button>
          {groups.map((group) => (
            <button
              key={group.name}
              className={`tab${active === group.name ? " is-active" : ""}`}
              type="button"
              onClick={() => select(group.name)}
            >
              {group.name}
            </button>
          ))}
        </div>
      </div>

      <div className="grid">
        {shown.map((item, i) => (
          <NFTTile key={item.tokenId ?? i} data={item} />
        ))}
      </div>

      {/* 只有确实还有没显示的作品时才渲染，不摆一个点不动的按钮 */}
      {visibleCount < filtered.length && (
        <div className="section__foot">
          <button
            className="btn btn--outline"
            type="button"
            onClick={() => setVisibleCount((n) => n + CARDS_PER_PAGE)}
          >
            加载更多
          </button>
        </div>
      )}
    </section>
  );
}

// ==========================================================================
// 首页
// ==========================================================================

export default function HomePage() {
  // null = 尚未读取完成；[] = 读取成功但没有 NFT
  const [items, setItems] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [showSellModal, setShowSellModal] = useState(false);
  // 未连接钱包时点了上架入口 → 弹箭头提示（箭头由导航栏里的连接按钮画）。
  //
  // 这里没有「连上之后自动收掉它」的副作用：连接成功走的是整页重载
  // （FloatingConnect 的 connectWebsite 里那次 window.location.replace），
  // 重载之后这个状态本来就是初始值。其间用户随手点一下屏幕也会收掉它。
  const [showConnectHint, setShowConnectHint] = useState(false);

  // 和「市场」「系列」「作者」读同一份 index.json 快照。分头去链上各抓一次
  // 只会得到互相对不上的几份数字。
  //
  // 首次挂载和「上架成功」走的是同一个函数：首屏统计格、热门系列、作品网格
  // 全都从 items 派生，上架后不重读的话，刚铸造的作品要手动刷新才出现。
  //
  // isCancelled 是给挂载那次用的——组件卸载后别再 setState。上架刷新那次
  // 传默认值（不取消），因为那时组件必然还在。
  const loadNFTs = useCallback(async (isCancelled = () => false) => {
    try {
      const data = await loadIndex();
      if (isCancelled()) return;
      setItems(data);
      setLoadError(null);
    } catch (e) {
      if (isCancelled()) return;
      setItems([]);
      setLoadError(describeError(e));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    loadNFTs(() => cancelled);

    return () => {
      cancelled = true;
    };
  }, [loadNFTs]);

  const isLoading = items === null;

  // 分组只在这一层算一次，往下传结果：首屏统计格要系列数，ticker 要系列名，
  // 「热门系列」和筛选 tab 要完整分组。各区块自己再算一遍就会是四份口径。
  const groups = useMemo(() => groupBySeries(items ?? []), [items]);

  const topSeries = groups.slice(0, SERIES_SHOWN);
  const topCreators = useMemo(
    () => groupByCreator(items ?? []).slice(0, CREATORS_SHOWN),
    [items]
  );

  const isEmpty = !isLoading && !loadError && items.length === 0;
  const hasData = !isLoading && !loadError && items.length > 0;

  // 两个上架入口（首屏的「上架作品」和底部 CTA 的「立即开始」）共用这一个门。
  //
  // 没连钱包就只弹提示、不开弹窗：SellNFT 从选图片上传那一步起就要走 window.ethereum，
  // 没连接的人开出来的是一个注定走不到头的表单（点「上架」会撞上 TypeError，
  // 被 catch 成一句 "Upload error"）。指一下右上角比开一扇假门有用。
  //
  // 在**点击的那一刻**问钱包，而不是渲染时读一个「连没连」的状态：和
  // FloatingConnect / useConnectWallet 里「装没装 MetaMask 只在点击时判一次」
  // 是同一条理由——渲染时那份状态是挂载那一刻问出来的，钱包扩展晚一拍注入、
  // 或者网站在另一个标签页里被授权过，都会让它和点击时的真实情况对不上。
  // 口径（含「主动断开过」那条）统一在 probeWalletAddress 里，不在这里重写。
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

      <main>
        <Hero
          items={items ?? []}
          groupCount={groups.length}
          isLoading={isLoading}
          onSell={openSellModal}
        />

        {groups.length > 0 && <Ticker names={groups.map((g) => g.name)} />}

        {isLoading && (
          <section className="section container">
            <div className="state">正在读取索引…</div>
          </section>
        )}

        {loadError && (
          <section className="section container">
            <div className="state state--error">
              读取索引失败：{loadError}
              <br />
              索引不存在时会自动从链上制作；失败请检查 RPC 配置或稍后重试。
            </div>
          </section>
        )}

        {isEmpty && (
          <section className="section container">
            <div className="state">
              链上还没有 NFT，先去「市场」上架第一个吧
            </div>
          </section>
        )}

        {hasData && (
          <>
            <section className="section container">
              <div className="section__head">
                <div>
                  <h2 className="section__title">热门系列</h2>
                  {/* 参照站按 7 日交易额排名，那需要成交历史。本项目的
                      groupBySeries 是按作品数排的，副标题就照实写 */}
                  <p className="section__subtitle">按作品数排名的系列</p>
                </div>
                <Link className="link" to="/collection">
                  查看全部 →
                </Link>
              </div>

              <div className="collections">
                {topSeries.map((series, i) => (
                  <CollectionCard key={series.name} series={series} index={i} />
                ))}
              </div>
            </section>

            <ExploreGrid groups={groups} items={items} />

            <section className="section container">
              <div className="section__head">
                <div>
                  <h2 className="section__title">顶级创作者</h2>
                  <p className="section__subtitle">
                    按作品数排名
                  </p>
                </div>
                <Link className="link" to="/creators">
                  查看榜单 →
                </Link>
              </div>

              <div className="creators">
                {topCreators.map((creator, i) => (
                  <article className="creator" key={creator.address}>
                    <span className="creator__rank">{i + 1}</span>
                    {/* 头像底色只有 avatar--p1..p4 这几种，按序号循环取用 */}
                    <span
                      className={`avatar avatar--lg avatar--p${(i % 4) + 1}`}
                    >
                      {creatorInitials(creator.address)}
                    </span>
                    <div className="creator__info">
                      <h3 className="creator__name">
                        {creator.address === UNKNOWN_CREATOR
                          ? UNKNOWN_CREATOR
                          : shortAddress(creator.address)}
                      </h3>
                      {/* 参照站这里是「销售额 Ξ 128.4K」，本项目没有成交额，
                          换成真算得出来的作品数与地板价 */}
                      <span className="creator__sales">
                        {creator.count} 件作品
                        {creator.floor !== null && (
                          <>
                            {" · 地板价 "}
                            {/* 这一行整体是灰色的说明文字，单位只要跟着缩小，
                                不要 .eth 那身紫色强调 */}
                            {String(creator.floor)}{" "}
                            <span className="eth eth--plain">ETH</span>
                          </>
                        )}
                      </span>
                    </div>
                    {/* 参照站每行还有一个「关注」按钮。本站没有账号体系，
                        关注了也存不下来，所以不渲染这个按钮 */}
                  </article>
                ))}
              </div>
            </section>
          </>
        )}

        <section className="container">
          <div className="cta">
            <div className="cta__glow"></div>
            <h2 className="cta__title">
              今天上架你的
              <br />
              第一件作品
            </h2>
            {/* 参照站写的是「首次发售免 Gas 费」。本项目铸造和挂单都要付
                gas（见 README 的部署说明），照抄就是把一句假话放到首页上 */}
            <p className="cta__subtitle">
              铸造后即可在市场挂单出售。铸造与挂单需要支付 gas。
            </p>
            <button
              type="button"
              className="btn btn--light btn--lg"
              onClick={openSellModal}
            >
              立即开始
            </button>
          </div>
        </section>
      </main>

      <SellNFT
        isOpen={showSellModal}
        onClose={() => setShowSellModal(false)}
        onListed={() => loadNFTs()}
      />
    </div>
  );
}
