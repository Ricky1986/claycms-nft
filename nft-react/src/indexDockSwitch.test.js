import installIndexDockSwitch from "./indexDockSwitch";

// 这个模块只做三件事：往 <head> 插一条样式、记住当前状态、认下 on/off。
// 三件事都能在 jsdom 里验，不需要浏览器。
//
// 每个用例都从干净状态起步：window.app 和 <head> 里的样式节点都清掉，
// 再重新装一次——模块自己不在顶层碰任何全局，所以重装就是干净重来。
const STYLE_ID = "index-dock-switch";

const dockStyle = () => document.getElementById(STYLE_ID);

beforeEach(() => {
  delete window.app;
  document.head.innerHTML = "";
});

// 默认值就是「页面实际的样子」，所以 index.js 给生产传 off（prod.css 藏了坞）、
// 开发传 on（没藏）。没赋值时读它应该直接得到这个值，而不是 undefined——
// undefined 只能说明「没手动切过」，答不了「坞现在是什么状态」。

test("生产档：没赋值过读出来就是 off，且不碰 DOM", () => {
  installIndexDockSwitch("off");

  expect(window.app.index_dock).toBe("off");
  expect(dockStyle()).toBeNull();
});

test("开发档：没赋值过读出来就是 on，同样不碰 DOM", () => {
  installIndexDockSwitch("on");

  expect(window.app.index_dock).toBe("on");
  expect(dockStyle()).toBeNull();
});

// 默认值只该影响「读什么」，不该改变行为——生产的坞仍然是藏的，因为
// prod.css 已经藏好了，这里不需要（也不应该）再插一条样式去重复这件事。
test("默认值不会插样式，赋过值之后才插", () => {
  installIndexDockSwitch("off");
  jest.spyOn(console, "log").mockImplementation(() => {});

  expect(dockStyle()).toBeNull();

  window.app.index_dock = "on";

  expect(dockStyle()).not.toBeNull();
});

test("赋过值之后，读出来的是最后赋的那个，不再回落到默认值", () => {
  installIndexDockSwitch("off");
  jest.spyOn(console, "log").mockImplementation(() => {});

  window.app.index_dock = "on";
  expect(window.app.index_dock).toBe("on");

  window.app.index_dock = "off";
  expect(window.app.index_dock).toBe("off");
});

test('index_dock = "on" 插进显示样式，并带回 96px 安全带', () => {
  installIndexDockSwitch("off");
  const log = jest.spyOn(console, "log").mockImplementation(() => {});

  window.app.index_dock = "on";

  expect(dockStyle()).not.toBeNull();
  expect(dockStyle().textContent).toContain(".index-dock{display:flex!important}");
  expect(dockStyle().textContent).toContain("--dock-clearance:96px!important");
  expect(window.app.index_dock).toBe("on");
  expect(log).toHaveBeenCalled();

  log.mockRestore();
});

test('index_dock = "off" 改成隐藏，安全带一起归零', () => {
  installIndexDockSwitch("off");
  jest.spyOn(console, "log").mockImplementation(() => {});

  window.app.index_dock = "on";
  window.app.index_dock = "off";

  expect(dockStyle().textContent).toContain(".index-dock{display:none!important}");
  expect(dockStyle().textContent).toContain("--dock-clearance:0px!important");
  expect(dockStyle().textContent).not.toContain("display:flex");
  expect(window.app.index_dock).toBe("off");
});

test("来回切用的是同一个节点，不会越切越多", () => {
  installIndexDockSwitch("off");
  jest.spyOn(console, "log").mockImplementation(() => {});

  window.app.index_dock = "on";
  window.app.index_dock = "off";
  window.app.index_dock = "on";

  expect(document.head.querySelectorAll(`#${STYLE_ID}`)).toHaveLength(1);
  expect(dockStyle().textContent).toContain("display:flex");
});

test("大小写和首尾空白都认", () => {
  installIndexDockSwitch("off");
  jest.spyOn(console, "log").mockImplementation(() => {});

  window.app.index_dock = " ON ";

  expect(window.app.index_dock).toBe("on");
  expect(dockStyle().textContent).toContain("display:flex");
});

// 拼错的如果一律按假值处理，会「成功地」把坞藏起来——出问题时看着像生效了，
// 反而更难查。所以这里要求它明说不认，并且不动当前状态。
test("认不出的值只警告，不改动已经生效的状态", () => {
  installIndexDockSwitch("off");
  jest.spyOn(console, "log").mockImplementation(() => {});
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});

  window.app.index_dock = "on";
  window.app.index_dock = "onn";

  expect(warn).toHaveBeenCalled();
  expect(window.app.index_dock).toBe("on");
  expect(dockStyle().textContent).toContain("display:flex");

  warn.mockRestore();
});

test("认不出的值不会凭空插进一个样式节点", () => {
  installIndexDockSwitch("off");
  jest.spyOn(console, "warn").mockImplementation(() => {});

  window.app.index_dock = "yes";

  expect(dockStyle()).toBeNull();
});

// window.app 是借来的名字，本仓库没人占，但踩到别人头上会很隐蔽。
test("window.app 已经存在时往上加属性，不整个换掉", () => {
  const existing = { somethingElse: 1 };
  window.app = existing;

  installIndexDockSwitch("off");
  jest.spyOn(console, "log").mockImplementation(() => {});
  window.app.index_dock = "on";

  expect(window.app).toBe(existing);
  expect(window.app.somethingElse).toBe(1);
  expect(dockStyle()).not.toBeNull();
});
