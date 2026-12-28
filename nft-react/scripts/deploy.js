const { ethers, network } = require("hardhat");
const fs = require("fs");
const path = require("path");

const EXPLORERS = {
  sepolia: "https://sepolia.etherscan.io",
};

async function deploy() {
  const [deployer] = await ethers.getSigners();

  // 没配私钥时报得明白一点,否则 hardhat 的报错很难懂
  if (!deployer) {
    throw new Error(
      `网络 "${network.name}" 没有可用账户。请在 .env 里设置 PRIVATE_KEY 后重试。`
    );
  }

  if (deployer) {
    const balance = await deployer.getBalance();
    console.log(`部署账户: ${deployer.address}`);
    console.log(`账户余额: ${ethers.utils.formatEther(balance)} ETH`);
    // 合约部署本身很便宜,但挂牌还要额外付 listPrice,余额太低提示一下
    if (balance.lt(ethers.utils.parseEther("0.02"))) {
      console.warn("⚠️  余额偏低,建议至少 0.1 ETH(部署 + 挂牌费)");
    }
  }

  const _contract = await ethers.getContractFactory("NFTMarketplace");
  const _nftMarket = await _contract.deploy();
  await _nftMarket.deployed();

  const listPrice = await _nftMarket.getListPrice();
  const expected = ethers.utils.parseEther("0.01");
  if (!listPrice.eq(expected)) {
    // 只是健康检查,合约已经部署成功了,不该因此让脚本失败
    console.warn(
      `⚠️  listPrice 是 ${ethers.utils.formatEther(listPrice)} ETH,与预期的 0.01 不符`
    );
  }

  const data = {
    address: _nftMarket.address,
    abi: JSON.parse(_nftMarket.interface.format("json")),
  };
  // 用绝对路径,避免从别的目录调用时写到错误的位置
  const outPath = path.join(__dirname, "..", "src", "Marketplace.json");
  fs.writeFileSync(outPath, JSON.stringify(data));

  const explorer = EXPLORERS[network.name];
  console.log(`\n✅ NFTMarketplace 已部署到 ${network.name}`);
  console.log(`   地址: ${_nftMarket.address}`);
  if (explorer) {
    console.log(`   浏览器: ${explorer}/address/${_nftMarket.address}`);
  }
  console.log(`   地址已写入 ${outPath}`);
}

deploy()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
