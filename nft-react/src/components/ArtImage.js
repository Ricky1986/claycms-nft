import { useState } from "react";

// 带「加载中」指示器的图片：<img> 真正画出来之前，在槽位里叠一个转圈指示器。
//
// <img> 必须是槽位（.art / .card__media / .collection__main）的直接子元素——
// zh-cn.css 里 .art > img 的绝对定位、悬停放大、过渡都靠这个直接子级关系
// （见 NFTTile.js 的注释）。所以指示器用 Fragment 作为 <img> 的同级兄弟，
// 而不是再包一层 <span>，否则会破坏直接子级、把图片挤成第三个 flex 子项。
//
// 与 NFTpage.js 里手写的 imageStatus 是同一套取舍，区别是那套内联、只服务
// 详情页大图；这里抽成组件给首页的精选图 / 系列卡 / 作品卡共用，免得三处
// 各写一份、迟早分叉。
function ArtImage({ src, alt = "", small = false, ...imgProps }) {
  // loading = 还没画出来（或元数据还没回来）；loaded = 画出来了；error = 挂了。
  // 初始就是 loading——src 还没给时 <img> 不会发请求，也就等不到 onLoad，
  // 只能由初始态兜住（和 NFTpage.js 里 imageStatus 的初始值同理）。
  const [status, setStatus] = useState("loading");

  return (
    <>
      <img
        {...imgProps}
        src={src}
        alt={alt}
        onLoad={() => setStatus("loaded")}
        onError={() => setStatus("error")}
      />
      {/* 指示器放在 <img> 之后：同级同层，按 DOM 顺序叠在图片之上。
          error 时也撤掉——不撤就成一直转的圈，看着像卡死。 */}
      {status === "loading" && (
        <span
          className={`art-loader${small ? " art-loader--sm" : ""}`}
          role="status"
          aria-label="图片加载中"
        >
          <span className="art-loader__ring" aria-hidden="true"></span>
        </span>
      )}
    </>
  );
}

export default ArtImage;
