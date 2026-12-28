// 页脚只剩版权行。
//
// 之前这里是参照站首页那套四栏页脚（品牌描述 + 三栏链接/说明），已整块删除。
// 删掉不影响站内入口——导航栏和首页自身都还链着那些路由。
//
// 留个历史记录：参照站那四栏里有十来条指向「关于我们」「帮助中心」这类本站没有
// 的页面的死链（href="#"，点了没反应），当时就没照搬；「订阅动态」的表单也没有
// 后端可提交，换成了文字说明。现在连栏位一起没了，这些取舍自然作废。
function SiteFooter() {
  return (
    <footer className="footer">
      <div className="footer__bottom">
        <div className="container footer__bottom-inner">
          <span>© 2026 ClayCMS Limited. 保留所有权利。</span>
        </div>
      </div>
    </footer>
  );
}

export default SiteFooter;
