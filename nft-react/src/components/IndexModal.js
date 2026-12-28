// 索引弹窗的外壳：宽面板 + 状态行 + JSON。
//
// 「制作索引」（构建并上传）和「读取索引」（从 IPFS 抓回来）只差在状态行文案和
// JSON 从哪来，展示部分共用这一个组件——否则两边的排版迟早会各自跑偏。
//
// 这个组件只负责渲染，不碰网络，也不判断 isOpen：由调用方决定挂不挂载。
export default function IndexModal({ onClose, status, json }) {
  return (
    <div
      className="modal"
      role="dialog"
      aria-modal="true"
      aria-label="NFT 元信息索引"
    >
      <div className="modal__backdrop" onClick={onClose}></div>

      <div className="modal__panel modal__panel--wide">
        <button className="modal__close" onClick={onClose} aria-label="关闭">
          ✕
        </button>

        {status && (
          <div className="index-status" role="status">
            {status}
          </div>
        )}

        {/* 内容还没到手时不渲染空盒子：一个只有边框的空框看起来像加载失败。
            role="status" 那行已经说明了当前在干什么。 */}
        {json && (
          /* <pre><code> 既拿到 index.css 里的等宽字体，也保住缩进；
             长行交给横向滚动，不要折行——JSON 折了行就看不出层级了 */
          <pre className="index-json">
            <code>{json}</code>
          </pre>
        )}
      </div>
    </div>
  );
}
