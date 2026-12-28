import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "./Navbar";
import { loadIndex, describeError } from "../indexStore";
import { groupByCreator, creatorInitials, UNKNOWN_CREATOR } from "../creators";
import { shortAddress } from "../utils";

// 参照站的筛选器是「近 30 天 / 近 7 天 / 全部时间」，那需要成交时间线，
// 本项目链上没有。所以这里不做假的周期筛选，改成真的排序——
// 和系列详情页把排序下拉做成真的、而不是照抄一个摆设，是同一个取舍。
const SORTS = [
  { value: "works", label: "作品数：从多到少" },
  { value: "floor-asc", label: "地板价：从低到高" },
  { value: "floor-desc", label: "地板价：从高到低" },
];

// 没有挂单价的作者排在最后，而不是当成 0 冒到最前面。
// 返回值只参与比较，不参与展示。
function sortCreators(creators, sort) {
  const list = [...creators];
  if (sort === "floor-asc") {
    list.sort((a, b) => (a.floor ?? Infinity) - (b.floor ?? Infinity));
  } else if (sort === "floor-desc") {
    list.sort((a, b) => (b.floor ?? -Infinity) - (a.floor ?? -Infinity));
  }
  return list;
}

// 价格可能为 null（这位作者名下一件带价的都没有），统一样式下显示破折号。
function Price({ value }) {
  if (value === null) return <>—</>;
  return (
    <>
      {String(value)}{" "}
      <span className="eth">ETH</span>
    </>
  );
}

export default function Creators() {
  // null = 尚未读取完成；[] = 读取成功但没有 NFT（自然也就没有作者）
  const [creators, setCreators] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [sort, setSort] = useState("works");

  useEffect(() => {
    let cancelled = false;

    // 和市场、系列读同一份 index.json 快照：作者只是这份快照的另一种
    // 分组视图，分头去链上各抓一次只会得到互相对不上的三份数字。
    loadIndex()
      .then((items) => {
        if (cancelled) return;
        setCreators(groupByCreator(items));
      })
      .catch((e) => {
        if (cancelled) return;
        setCreators([]);
        setLoadError(describeError(e));
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const isLoading = creators === null;
  const isEmpty = !isLoading && !loadError && creators.length === 0;
  const rows = sortCreators(creators ?? [], sort);

  return (
    <div>
      <Navbar />
      <main className="container" style={{ paddingBlock: "40px 0" }}>
        <nav className="crumbs" aria-label="面包屑导航">
          <Link to="/">首页</Link>
          <span className="crumbs__sep">/</span>
          <span className="crumbs__current">作者</span>
        </nav>

        <div className="page-head">
          <div>
            <h1 className="page-title">作者</h1>
            <p className="page-sub">按作品数排名。</p>
          </div>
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

        {isLoading && <div className="state">正在读取作者…</div>}
        {loadError && (
          <div className="state state--error">读取作者失败：{loadError}</div>
        )}
        {isEmpty && <div className="state">链上还没有 NFT，所以还没有作者</div>}

        {!isLoading && rows.length > 0 && (
          <>
            {/* 参照站按 30 日交易额排名，那需要成交与报价历史，本项目链上
                只有挂单价。所以「交易额」「7 日涨跌」两列换成了能诚实算出来的
                「最高挂单价」「持有者」，列数比参照站少一列。 */}
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>作者</th>
                    <th>作品数</th>
                    <th>地板价</th>
                    <th>最高挂单价</th>
                    <th>持有者</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((creator, i) => (
                    <tr key={creator.address}>
                      <td>
                        <span
                          className={`table__num${
                            i < 3 ? " table__num--top" : ""
                          }`}
                        >
                          {i + 1}
                        </span>
                      </td>
                      <td>
                        <div className="table__cell-main">
                          {/* 头像底色只有 avatar--p1..p4 这几种，按行号循环取用 */}
                          <span className={`avatar avatar--p${(i % 4) + 1}`}>
                            {creatorInitials(creator.address)}
                          </span>
                          <div>
                            <div className="table__name">
                              {creator.address === UNKNOWN_CREATOR
                                ? UNKNOWN_CREATOR
                                : shortAddress(creator.address)}
                            </div>
                            <div className="table__sub">
                              {creator.seriesLabel}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>{creator.count}</td>
                      <td>
                        <Price value={creator.floor} />
                      </td>
                      <td>
                        <Price value={creator.ceiling} />
                      </td>
                      <td>{creator.holders}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* 参照站底部有分页，那是给 8 行静态假数据配的。这里一行就是一
                个真实作者，有几行渲染几行，做一个点不动的分页只会误导。 */}
          </>
        )}
      </main>
    </div>
  );
}
