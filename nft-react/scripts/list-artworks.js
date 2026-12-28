// 把 nft-zh-site/assets/art 里的 40 件作品实际上架到 Sepolia 市场合约。
//
// 分两步，副作用性质完全不同，所以默认只做第一步：
//
//   1) 图片 + 元数据上 Pinata(IPFS)  —— 对外发布，但免费、可重跑
//   2) createToken 写链             —— 每件要付 0.01 ETH 挂牌费 + gas，不可撤销
//
// 用法（开关走环境变量：hardhat run 不把这个位置之后的参数透传给脚本，
// 而环境变量在 bash 和 PowerShell 下都好写）：
//
//   npx hardhat run scripts/list-artworks.js                    # 只传 IPFS
//   LIST_MINT=1 npx hardhat run scripts/list-artworks.js        # 传 IPFS 并上链
//   LIST_LIMIT=5 LIST_MINT=1 npx hardhat run scripts/list-artworks.js
//
//   PowerShell 里设环境变量：$env:LIST_MINT=1; npx hardhat run scripts/list-artworks.js
//
// 进度记在 scripts/listed-artworks.json：重跑时传过的不再传、铸过的不再铸。
// 没有这份记录，脚本重跑一次就会把 40 件上成 80 件——链上多发一笔就撤不回来。
//
// 注意合约的 createToken 要求 msg.value 精确等于 listPrice，而这笔钱**不退**：
// 它留在合约里，只在成交时转给合约 owner（见 NFTMarketplace.sol 的 executeSale）。
// 所以挂牌费是实打实花掉的成本，不是押金。

const fs = require("fs");
const path = require("path");
const axios = require("axios");
const FormData = require("form-data");
const { ethers } = require("hardhat");

const { loadArtworks } = require("./artworks");

const LEDGER_PATH = path.join(__dirname, "listed-artworks.json");
const RECEIPT_DIR = path.join(__dirname, "receipts");

// 与链上已有那 4 件保持一致。链上价格是 createToken 的入参，
// 元数据里这份只是给人看的副本，两边必须同源，否则卡片和合约对不上。
const PRICE_ETH = "0.01";

// 估不出 gas 时的兜底（余额不足时 estimateGas 会直接 OutOfFunds）。
// ERC721 铸造 + URI 存储 + 挂牌结构体，实测量级在 20 万上下。
const GAS_FALLBACK = 250000;

const PINATA_FILE_URL = "https://api.pinata.cloud/pinning/pinFileToIPFS";
const PINATA_JSON_URL = "https://api.pinata.cloud/pinning/pinJSONToIPFS";
const GATEWAY = "https://gateway.pinata.cloud/ipfs/";

// 「1」「true」「yes」都算开；空值和未设置都算关
const flag = (name) => ["1", "true", "yes"].includes(String(process.env[name] || "").toLowerCase());

const DO_MINT = flag("LIST_MINT");
const LIMIT = process.env.LIST_LIMIT ? Number(process.env.LIST_LIMIT) : Infinity;
if (!(LIMIT > 0)) {
  throw new Error("LIST_LIMIT 需要是一个正整数");
}

function loadLedger() {
  if (!fs.existsSync(LEDGER_PATH)) return {};
  return JSON.parse(fs.readFileSync(LEDGER_PATH, "utf8"));
}

function saveLedger(ledger) {
  fs.writeFileSync(LEDGER_PATH, JSON.stringify(ledger, null, 2) + "\n");
}

function pinataHeaders() {
  const key = process.env.REACT_APP_PINATA_KEY;
  const secret = process.env.REACT_APP_PINATA_SECRET;
  if (!key || !secret) {
    throw new Error(
      "缺少 REACT_APP_PINATA_KEY / REACT_APP_PINATA_SECRET，无法上传到 Pinata（见 .env）"
    );
  }
  return { pinata_api_key: key, pinata_secret_api_key: secret };
}

// 网络抖动不该让整批停在上传阶段，重试几次再放弃。
// 每次重试都是幂等的：Pinata 按内容去重，同一张图重复 pin 不会产生两个 CID。
async function withRetry(label, fn, attempts = 3) {
  let lastErr;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      const detail = e.response ? `${e.response.status} ${JSON.stringify(e.response.data)}` : e.message;
      console.warn(`  ${label} 第 ${i}/${attempts} 次失败：${detail}`);
      if (i < attempts) await new Promise((r) => setTimeout(r, 2000 * i));
    }
  }
  throw lastErr;
}

async function uploadFile(absPath, name) {
  const data = new FormData();
  data.append("file", fs.createReadStream(absPath));
  data.append("pinataMetadata", JSON.stringify({ name }));

  const res = await axios.post(PINATA_FILE_URL, data, {
    maxBodyLength: "Infinity",
    // node 下必须用 form-data 自己算出的 header（含 boundary），
    // 浏览器里 pinata.js 那套手写 boundary 的写法在这里反而会传坏文件
    headers: { ...data.getHeaders(), ...pinataHeaders() },
  });
  return GATEWAY + res.data.IpfsHash;
}

async function uploadJSON(body) {
  const res = await axios.post(PINATA_JSON_URL, body, {
    headers: { "Content-Type": "application/json", ...pinataHeaders() },
  });
  return GATEWAY + res.data.IpfsHash;
}

async function main() {
  const artworks = loadArtworks().slice(0, LIMIT);
  const ledger = loadLedger();

  const [signer] = await ethers.getSigners();
  if (!signer) throw new Error("没有可用账户，请在 .env 里设置 PRIVATE_KEY");

  const Marketplace = require("../src/Marketplace.json");
  const contract = new ethers.Contract(Marketplace.address, Marketplace.abi, signer);
  const listPrice = await contract.getListPrice();
  const price = ethers.utils.parseEther(PRICE_ETH);

  const alreadyMinted = artworks.filter((a) => ledger[a.file]?.tokenId).length;
  console.log(`合约      : ${Marketplace.address}`);
  console.log(`上架账户  : ${signer.address}`);
  console.log(`作品      : ${artworks.length} 件（其中 ${alreadyMinted} 件已上链）`);
  console.log(`挂牌价    : ${PRICE_ETH} ETH / 件`);
  console.log(`模式      : ${DO_MINT ? "上传 IPFS 并上链" : "只上传 IPFS（LIST_MINT=1 才发交易）"}`);
  console.log("");

  // ---------- 第 1 步：IPFS ----------
  console.log("=== 上传到 Pinata ===");
  for (const art of artworks) {
    const rec = (ledger[art.file] = ledger[art.file] || {});
    rec.series = art.series;
    rec.name = art.name;
    rec.source = art.file;

    if (!rec.image) {
      process.stdout.write(`  [${art.file}] 图片… `);
      rec.image = await withRetry(`${art.file} 图片`, () =>
        uploadFile(art.absPath, `${art.series} - ${art.name}`)
      );
      console.log(rec.image);
      saveLedger(ledger);
    }

    if (!rec.metadata) {
      process.stdout.write(`  [${art.file}] 元数据… `);
      const body = {
        name: art.name,
        description: art.description,
        // series 是选填字段，前端读取侧按「可能不存在」处理（见 src/series.js）。
        // 这里每件都有系列，所以一律写上。
        series: art.series,
        price: PRICE_ETH,
        image: rec.image,
      };
      rec.metadata = await withRetry(`${art.file} 元数据`, () => uploadJSON(body));
      console.log(rec.metadata);
      saveLedger(ledger);
    }
  }

  if (!DO_MINT) {
    console.log(`\n✅ IPFS 上传完成，进度已写入 ${LEDGER_PATH}`);
    console.log("   确认无误后设 LIST_MINT=1 再跑一次上链（会产生真实交易）");
    return;
  }

  // ---------- 第 2 步：上链 ----------
  const pending = artworks.filter((a) => !ledger[a.file].tokenId);
  if (pending.length === 0) {
    console.log("\n✅ 这批作品都已经上链，没有需要铸造的");
    return;
  }

  // 先算钱。算不出来（余额不足会让 estimateGas 直接 OutOfFunds）就用兜底值，
  // 但宁可估高——估低会让脚本跑到一半没钱。
  let gasPerTx;
  try {
    gasPerTx = await contract.estimateGas.createToken(
      ledger[pending[0].file].metadata,
      price,
      { value: listPrice }
    );
  } catch (e) {
    gasPerTx = ethers.BigNumber.from(GAS_FALLBACK);
    console.log(`\n（gas 估算失败，按 ${GAS_FALLBACK} 兜底：${e.message}）`);
  }

  const feeData = await ethers.provider.getFeeData();
  const gasPrice = feeData.gasPrice || ethers.utils.parseUnits("2", "gwei");
  const perItem = listPrice.add(gasPerTx.mul(gasPrice));
  const needed = perItem.mul(pending.length);
  const balance = await signer.getBalance();

  console.log("\n=== 上链 ===");
  console.log(`待铸造    : ${pending.length} 件`);
  console.log(`单件成本  : ${ethers.utils.formatEther(perItem)} ETH（挂牌费 + gas）`);
  console.log(`共需      : ${ethers.utils.formatEther(needed)} ETH`);
  console.log(`当前余额  : ${ethers.utils.formatEther(balance)} ETH`);

  if (balance.lt(needed)) {
    const short = needed.sub(balance);
    console.log(`\n❌ 余额不足，还差 ${ethers.utils.formatEther(short)} ETH。`);
    console.log("   没有发任何交易。请先充值，或用 LIST_LIMIT 减少件数。");
    console.log(`   充值地址：${signer.address}`);
    process.exitCode = 1;
    return;
  }

  fs.mkdirSync(RECEIPT_DIR, { recursive: true });

  for (const art of pending) {
    const rec = ledger[art.file];
    process.stdout.write(`  [${art.file}] ${art.name} … `);
    const tx = await contract.createToken(rec.metadata, price, { value: listPrice });
    const receipt = await tx.wait();

    // 从回执里读 tokenId 而不是拿返回值：交易重发/替换时返回值不可靠，
    // 而事件是链上事实。event TokenListedSuccess(uint256 indexed tokenId, …)
    const ev = receipt.events.find((e) => e.event === "TokenListedSuccess");
    rec.tokenId = ev.args.tokenId.toString();
    rec.txHash = receipt.transactionHash;
    rec.mintedAt = new Date().toISOString();
    saveLedger(ledger);

    // 回执单独存一份：区块浏览器将来会失效，链上事实的本地凭据留着更稳
    fs.writeFileSync(
      path.join(RECEIPT_DIR, `${rec.tokenId}.json`),
      JSON.stringify({ file: art.file, name: art.name, series: art.series, ...rec }, null, 2) + "\n"
    );

    console.log(`tokenId ${rec.tokenId}  ${receipt.transactionHash}`);
  }

  console.log(`\n✅ 全部完成，记录见 ${LEDGER_PATH}`);
}

main().catch((e) => {
  console.error("\n❌ 失败：", e.message);
  process.exit(1);
});
