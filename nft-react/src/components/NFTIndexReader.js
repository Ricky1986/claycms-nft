import { useEffect, useState } from "react";
import { BACKEND_SERVER, describeError, loadIndex } from "../indexStore";
import IndexModal from "./IndexModal";

// 读取索引：把「制作索引」存到 nft-go2 的那份索引抓回来显示。
//
// 地址两边都从 indexStore.js 的同一个 BACKEND_SERVER 拼出来，「存到哪」和
// 「从哪读」不会再各连一个后端然后悄悄对不上——那正是以前硬编码地址的毛病。
//
// 读到的仍然是一份**快照**：它是上次点「制作索引」那一刻的链上状态。
// 之后链上再有铸造或成交，这份内容不会自动跟着变。
//
// 这里传 includeDeleted:true，原样显示，和首页那几处不一样。别处 loadIndex()
// 默认会把 is_deleted 的条目滤掉，但这是个查看器，职责是回答「nft-go2 上到底
// 存了什么」——滤掉等于替服务端撒谎，下架标记有没有真的写进去也就验不了了。
export default function NFTIndexReader({ isOpen, onClose }) {
  const [read, setRead] = useState({ status: "idle" });

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    setRead({ status: "loading" });

    loadIndex({ includeDeleted: true })
      .then((data) => {
        if (cancelled) return;
        setRead({ status: "done", json: JSON.stringify(data, null, 2) });
      })
      .catch((e) => {
        if (cancelled) return;
        // 走和保存同一套错误翻译：服务没开时提示「确认 nft-go2 已启动」，
        // 404 时用服务端回的「还没有保存过索引」，而不是甩一句 Network Error
        setRead({ status: "error", message: describeError(e) });
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  // 和「制作索引」那边同一个拼法，读到的就是刚存的那份。
  const indexUrl = `${BACKEND_SERVER}/index.json`;

  return (
    <IndexModal
      onClose={onClose}
      json={read.json}
      status={
        read.status === "loading" ? (
          <span className="state">正在从 nft-go2 读取索引…</span>
        ) : read.status === "error" ? (
          <span className="state state--error">
            读取索引失败：{read.message}
          </span>
        ) : read.status === "done" ? (
          <span className="state">
            已读取：
            <a href={indexUrl} target="_blank" rel="noreferrer">
              {indexUrl}
            </a>
          </span>
        ) : null
      }
    />
  );
}
