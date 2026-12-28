import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ConnectWalletHint from "./ConnectWalletHint";

// 箭头的位置是量出来的，jsdom 不做布局，getBoundingClientRect 一律回全 0。
// 所以这里自己造一个按钮并给它一个假的矩形，量出来的数才好断言——
// 用真按钮的话量到的永远是 (0,0,0,0)，测出来的位置对不对全看运气。
//
// 这组数字照抄导航栏里的实况：连接按钮在右上角，约 110px 宽。
const RECT = { top: 17, bottom: 55, left: 900, right: 1010, width: 110, height: 38 };
// 导航条的矩形：按钮在它里面，底边比按钮低——真实布局里那段差就是导航条自己的
// 下内边距加底边框。
const NAVBAR_RECT = { top: 0, bottom: 72, left: 0, right: 1024, width: 1024, height: 72 };

// 手工挂上去的替身不归 RTL 的 cleanup 管（它只卸自己 render 出来的那棵树），
// 得自己收。不能图省事清空 document.body——cleanup 在那之后还要按 container
// 卸一次 React 树，容器没了它会报错。
const attached = [];

function attach(el) {
  document.body.appendChild(el);
  attached.push(el);
  return el;
}

function makeButton() {
  const button = document.createElement("button");
  button.getBoundingClientRect = () => RECT;
  return button;
}

// 导航栏里的按钮：<header> 包着它，正是 Navbar 的结构
function makeAnchor() {
  const navbar = document.createElement("header");
  navbar.getBoundingClientRect = () => NAVBAR_RECT;
  navbar.appendChild(makeButton());
  attach(navbar);
  return navbar.querySelector("button");
}

afterEach(() => {
  attached.splice(0).forEach((el) => el.remove());
});

function renderHint(props = {}) {
  const anchor = makeAnchor();
  return render(
    <ConnectWalletHint anchorRef={{ current: anchor }} onDismiss={() => {}} {...props} />
  );
}

test("从导航条底边往下量、右边缘和按钮对齐，并挂到 document.body 下", () => {
  renderHint();

  const hint = screen.getByRole("status");
  // 72（导航条底边）+ 6（GAP）。量的是导航条而不是按钮底边（48）——
  // 贴着按钮底边画的箭尖会落在导航条里，被它的毛玻璃糊掉。
  expect(hint.style.top).toBe("78px");
  // 视口右边到按钮右边缘的距离——右对齐之后整块提示只会向左生长，
  // 按钮本来就在最右边，任何视口宽度下都不会顶出屏幕
  expect(hint.style.right).toBe(`${window.innerWidth - RECT.right}px`);
  // 箭头再往左推半个按钮宽，对着按钮中心而不是按钮右端
  expect(hint.querySelector("svg").style.marginRight).toBe("23px");
  // portal 到 body，不会被 .navbar 的层叠上下文和 backdrop-filter 困住
  expect(hint.parentElement).toBe(document.body);
});

test("按钮不在导航条里时退回按钮底边，不是干脆不画", () => {
  const button = makeButton();
  attach(button);
  render(
    <ConnectWalletHint anchorRef={{ current: button }} onDismiss={() => {}} />
  );

  // 55 + 6
  expect(screen.getByRole("status").style.top).toBe("61px");
});

// ==========================================================================
// 深色遮罩和它中间那个洞（矩形 A = 连接按钮 + 箭头）
// ==========================================================================

// 遮罩不在 container 里（portal 到 body 了），按类名找
function scrim() {
  return Array.from(document.querySelectorAll(".connect-hint__scrim"));
}

test("遮罩分成围着洞的四块，不是一整块", () => {
  renderHint();

  expect(scrim()).toHaveLength(4);
  expect(scrim().every((band) => band.getAttribute("aria-hidden") === "true")).toBe(
    true
  );
});

test("只有贴着洞左右两侧的那两块带削角修饰类", () => {
  renderHint();
  const [top, bottom, left, right] = scrim();

  // 洞口的圆角由这两块削出来（半径写在 CSS 里，和虚线框共用 --radius）。
  // 上下两块碰不到洞角，带了修饰类反而会把不该削的地方削掉。
  expect(left.className).toContain("connect-hint__scrim--left");
  expect(right.className).toContain("connect-hint__scrim--right");
  expect(top.className).not.toContain("--");
  expect(bottom.className).not.toContain("--");
});

test("洞的四条边是「按钮 + 箭头」的外接矩形再各向外放 20px", () => {
  renderHint();
  const [top, bottom, left, right] = scrim();

  // 洞：left 900-20=880、right 1010+20=1030 但视口 1024 要留 4px → 1020、
  //     bottom 72（导航条底边）+6（GAP）+84（箭头高）+20=182、
  //     top 17-20=-3 → 视口上边留 4px → 4
  // 四块各贴着洞的一条边，读出来的就是洞的位置。
  expect(top.style.height).toBe("4px");
  expect(bottom.style.top).toBe("182px");
  expect(left.style.width).toBe("880px");
  expect(right.style.left).toBe("1020px");
  // 左右两块的高度就是洞的高度，四块之间不留缝也不重叠
  expect(left.style.top).toBe("4px");
  expect(left.style.height).toBe("178px");
  expect(right.style.height).toBe("178px");
});

test("洞的边上套着一个虚线框", () => {
  renderHint();

  const [frame] = document.querySelectorAll(".connect-hint__hole");
  // 和洞严丝合缝：880 → 1020
  expect(frame.style.left).toBe("880px");
  expect(frame.style.width).toBe("140px");
  expect(frame.style.top).toBe("4px");
  expect(frame.style.height).toBe("178px");
  expect(frame.parentElement).toBe(document.body);
  // 「灰色虚线、圆角、画在框内侧、不吃点击」这几条写在 app.css 里——
  // jsdom 不加载样式表，量不到，这里只能保证框本身挂在正确的位置上。
});

// 把一条遮罩的行内样式还原成视口坐标下的矩形：right / bottom 是贴着视口边写的，
// 得按视口尺寸换算回来。
function bandRect(el) {
  const s = el.style;
  const num = (v) => (v === "" ? null : parseFloat(v));
  const top = num(s.top) ?? window.innerHeight - num(s.bottom);
  const left = num(s.left) ?? window.innerWidth - num(s.right);
  const width = num(s.width) ?? window.innerWidth - num(s.right) - left;
  const height = num(s.height) ?? window.innerHeight - num(s.bottom) - top;
  return { top, left, right: left + width, bottom: top + height };
}

// 这条才是这个遮罩真正要守的规矩：洞外全暗、洞里全亮。
// jsdom 不做命中测试，所以「按钮点得到」只能靠几何来保证——按钮的矩形
// 和任何一块遮罩都不相交。洞一旦开小了，这里立刻红。
test("四块遮罩都不压在按钮和箭头上", () => {
  renderHint();

  // 箭头那一块：横向以按钮中心(955)为准左右各 32px，纵向从导航条底边(72)
  // + GAP(6) 往下一整个箭头高(84)
  const arrow = { top: 78, bottom: 162, left: 923, right: 987 };

  for (const band of scrim()) {
    const r = bandRect(band);
    const overlaps = (box) =>
      r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top;

    expect(overlaps(RECT)).toBe(false);
    expect(overlaps(arrow)).toBe(false);
  }
});

test("说了是什么事，而不只是画个箭头", () => {
  renderHint();

  expect(screen.getByRole("status")).toHaveTextContent("请先连接钱包");
});

test("按 Esc 收掉", async () => {
  const onDismiss = jest.fn();
  renderHint({ onDismiss });

  await userEvent.keyboard("{Escape}");

  expect(onDismiss).toHaveBeenCalled();
});

test("在别处按下鼠标就收掉，不必等抬手", () => {
  const onDismiss = jest.fn();
  renderHint({ onDismiss });

  fireEvent.pointerDown(document.body);

  expect(onDismiss).toHaveBeenCalled();
});

test("量不到按钮就不画，而不是画到 (0,0) 去", () => {
  render(<ConnectWalletHint anchorRef={{ current: null }} onDismiss={() => {}} />);

  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});
