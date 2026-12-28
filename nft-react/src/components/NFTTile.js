import { Link } from "react-router-dom";
import { resolveIpfsUrl, shortAddress, artVariant } from "../utils";

function NFTTile(data) {
    const newTo = {
        pathname: "/nftPage/" + data.data.tokenId
    }

    const IPFSUrl = resolveIpfsUrl(data.data.image);

    return (
        <Link className="card" to={newTo}>
            {/* .art 必须留在 .card__media 上，且 <img> 必须是它的直接子元素：
                zh-cn.css 把图片做成绝对定位正是为了让它脱离 flex 布局，
                否则它会作为第三个 flex 子项把 .card__tag 挤到右边去。 */}
            <div className={`card__media art ${artVariant(data.data.tokenId)}`}>
                <img src={IPFSUrl} alt={data.data.name} crossOrigin="anonymous" loading="lazy" />
                <span className="card__tag">#{data.data.tokenId}</span>
            </div>
            <div className="card__body">
                {/* 系列是后加的选填元数据，没填就整行不渲染，不留空档 */}
                {data.data.series && (
                    <span className="card__series">{data.data.series}</span>
                )}
                <h3 className="card__title">{data.data.name}</h3>
                <p className="card__desc">{data.data.description}</p>
                <span className="card__creator">持有者 {shortAddress(data.data.owner)}</span>
                <div className="card__foot">
                    <div className="card__price">
                        {data.data.price}{" "}
                        <span className="eth">ETH</span>
                    </div>
                    {/* 不写倒计时：合约里没有拍卖，executeSale 要求 msg.value 与
                        tokenId.price 精确相等，所以"固定价格"是事实而非兜底文案。 */}
                    <span className="card__time">固定价格</span>
                </div>
            </div>
        </Link>
    )
}

export default NFTTile;
