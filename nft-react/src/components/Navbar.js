import { Link } from "react-router-dom";
import { useLocation } from "react-router";
import FloatingConnect from "./FloatingConnect";
import { useWalletAccount } from "../useWalletAccount";

// connectHint / onConnectHintDismiss 是从页面透传下来给 FloatingConnect 的：
// 未连接的人点「上架作品」（首页，含底部 CTA 的「立即开始」）或「+ 上架我的
// NFT」（探索页）时要弹一个指向连接按钮的箭头，而那个按钮住在 FloatingConnect
// 里。中间这一层不认识这两个值，只负责把两端接上——页面自己渲染 <Navbar>，
// 所以不值得为这一条链路再引一个 context。
// 别的页面不传，默认就是没有提示（undefined → FloatingConnect 的默认值）。
function Navbar({ connectHint = false, onConnectHintDismiss }) {
  const location = useLocation();

  // 「我的」只在连上钱包之后才出现。
  //
  // 不连接时那一页只有一句「连接钱包后显示该地址持有的 NFT」，导航里挂一个点进去
  // 没东西的入口，不如不挂——而且「我的」这个说法本身就默认了有「我」。
  // 连上之后入口照旧（窄屏也一样，app.css 里那段 media query 恢复的就是它）。
  //
  // 判断放在 useWalletAccount 里，和 Profile.js 用同一套口径：address 非空才算连上。
  // 它是 null（还没问出来）时同样不渲染——装了钱包的人这里要等一次扩展的异步应答，
  // 宁可晚一帧出现，也别让没连接的人看到一个一闪而过的「我的」。
  const address = useWalletAccount();
  const walletConnected = Boolean(address);

  return (
    <header className="navbar">
      <div className="navbar__inner container">
        {/* 左上角 logo 当作「回首页」用，和导航里那条「首页」落到同一个地址。
            参照站在文字前面还有一个 ◆ 图形标记（.logo__mark），本站按品牌要求
            去掉了，只留文字——所以这里只有 .logo__text 一个子元素，
            nebula.css 里对应的 .logo__mark 规则也一并删掉了。 */}
        <Link className="logo" to="/">
          <span className="logo__text">ClayCMS NFT</span>
        </Link>

        <nav className="nav" aria-label="主导航">
          <Link
            className={`nav__link${location.pathname === "/" ? " is-active" : ""}`}
            to="/"
          >
            首页
          </Link>
          <Link
            className={`nav__link${location.pathname === "/explorer" ? " is-active" : ""}`}
            to="/explorer"
          >
            探索
          </Link>
          <Link
            className={`nav__link${location.pathname === "/collection" ? " is-active" : ""}`}
            to="/collection"
          >
            系列
          </Link>
          <Link
            className={`nav__link${location.pathname === "/creators" ? " is-active" : ""}`}
            to="/creators"
          >
            作者
          </Link>
          {walletConnected && (
            <Link
              className={`nav__link${location.pathname === "/profile" ? " is-active" : ""}`}
              to="/profile"
            >
              我的
            </Link>
          )}
        </nav>

        {/* 连接钱包放在这里（参照站也在导航栏）。按钮的状态仍然只在 FloatingConnect
            内部，没有提上来给「我的」用——上面那个入口是 useWalletAccount 自己
            再问一次钱包问出来的，两边互不依赖。
            「读取索引」以前也在这一格里，现在已经搬到全站的索引坞（IndexDock）。 */}
        <div className="navbar__actions">
          <FloatingConnect
            connectHint={connectHint}
            onConnectHintDismiss={onConnectHintDismiss}
          />
        </div>
      </div>
    </header>
  );
}

export default Navbar;
