import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import reportWebVitals from './reportWebVitals';
import {
  BrowserRouter,
  Routes,
  Route,
} from "react-router-dom";
import ExplorerPage from './components/ExplorerPage';
import Profile from './components/Profile';
import NFTPage from './components/NFTpage';
import Collections from './components/Collections';
import CollectionDetail from './components/CollectionDetail';
import Creators from './components/Creators';
import HomePage from './components/HomePage';
import IndexDock from './components/IndexDock';
import SiteFooter from './components/SiteFooter';
import installIndexDockSwitch from './indexDockSwitch';

// 生产构建专属的一层样式（styles/prod.css），目前就一件事：把索引坞藏掉。
//
// 位置在所有 import 之后：import/first 要求导入声明排在最前，而这个 if 块不能
// 往上挪——写 require 而不是 import，正是为了让它能留在分支里。
//
// 为什么不用 @import：@import 是静态的，加进 index.css 就是开发、生产两份包
// 都有，等于没分。ES 的 import 同样如此——它会被提升到模块顶部，写在 if 里也
// 照样无条件打包。只有 require 是运行时求值的，webpack 才会把它挂在分支上；
// 配合 DefinePlugin 把 process.env.NODE_ENV 换成字面量，这句 if 在开发包里是
// 常量假，整段连同 styles/prod.css 一起被判掉、不进包。
//
// 判断看 NODE_ENV 而不是某个 REACT_APP_* 开关：NODE_ENV 就是构建类型本身
// （start → development，build → production），不存在第二份配置可以对不上，
// 也就没有「.env 里开着、.env.production 忘了关」这种漏法。
if (process.env.NODE_ENV === 'production') {
  require('./styles/prod.css');
}

// 索引坞的调试开关（indexDockSwitch.js）。无条件装，两种构建里都在：
// 生产藏坞、开发显示，正好是相反的两个状态，没有开关就只能靠构建来回切。
// 它只往 <head> 插样式，不碰 React，所以放在渲染之前还是之后都一样——
// 放这儿是为了和上面那层「决定坞可见性」的样式挨着，两者读的时候一起看。
//
// 第二个参数是坞的默认状态，读 app.index_dock 时没赋值过就返回它。判断和上面
// 那个 if 是同一件事，故意写成挨着的两处：production 进了 prod.css，坞就是藏的。
// 改一处别忘了另一处——写岔的后果是变量报的状态和页面实际对不上。
//
// 注意别把上面那个 if 的条件抽成变量复用（`if (isProd)`）：DefinePlugin 换掉的
// 是 process.env.NODE_ENV 这个字面表达式，隔一层常量 webpack 就未必判得掉，
// 开发包里会白白带上 prod.css。这里只是求值一次传参，没有那个问题。
installIndexDockSwitch(process.env.NODE_ENV === 'production' ? 'off' : 'on');

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <BrowserRouter>
      {/* 环境光晕：全站一份就够了。.ambient 是 position:fixed; z-index:-1，
          放在路由外面既不会重复渲染，也不会在切换路由时闪烁。 */}
      <div className="ambient" aria-hidden="true">
        <span className="glow glow--violet"></span>
        <span className="glow glow--pink"></span>
        <span className="glow glow--cyan"></span>
      </div>
      <Routes>
        {/* 「/」是首页（HomePage），探索页在 /explorer */}
        <Route path="/" element={<HomePage />} />
        <Route path="/explorer" element={<ExplorerPage />} />
        <Route path="/collection" element={<Collections />} />
        <Route path="/collection/:series" element={<CollectionDetail />} />
        <Route path="/creators" element={<Creators />} />
        <Route path="/nftPage/:tokenId" element={<NFTPage />} />
        <Route path="/profile" element={<Profile />} />
      </Routes>

      {/* 页脚：全站一份，和各页顶部的 <Navbar /> 对称。原先只有首页
          （HomePage）渲染它，现在提到这里——放在 <Routes> 外面，任何
          路由都自动带上，以后新增页面也不会漏。反过来，如果留在路由
          里面，每加一个页面就得记得抄一遍，漏抄的那页就没有页脚。

          DOM 顺序排在 <IndexDock /> 之前：页脚里只有一行版权文字、
          没有可聚焦元素，Tab 顺序不受影响，索引坞按原设计仍留最后。 */}
      <SiteFooter />

      {/* 索引坞：全站一份，放在路由外面，切页面时不重新挂载。
          位置必须排在 <Routes> **之后**——DOM 顺序就是 Tab 顺序，
          放前面会让「制作索引」变成每一页的第一个 Tab 停靠点，排在
          logo 和导航之前。它靠 z-index 浮在内容之上，与 DOM 顺序无关。 */}
      <IndexDock />
    </BrowserRouter>
  </React.StrictMode>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
