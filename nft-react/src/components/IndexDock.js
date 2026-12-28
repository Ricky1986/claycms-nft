import { useState } from "react";
import NFTIndex from "./NFTIndex";
import NFTIndexReader from "./NFTIndexReader";

// 索引坞：全站悬浮的两个索引入口，挂在 index.js 的路由外面，任何页面都能点。
// 「制作索引」原在探索页的 .page-head__actions，「读取索引」原在导航条里，
// 合到这里之后两者才第一次同时可用——以前想先做一次索引再读回来看一眼，
// 得先待在探索页。
//
// 两个弹窗是这层容器的**兄弟节点**，不是子节点。.index-dock 带 z-index:55，
// 会形成层叠上下文，弹窗塞进去就被困在坞这一层里；等哪天给坞加个毛玻璃
// （backdrop-filter），它还会变成 fixed 后代的包含块，.modal 的 inset:0
// 会按坞的大小而不是视口解析——.navbar 正是踩了这个坑，见 Navbar 顶部。
//
// NFTIndex 自己重新去链上抓实时数据，不接收首页那份快照，
// 所以它能脱离探索页（ExplorerPage）独立存在，也就跟着提到了路由外面。
export default function IndexDock() {
  const [showBuild, setShowBuild] = useState(false);
  const [showRead, setShowRead] = useState(false);

  return (
    <>
      <div className="index-dock" role="group" aria-label="NFT 元信息索引">
        <button
          className="btn btn--outline btn--sm"
          onClick={() => setShowBuild(true)}
        >
          制作索引
        </button>
        <button
          className="btn btn--ghost btn--sm"
          onClick={() => setShowRead(true)}
        >
          读取索引
        </button>
      </div>

      <NFTIndex isOpen={showBuild} onClose={() => setShowBuild(false)} />
      <NFTIndexReader isOpen={showRead} onClose={() => setShowRead(false)} />
    </>
  );
}
