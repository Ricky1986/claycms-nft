// 索引工具的开关：全站那两个按钮（「制作索引」「读取索引」，见 IndexDock.js）
// 只在开发期存在，npm run build 出来的包里没有。
//
// 为什么要把它们挡在生产之外——两个按钮都是维护动作，不是访客要做的事：
// 「制作索引」会重新抓一遍链上数据，然后**覆盖** nft-go2 上那份全站索引；
// 「读取索引」读的也是那份服务端文件。留在生产页面里，等于给每个访客一个
// 改写全站数据的按钮（nft-go2 的 POST 目前不做鉴权，见 nft-go2/main.go）。
//
// 判断不写成 .env 里的 REACT_APP_* 开关，是因为那种开关要开发、生产各维护
// 一份，漏一处就反了：.env 里写着 true，而 .env.production 忘了覆盖，
// 工具就跟着上生产——而且不会有任何报错。这里直接看 NODE_ENV，它是构建类型
// 本身（npm start → development，npm run build → production），没有第二份
// 配置可以对不上。
//
// 判断写成「不等于 production」而不是「等于 development」：jest 下的 NODE_ENV
// 是 test，这样测试里默认是开着的，能直接把坞渲染出来验一验（本机没有浏览器
// 工具，jsdom 渲染是唯一能验证的途径）。
//
// 逃生口：确实要在生产构建里带上它时（比如本地起一份生产包、对着真实索引
// 调试），在 **.env.production** 里写一行 REACT_APP_SHOW_INDEX_TOOLS=true。
// 别写进 .env——那份对 start 和 build 都生效，就等于把开关交给了一次误写。
export const INDEX_TOOLS_ENABLED =
  process.env.NODE_ENV !== "production" ||
  process.env.REACT_APP_SHOW_INDEX_TOOLS === "true";
