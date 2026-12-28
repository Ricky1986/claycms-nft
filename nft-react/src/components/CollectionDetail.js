import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Navbar from "./Navbar";
import NFTTile from "./NFTTile";
import { loadIndex, describeError } from "../indexStore";
import { groupBySeries } from "../series";
import { resolveIpfsUrl } from "../utils";

// 排序只作用于展示：index.json 本身不排序；价格在快照里是字符串，先 Number() 再比。
const SORTS = [
  { value: "default", label: "默认排序" },
  { value: "price-asc", label: "价格：从低到高" },
  { value: "price-desc", label: "价格：从高到低" },
];

function sortItems(items, sort) {
  const list = [...items];
  if (sort === "price-asc") {
    list.sort((a, b) => Number(a.price) - Number(b.price));
  } else if (sort === "price-desc") {
    list.sort((a, b) => Number(b.price) - Number(a.price));
  }
  return list;
}

// 系列详情页：按 URL 里的系列名，从 index.json 那份快照里找出对应的一组作品。
//
// 数据口径和「系列」列表页共用 groupBySeries，只多一步按名称筛选——
// 所以详情页展示的「这个系列有 N 件」和列表页那张卡片的数量必然一致。
export default function CollectionDetail() {
  const { series: seriesName } = useParams();
  const [view, setView] = useState({ status: "loading" });
  const [sort, setSort] = useState("default");

  useEffect(() => {
    let cancelled = false;
    setView({ status: "loading" });

    loadIndex()
      .then((items) => {
        if (cancelled) return;
        const found = groupBySeries(items).find((s) => s.name === seriesName);
        setView(
          found ? { status: "ready", series: found } : { status: "notFound" }
        );
      })
      .catch((e) => {
        if (cancelled) return;
        setView({ status: "error", message: describeError(e) });
      });

    return () => {
      cancelled = true;
    };
  }, [seriesName]);

  // 组好后就地算统计；价格可能是脏数据，滤掉 NaN 再取极值。
  const raw = view.status === "ready" ? view.series.items : [];
  const prices = raw
    .map((item) => Number(item.price))
    .filter((n) => !Number.isNaN(n));
  const floor = prices.length ? Math.min(...prices) : null;
  const ceiling = prices.length ? Math.max(...prices) : null;
  const holders = new Set(raw.map((item) => item.owner).filter(Boolean)).size;
  const items = sortItems(raw, sort);

  return (
    <div>
      <Navbar />
      <main className="container" style={{ paddingBlock: "40px 0" }}>
        <nav className="crumbs" aria-label="面包屑导航">
          <Link to="/">首页</Link>
          <span className="crumbs__sep">/</span>
          <Link to="/collection">系列</Link>
          <span className="crumbs__sep">/</span>
          <span className="crumbs__current">{seriesName}</span>
        </nav>

        {view.status === "loading" && <div className="state">正在读取系列…</div>}
        {view.status === "error" && (
          <div className="state state--error">读取系列失败：{view.message}</div>
        )}
        {view.status === "notFound" && (
          <div className="state">没有找到系列「{seriesName}」</div>
        )}

        {view.status === "ready" && (
          <>
            <section className="collection-hero">
              <div className="collection-hero__banner">
                {raw[0]?.image && (
                  <img src={resolveIpfsUrl(raw[0].image)} alt="" />
                )}
                <div className="collection-hero__caption">
                  <h1 className="collection-hero__title">
                    {view.series.name}
                  </h1>
                  <div className="collection-hero__meta">
                    <span>{raw.length} 件作品</span>
                    <span className="dot"></span>
                    <span>{holders} 位持有者</span>
                  </div>
                </div>
              </div>
            </section>

            {/* 参照站的四个槽位里，「总交易额 / 最高报价」依赖成交与报价历史，
                本项目的链上只有挂单价，没有这两样；这里换成能诚实算出来的四项。 */}
            <div className="stat-strip">
              <div className="stat-box">
                <span className="stat-box__label">地板价</span>
                <span className="stat-box__value">
                  {floor !== null ? (
                    <>
                      {String(floor)}{" "}
                      <span className="eth">ETH</span>
                    </>
                  ) : (
                    "—"
                  )}
                </span>
              </div>
              <div className="stat-box">
                <span className="stat-box__label">最高挂单价</span>
                <span className="stat-box__value">
                  {ceiling !== null ? (
                    <>
                      {String(ceiling)}{" "}
                      <span className="eth">ETH</span>
                    </>
                  ) : (
                    "—"
                  )}
                </span>
              </div>
              <div className="stat-box">
                <span className="stat-box__label">作品数</span>
                <span className="stat-box__value">{raw.length}</span>
              </div>
              <div className="stat-box">
                <span className="stat-box__label">持有者</span>
                <span className="stat-box__value">{holders}</span>
              </div>
            </div>

            <div className="section__head" style={{ marginTop: 12 }}>
              {/* 只剩一个分组，没必要再摆成标签页，用纯文字标题即可。 */}
              <h2 className="section__label">作品</h2>
              <select
                className="select"
                aria-label="排序"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid">
              {items.map((item) => (
                <NFTTile data={item} key={item.tokenId} />
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
