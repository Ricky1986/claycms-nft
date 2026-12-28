import { useEffect, useState } from "react";
import { buildNFTIndex } from "../nftIndex";
import { BACKEND_SERVER, saveIndex, describeError } from "../indexStore";
import { fetchNFTsFromChain } from "../fetchNFTs";
import IndexModal from "./IndexModal";

// 制作索引：重新去链上 + IPFS 抓一份**实时**的全站 NFT 元信息，
// 打包成 JSON，显示出来，并存到 nft-go2。
//
// 首页展示用的是 index.json 那份额快照，但索引必须是新鲜的——
// 所以这里不接收首页那份数据，而是自己走 fetchNFTsFromChain 重新读一遍。
export default function NFTIndex({ isOpen, onClose }) {
  // null = 还没抓到；字符串 = 抓到的 JSON。抓取中也是 null，靠 fetchError 区分失败。
  const [json, setJson] = useState(null);
  const [fetchError, setFetchError] = useState(null);
  const [save, setSave] = useState({ status: "idle" });

  // 打开即重新抓实时数据，再 buildIndex。
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    setJson(null);
    setFetchError(null);
    setSave({ status: "idle" });

    fetchNFTsFromChain()
      .then((items) => {
        if (cancelled) return;
        setJson(JSON.stringify(buildNFTIndex(items), null, 2));
      })
      .catch((e) => {
        if (cancelled) return;
        // 走和读取索引同一套错误翻译：服务没开时提示「确认 nft-go2 已启动」，
        // 链上读失败时给出 RPC/MetaMask 的提示
        setFetchError(describeError(e));
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  // json 一旦就绪就上传。每次打开都存一次（包括同一份内容重复打开）——这是
  // 「点按钮就保存」最直白的读法；地址是固定的，重复保存只是拿同样的内容覆盖一遍。
  useEffect(() => {
    if (!isOpen || !json) return;
    let cancelled = false;

    setSave({ status: "saving" });

    // 直接发数组本身。
    // 以前发 Pinata 时要包一层 {pinataContent:[...]}，因为 pinJSONToIPFS 的 body
    // 必须是对象；nft-go2 反过来要求顶层就是数组，那个包装层会被它 400 拒掉。
    // saveIndex 和 uploadJSONToIPFS 一样从不 reject，失败也 resolve 成
    // {success:false}，所以这里读返回值判断成败，而不是靠 catch。
    saveIndex(JSON.parse(json)).then((res) => {
      if (cancelled) return;
      setSave(
        res.success
          ? { status: "done", records: res.records }
          : { status: "error", message: res.message }
      );
    });

    return () => {
      cancelled = true;
    };
  }, [isOpen, json]);

  if (!isOpen) return null;

  // 下面那个链接要显示「这次到底存到了哪」，所以在这儿拼完整地址给用户看。
  const indexUrl = `${BACKEND_SERVER}/index.json`;

  return (
    <IndexModal
      onClose={onClose}
      json={json}
      status={
        fetchError ? (
          <span className="state state--error">
            读取链上 NFT 失败：{fetchError}
          </span>
        ) : !json ? (
          // 抓取中（也覆盖打开后第一帧的瞬时状态，不闪「保存中」）
          <span className="state">正在从链上读取 NFT…</span>
        ) : save.status === "saving" ? (
          <span className="state">正在保存到 nft-go2…</span>
        ) : save.status === "error" ? (
          <span className="state state--error">
            保存到 nft-go2 失败：{save.message}
          </span>
        ) : save.status === "done" ? (
          <span className="state">
            已保存 {save.records} 条记录到{" "}
            <a href={indexUrl} target="_blank" rel="noreferrer">
              {indexUrl}
            </a>
          </span>
        ) : null
      }
    />
  );
}
