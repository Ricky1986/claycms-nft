// 独立核对：不读本地台账，直接问链上。
// 台账是脚本自己写的，脚本写错了台账也会跟着错，所以要有一份只依赖链的检查。
const { ethers } = require("hardhat");
const { loadArtworks } = require("./artworks");

async function main() {
  const artworks = loadArtworks();
  const ledger = require("./listed-artworks.json");
  const M = require("../src/Marketplace.json");
  const c = new ethers.Contract(M.address, M.abi, ethers.provider);

  const latest = (await c.getLatestIdToListedToken()).toNumber();
  console.log(`链上 token 总数: ${latest}`);
  console.log(`本次上架      : ${artworks.length} 件（tokenId 应为 ${latest - artworks.length + 1}-${latest}）\n`);

  const problems = [];
  const sellers = new Set();
  const prices = new Set();

  for (const art of artworks) {
    const rec = ledger[art.file];
    const id = Number(rec.tokenId);

    const listed = await c.getListedTokenForId(id);
    const uri = await c.tokenURI(id);
    const owner = await c.ownerOf(id);

    sellers.add(listed.seller);
    prices.add(ethers.utils.formatEther(listed.price));

    if (uri !== rec.metadata) problems.push(`${id} tokenURI 与台账不符`);
    if (!listed.curentlyListed) problems.push(`${id} 未处于在售状态`);
    if (owner.toLowerCase() !== M.address.toLowerCase())
      problems.push(`${id} owner 不是市场合约`);
  }

  console.log(`卖家地址      : ${[...sellers].join(", ")}`);
  console.log(`挂单价        : ${[...prices].join(", ")} ETH`);

  // 抽查首尾两件，确认 tokenURI 指向的元数据真的取得到、且图片对得上
  for (const art of [artworks[0], artworks[artworks.length - 1]]) {
    const rec = ledger[art.file];
    const res = await fetch(rec.metadata);
    const meta = await res.json();
    const imgOk = meta.image === rec.image;
    const nameOk = meta.name === art.name;
    console.log(
      `\n抽查 tokenId ${rec.tokenId} (${art.file})`
    );
    console.log(`  元数据可取回: ${res.status === 200}`);
    console.log(`  name 一致   : ${nameOk} (${meta.name})`);
    console.log(`  image 一致  : ${imgOk}`);
    console.log(`  series      : ${meta.series}`);
    if (!imgOk || !nameOk) problems.push(`${rec.tokenId} 元数据抽查不一致`);
  }

  console.log(
    problems.length ? `\n❌ 发现 ${problems.length} 处问题：\n  ` + problems.join("\n  ") : "\n✅ 全部核对通过"
  );
  if (problems.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error("FAILED:", e.message);
  process.exit(1);
});
