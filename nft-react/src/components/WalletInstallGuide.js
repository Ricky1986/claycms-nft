import { createPortal } from "react-dom";

// 浏览器里没有 MetaMask 时的引导弹窗，由 FloatingConnect 在点「连接钱包」
// 却没探到 window.ethereum 时挂出来。
//
// **必须用 createPortal 挂到 document.body**，不能就地渲染在导航栏里：
// .navbar 是 position:sticky + z-index:50，本身就是一个层叠上下文；
// 它身上那条 backdrop-filter 还会让它成为 fixed 后代的**包含块**。
// 就地渲染的话，.modal 的 inset:0 会按导航条那个 72px 高的盒子解析
// （弹窗被压成一条），z-index:60 也压不过索引坞的 55（遮罩只罩住导航条，
// 坞还浮在弹窗上面）。挂到 body 下这两个问题一起消失。
// app.css 里索引坞那段注释说的「.navbar 正是这个坑」就是这个。
export default function WalletInstallGuide({ onClose }) {
  return createPortal(
    <div className="modal" role="dialog" aria-modal="true" aria-label="安装 MetaMask">
      <div className="modal__backdrop" onClick={onClose}></div>

      <div className="modal__panel">
        <button className="modal__close" onClick={onClose} aria-label="关闭">
          ✕
        </button>

        <h2 className="create__title">需要先安装 MetaMask</h2>

        {/* 说清「为什么是我被拦下来」：不是本站坏了，是这个浏览器里没有钱包。
            下面三步对应安装 → 刷新 → 重试，刷新那步不能省——扩展是在页面加载时
            注入 window.ethereum 的，装完不刷新，这个页面照样探不到它。 */}
        <ol className="install-guide__steps state">
          <li>打开 metamask.io 装上浏览器扩展；手机端请安装 MetaMask App。</li>
          <li>装好后回到本页，刷新一次。</li>
          <li>再点右上角的「连接钱包」，按提示切换到 Sepolia 测试网。</li>
        </ol>

        <div className="install-guide__actions">
          <a
            className="btn btn--primary"
            href="https://metamask.io/download/"
            target="_blank"
            rel="noreferrer"
          >
            前往安装 MetaMask
          </a>
          {/* 装在同一个浏览器里的话，装完回来点这里就行，不用自己找刷新键。
              只是省一步操作，真正的判断还是刷新后 window.ethereum 在不在了。 */}
          <button className="btn btn--ghost" onClick={() => window.location.reload()}>
            我已安装，刷新页面
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
