import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "./Navbar";
import CollectionCard from "./CollectionCard";
import { loadIndex, describeError } from "../indexStore";
import { groupBySeries } from "../series";

export default function Collections() {
  // null = 尚未读取完成；[] = 读取成功但没有 NFT（自然也就没有系列）
  const [series, setSeries] = useState(null);
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    let cancelled = false;

    // 和「市场」读同一份 index.json 快照，不做二次链上抓取：
    // 系列只是这份快照的另一种分组视图，必须和列表描述同一张快照。
    loadIndex()
      .then((items) => {
        if (cancelled) return;
        setSeries(groupBySeries(items));
      })
      .catch((e) => {
        if (cancelled) return;
        setSeries([]);
        setLoadError(describeError(e));
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const isLoading = series === null;
  const isEmpty = !isLoading && !loadError && series.length === 0;

  return (
    <div>
      <Navbar />
      <main className="container" style={{ paddingBlock: "40px 0" }}>
        <nav className="crumbs" aria-label="面包屑导航">
          <Link to="/">首页</Link>
          <span className="crumbs__sep">/</span>
          <span className="crumbs__current">系列</span>
        </nav>

        <div className="page-head">
          <div>
            <h1 className="page-title">系列</h1>
            <p className="page-sub">按系列浏览链上全部作品。</p>
          </div>
        </div>

        {isLoading && <div className="state">正在读取系列…</div>}
        {loadError && (
          <div className="state state--error">读取系列失败：{loadError}</div>
        )}
        {isEmpty && <div className="state">链上还没有 NFT，所以还没有系列</div>}

        {!isLoading && series.length > 0 && (
          <div className="collections">
            {series.map((s, i) => (
              <CollectionCard key={s.name} series={s} index={i} />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
