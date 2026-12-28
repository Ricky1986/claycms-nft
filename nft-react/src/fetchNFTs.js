// 从链上 + IPFS 实时读取全站 NFT 元信息。
//
// 首页列表现在读的是 nft-go2 落盘的 index.json——那是一份快照，快但会旧；
// 「制作索引」必须重新去链上抓一份最新的，否则索引永远停在旧状态。
// 所以这份「实时读取」逻辑从探索页（ExplorerPage）挪到这里，只给制作索引用，
// 首页不再走这条慢路径。
import axios from "axios";
import MarketplaceJSON from "./Marketplace.json";
import { resolveIpfsUrl } from "./utils";

export async function fetchNFTsFromChain() {
  const ethers = require("ethers");
  const rpcUrl = process.env.REACT_APP_RPC_URL;
  // 只读调用不需要签名：配了 RPC 就直接查节点，没配才回退到钱包
  const provider = rpcUrl
    ? new ethers.providers.JsonRpcProvider(rpcUrl)
    : new ethers.providers.Web3Provider(window.ethereum);
  //Pull the deployed contract instance
  const contract = new ethers.Contract(
    MarketplaceJSON.address,
    MarketplaceJSON.abi,
    provider
  );
  //create an NFT Token
  const transaction = await contract.getAllNFTs();

  //Fetch all the details of every NFT from the contract and display
  // 用 allSettled：单个 NFT 的元数据抓不到（IPFS 网关抖动）不该让整个索引失败
  const results = await Promise.allSettled(
    transaction.map(async (i) => {
      var tokenURI = await contract.tokenURI(i.tokenId);
      tokenURI = resolveIpfsUrl(tokenURI);
      let meta = await axios.get(tokenURI);
      meta = meta.data;

      // 价格以链上为准，元数据里的 price 只作为展示参考
      let price = ethers.utils.formatUnits(i.price.toString(), "ether");
      let item = {
        price,
        tokenId: i.tokenId.toNumber(),
        seller: i.seller,
        owner: i.owner,
        image: meta.image,
        name: meta.name,
        description: meta.description,
        // 系列是后加的选填字段，早期铸造的 NFT 元数据里没有，读到 undefined 是正常的
        series: meta.series,
      };
      return item;
    })
  );

  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    console.warn(
      `${failed.length}/${results.length} 个 NFT 的元数据读取失败`,
      failed.map((r) => r.reason?.message)
    );
  }

  return results
    .filter((r) => r.status === "fulfilled")
    .map((r) => r.value);
}
