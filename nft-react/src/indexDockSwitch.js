// ==========================================================================
// 索引坞的调试开关
// --------------------------------------------------------------------------
// 装一个全局入口，在浏览器控制台里敲：
//
//     app.index_dock = "on"    // 显示 .index-dock
//     app.index_dock = "off"   // 隐藏 .index-dock
//
// 为什么要有它：索引坞在生产包里被 prod.css 藏掉了（见 styles/prod.css），
// 而那一层样式只在 NODE_ENV === 'production' 时进包，开发期压根不存在——
// 同一个页面的坞，两种构建下状态正好相反，想核对「藏之前长什么样」「藏之后
// 位置对不对」，过去只有改 prod.css 重新构建一条路。这个开关把它变成一行赋值。
//
// 变量名用下划线不是连字符：app.index-dock = "on" 是**语法错误**，会被解析成
// 「把 "on" 赋给 app.index 减 dock」，减法的结果不是合法赋值目标。名字叫 app
// 是借 Vue 项目挂应用实例的老位置，让「app.xxx = 'on'」这个手感搬过来就能用。
//
// 这一层不区分构建类型，开发和生产的产物里都在。
//
// —— 默认值跟着构建走 ——
// 读 app.index_dock 拿到的是坞**当前**的状态，不用先赋一次值：生产的坞被
// prod.css 藏着，读出来就是 "off"；开发没有那一层，读出来是 "on"。没赋值时
// 读到的这个默认值，就是页面实际的样子。
//
// 默认值由调用方传进来，这个文件不自己看 NODE_ENV。判断依据和 index.js 里
// 那个「要不要 require prod.css」的 if 是同一件事，写在挨着的地方，改的时候
// 一眼能看到两处；藏进这个文件反而容易漏掉一处。
//
// —— 用 <style> + !important，不用内联样式 ——
// 两种构建下要压过的规则不是同一条：生产是 prod.css 的 display:none，
// 开发是 app.css 的 display:flex，权重相同、靠顺序分胜负。!important 一次盖住
// 两边，而且不必关心这个 <style> 插在 <head> 的哪个位置、和 main.css 谁先谁后。
// --dock-clearance 跟着一起切：坞藏起来还留着那 96px，页脚底下会多出一段
// 滚不到底的空白（这个变量一带三，见 app.css 里那段）。
//
// —— 默认不碰 DOM ——
// 那个 <style> 是第一次赋值时才插的。默认值只记在变量里，不去写一份「相当于
// prod.css / app.css 已经做了的事」的样式。所以没敲过这行命令的页面，DOM 里
// 不会多出节点，样式和没有这个文件时完全一样。
//
// —— 它不是权限边界 ——
// 谁能打开控制台谁就能把坞放出来，然后点「制作索引」覆盖 nft-go2 上的全站索引。
// prod.css 藏坞挡的是误点，不是攻击；真要拦住得在后端给写索引的接口加鉴权
// （见 nft-go2/main.go）。这个开关没让情况变坏，但也别把它当防线。
// ==========================================================================

const STYLE_ID = "index-dock-switch";

// 赋值时写进 <style> 的两套规则。
const SHOWN =
  ".index-dock{display:flex!important}:root{--dock-clearance:96px!important}";
const HIDDEN =
  ".index-dock{display:none!important}:root{--dock-clearance:0px!important}";

export default function installIndexDockSwitch(defaultState = "off") {
  // 复用它而不是覆盖：万一以后有别的框架实例也占了 window.app，
  // 这里只是往上加一个属性，不会把人家整个换掉。
  const app = window.app || (window.app = {});

  // 没赋值过时读到的就是这个。它描述的是**页面实际的样子**，不是我们的意图：
  // 生产传 "off"（prod.css 藏了），开发传 "on"（没藏）。
  let state = defaultState;

  const apply = (on) => {
    let el = document.getElementById(STYLE_ID);
    if (!el) {
      el = document.createElement("style");
      el.id = STYLE_ID;
      document.head.appendChild(el);
    }
    el.textContent = on ? SHOWN : HIDDEN;
    state = on ? "on" : "off";
    console.log(`索引坞：${on ? "显示" : "隐藏"}`);
  };

  Object.defineProperty(app, "index_dock", {
    configurable: true,
    // 读完是当前状态：没赋值时是 defaultState，赋过之后是最后赋的那个。
    // 敲完能立刻看一眼，也让「赋什么值」和「读到什么」对得上。
    get: () => state,
    set: (value) => {
      // 只认这四个拼法。写错的如果一律当假值处理，会「成功地」把坞藏起来，
      // 反而比报错更难发现——所以这里明说不认。
      const v = String(value).trim().toLowerCase();
      if (v === "on" || v === "true") return apply(true);
      if (v === "off" || v === "false") return apply(false);
      console.warn(
        `index_dock 只认 "on" / "off"，收到的是 ${JSON.stringify(value)}`
      );
    },
  });
}
