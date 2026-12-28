import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";

// 没连接钱包的人点「上架作品」（首页）或「+ 上架我的 NFT」（探索页）时，
// 从导航栏底下伸出来的那个大箭头：上架弹窗不开，改成把「先去右上角连接钱包」
// 这件事指出来。
//
// 由 FloatingConnect 渲染，因为箭头要量的是那个连接按钮的位置——而它是
// FloatingConnect 自己的 DOM。放在首页渲染就得反过来去别处找那个按钮
// （旧写法 document.querySelector(".enableEthereumButton") 就是那么干的，
// 也是这套代码一直在拆的那种跨组件耦合）。
//
// 必须 createPortal 挂到 document.body，理由和 WalletInstallGuide 那两条一样：
// .navbar 是 position:sticky + z-index:50，本身是个层叠上下文；它身上那条
// backdrop-filter 还会让它成为 fixed 后代的**包含块**，就地渲染的话箭头会被
// 压在导航条那一层里，位置也要按导航条那个 72px 的盒子解析。
//
// 屏幕其余部分压一层深色遮罩，只在「连接按钮 + 箭头」那一块留一个亮点（矩形 A，
// 见 scrimBands 的说明）。箭头和气泡这两件 pointer-events:none——它们存在的意义
// 就是让用户去点**别的**东西，自己绝不能挡住任何点击，尤其是它指着的那个按钮；
// 挡点击的活由那四块遮罩单干。

const ARROW_WIDTH = 64; // 和 .connect-hint__arrow 的宽度一致，居中对准按钮要用
const ARROW_HEIGHT = 84; // 同上，算遮罩那个洞的下边界要用
const GAP = 6; // 箭头尖端离导航条底边的距离
const HOLE_PADDING = 20; // 洞比「按钮 + 箭头」这一块再各向外放一点
const EDGE = 4; // 洞和视口边之间至少留这么点，免得虚线框贴着屏幕边

// 找按钮所属的导航条（Navbar 渲染的那个 <header class="navbar">）。
// 用 closest("header") 而不是 closest(".navbar")：按标签名找，不按类名。
const navbarOf = (el) => el.closest?.("header") ?? null;

// 遮罩怎么挖洞：**分成四块围着洞拼一圈**，而不是一整块再去挖。
//
// 一整块的画法有两种，这里都用不了：
//   - box-shadow 铺满（元素自己是透明的、影子盖住其余部分）：影子不参与命中测试，
//     于是「挡住洞外」和「别挡住洞里的按钮」正好反了——洞被元素自己的盒子挡住，
//     洞外反而能点到页面上的东西。
//   - clip-path: polygon(evenodd, ...)：裁剪确实同时影响绘制和命中测试，写起来也短，
//     但那个 evenodd 关键字在部分浏览器上不稳。
// 四块拼出来的是真空洞：洞里没有元素，那个「连接钱包」按钮照点不误；
// 洞外的点击全被这四块吃掉（吃到之后由下面那个 pointerdown 监听收掉提示）。
// 左右两块还各带一个修饰类：洞口是圆角的（虚线框那圈圆角），围着它拼的四块里
// 只有这两块碰得到洞角，得照样把角削圆——否则四个角上会露出四个方角的暗块，
// 比虚线框的圆弧多出来一块。上下两块只覆盖洞的上方/下方，碰不到洞角，不用管。
function scrimBands(hole) {
  const height = hole.bottom - hole.top;
  return [
    { style: { top: 0, left: 0, right: 0, height: hole.top } }, // 上
    { style: { top: hole.bottom, left: 0, right: 0, bottom: 0 } }, // 下
    {
      className: "connect-hint__scrim--left",
      style: { top: hole.top, height, left: 0, width: hole.left },
    },
    {
      className: "connect-hint__scrim--right",
      style: { top: hole.top, height, left: hole.right, right: 0 },
    },
  ];
}

export default function ConnectWalletHint({ anchorRef, onDismiss = () => {} }) {
  const [pos, setPos] = useState(null);

  // useLayoutEffect 而不是 useEffect：量完再到 paint，不会先闪一帧错位的箭头。
  useLayoutEffect(() => {
    function measure() {
      const el = anchorRef?.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      // 纵向从**导航条底边**往下量，不是从按钮底边：按钮底下还有导航条自己的
      // 下内边距和底边框，贴着按钮底边画出来的箭尖正好落在导航条里，
      // 而导航条是半透明 + 毛玻璃、z-index 还比这个提示高一层——
      // 最关键的箭尖就糊在玻璃后面了。量不到导航条（比如测试里的替身按钮）
      // 就退回按钮底边。
      const navbar = navbarOf(el);
      const anchorBottom = navbar
        ? navbar.getBoundingClientRect().bottom
        : rect.bottom;

      // 箭头从 anchorBottom + GAP 一直画到 + ARROW_HEIGHT，
      // 「矩形 A」= 连接按钮 和 箭头这两块的外接矩形，再各向外放 HOLE_PADDING。
      // 按钮比箭头宽，所以左右边界由按钮决定；上下边界是「按钮顶边」到「箭头底边」。
      //
      // 四条边都夹在视口内，留 EDGE 那点余量：洞一旦越界，围着它拼的那四块里
      // 就会出现负宽/负高；贴着边也不行，套在洞上的那条白虚线会被屏幕边切掉半条。
      // 按钮顶上到屏幕顶只有十几像素（导航条 72px 高、按钮 38px 居中），
      // 所以 HOLE_PADDING 一放大，上边界基本都会被这条夹到，矩形贴着屏幕顶——
      // 那是它该有的样子，不是算错了。
      const hole = {
        top: Math.max(EDGE, rect.top - HOLE_PADDING),
        left: Math.max(EDGE, rect.left - HOLE_PADDING),
        right: Math.min(window.innerWidth - EDGE, rect.right + HOLE_PADDING),
        bottom: Math.min(
          window.innerHeight - EDGE,
          anchorBottom + GAP + ARROW_HEIGHT + HOLE_PADDING
        ),
      };

      setPos({
        hole,
        top: anchorBottom + GAP,
        // 右对齐到按钮的右边缘，于是整块提示只会向左生长。按钮本来就在
        // 导航栏最右边，这样任何视口宽度下都不会顶出屏幕右边。
        right: window.innerWidth - rect.right,
        // 箭头再往左推半个按钮宽，让它正对着按钮的中心而不是按钮的右端。
        // 按钮比箭头还窄时按 0 算，免得反被推到按钮左边去。
        arrowInset: Math.max(0, rect.width / 2 - ARROW_WIDTH / 2),
      });
    }

    measure();

    // 导航条是 sticky，滚动时按钮的视口位置不变，只有改窗口大小才会动
    // （≤820px 时导航栏还会换成两行，高度也跟着变）。
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [anchorRef]);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === "Escape") onDismiss();
    }

    // 挂 document 而不是挂遮罩自己：洞是空的，落在洞里的那一下（点连接按钮）
    // 也需要收掉提示，而它根本碰不到那四块遮罩。
    // pointerdown 而不是 click：按下就收，不必等抬手——洞外的点击已经被遮罩吃掉了，
    // 落到这里的每一按都是在操作页面，提示该让路。
    // 开它的那一次点击不会误伤自己——这个 effect 在渲染提交之后才挂上，
    // 那一次 pointerdown 早就过去了。
    document.addEventListener("pointerdown", onDismiss);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onDismiss);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onDismiss]);

  // 没量到位置就先不画
  if (!pos) return null;

  return createPortal(
    <>
      {/* 深色遮罩，围着「矩形 A」拼一圈。四块都吃掉点击（洞外点哪儿都算
          在操作页面，提示该让路），但它们自己不挂事件——下面那个挂在
          document 上的 pointerdown 监听会收到冒泡上来的事件，收掉提示。 */}
      {scrimBands(pos.hole).map((band, i) => (
        <div
          key={i}
          className={`connect-hint__scrim ${band.className ?? ""}`}
          style={band.style}
          aria-hidden="true"
        />
      ))}

      {/* 「矩形 A」的灰色虚线框，正好套在洞的边上。
          它自己 pointer-events:none——线压在洞的边界上，挡住就等于把洞里
          那个按钮的边角又盖回去了。 */}
      <div
        className="connect-hint__hole"
        style={{
          top: pos.hole.top,
          left: pos.hole.left,
          width: pos.hole.right - pos.hole.left,
          height: pos.hole.bottom - pos.hole.top,
        }}
        aria-hidden="true"
      />

      <div
        className="connect-hint"
        style={{ top: pos.top, right: pos.right }}
        role="status"
      >
        {/* 大箭头：杆从下往上，箭头尖在导航条下方、正对上面的连接按钮。
            它落在洞里，所以箭头本身是「亮」的。 */}
        <svg
          className="connect-hint__arrow"
          style={{ marginRight: pos.arrowInset }}
          viewBox="0 0 64 84"
          width={ARROW_WIDTH}
          height={ARROW_HEIGHT}
          aria-hidden="true"
        >
          <path d="M32 80V22" />
          <path d="M12 38 32 16l20 22" />
        </svg>

        {/* 气泡在洞外面，靠自己的层叠顺序压在遮罩之上——它要是跟着暗下去，
            这个提示就等于只有个箭头、没有说明。 */}
        <div className="connect-hint__bubble">
          <p className="connect-hint__title">请先连接钱包</p>
          <p className="connect-hint__sub">连接后就能上架作品</p>
        </div>
      </div>
    </>,
    document.body
  );
}
