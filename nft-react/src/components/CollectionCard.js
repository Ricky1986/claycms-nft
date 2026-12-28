import { Link } from "react-router-dom";
import { resolveIpfsUrl } from "../utils";

// 一张系列卡片：封面 = 该系列第一件作品的图，缩略图 = 接下来的最多两张，
// 数量显示在缩略图行，地板价 = 系列内最低的挂单价。整卡链接到该系列的详情页。
//
// 从 Collections.js 里搬出来独立成文件：测试页的「热门系列」区块要渲染的是
// 同一种卡片、同一份 groupBySeries 产物。留在原处就得再抄一遍，而两份实现
// 迟早会在「封面取哪张」「地板价怎么算」这些地方悄悄分叉。
function CollectionCard({ series, index }) {
  // 参照站的封面/缩略图各有 art--c1..c4 四套渐变占位底，这里按序号循环取用
  const variant = (index % 4) + 1;
  const cover = series.items[0]?.image;
  const thumbs = series.items.slice(1, 3).map((item) => item.image);

  const prices = series.items
    .map((item) => Number(item.price))
    .filter((n) => !Number.isNaN(n));
  const floor = prices.length ? Math.min(...prices) : null;

  return (
    <Link
      className="collection"
      to={`/collection/${encodeURIComponent(series.name)}`}
    >
      <div className={`collection__main art art--c${variant}`}>
        {cover && (
          <img src={resolveIpfsUrl(cover)} alt="" loading="lazy" />
        )}
      </div>
      <div className="collection__thumbs">
        {thumbs.map((src, i) => (
          <div
            key={i}
            className={`art art--c${variant}${i === 0 ? "b" : "c"}`}
          >
            <img src={resolveIpfsUrl(src)} alt="" loading="lazy" />
          </div>
        ))}
        <div className="collection__count">{series.items.length} 件</div>
      </div>
      <div className="collection__meta">
        <h3 className="collection__name">{series.name}</h3>
        <div className="collection__stats">
          {floor !== null ? (
            <>
              地板价 {String(floor)}{" "}
              <span className="eth">ETH</span>
            </>
          ) : (
            <>{series.items.length} 件作品</>
          )}
        </div>
      </div>
    </Link>
  );
}

export default CollectionCard;
