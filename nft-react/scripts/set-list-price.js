// 改合约的挂牌费 listPrice。只有合约 owner 调得动。
//
// 为什么值得单独一个脚本：listPrice 不是押金，是**实打实花掉的钱**。
// createToken 要求 msg.value 精确等于 listPrice，这笔钱留在合约里，
// 只在成交时转给合约 owner（见 NFTMarketplace.sol 的 executeSale）——
// 上架者自己拿不回来。所以它直接决定上架成本：
// 40 件时，0.01 和 0 差 0.4 ETH。
//
// 用法（不传就是不改，避免手滑把费率清零）：
//   LIST_PRICE=0 npx hardhat run scripts/set-list-price.js
//   LIST_PRICE=0.01 npx hardhat run scripts/set-list-price.js   # 改回去

const { ethers } = require("hardhat");

async function main() {
  const raw = process.env.LIST_PRICE;
  if (raw === undefined || raw === "") {
    throw new Error("请显式指定 LIST_PRICE，例如 LIST_PRICE=0 npx hardhat run scripts/set-list-price.js");
  }
  const next = ethers.utils.parseEther(raw);

  const [signer] = await ethers.getSigners();
  if (!signer) throw new Error("没有可用账户，请在 .env 里设置 PRIVATE_KEY");

  const M = require("../src/Marketplace.json");
  const contract = new ethers.Contract(M.address, M.abi, signer);

  const owner = await contract.owner();
  if (owner.toLowerCase() !== signer.address.toLowerCase()) {
    throw new Error(`updateListPrice 只有 owner 能调。owner=${owner}，当前账户=${signer.address}`);
  }

  const current = await contract.getListPrice();
  console.log(`合约      : ${M.address}`);
  console.log(`账户      : ${signer.address}`);
  console.log(`当前费率  : ${ethers.utils.formatEther(current)} ETH`);
  console.log(`目标费率  : ${ethers.utils.formatEther(next)} ETH`);

  if (current.eq(next)) {
    console.log("\n费率已经是目标值，不用发交易");
    return;
  }

  const tx = await contract.updateListPrice(next);
  const receipt = await tx.wait();

  const after = await contract.getListPrice();
  console.log(`\n✅ 已更新，gasUsed ${receipt.gasUsed.toString()}，交易 ${receipt.transactionHash}`);
  console.log(`   链上确认的费率：${ethers.utils.formatEther(after)} ETH`);
}

main().catch((e) => {
  console.error("\n❌ 失败：", e.message);
  process.exit(1);
});
