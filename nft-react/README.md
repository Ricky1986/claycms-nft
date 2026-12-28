# NFTMarket

## 业务介绍

### 角色

- NFT 买家
- NFT 卖家
- NFT 市场管理员

### 场景

- NFT 买家可以查看 NFT，并购买 NFT
- NFT 卖家可以查看自己的 NFT，并售卖 NFT
- NFT 市场管理员可以修改策展价

## 项目部署

本项目只连接 **Sepolia** 测试网（以太坊），不使用 Hardhat 本地链。

### 环境变量

所有配置集中在项目根目录的 `.env`（已被 `.gitignore` 忽略，不会提交）。
从模板开始：`cp .env.example .env`，然后填入真实值。

| 变量 | 用途 |
|---|---|
| `PRIVATE_KEY` | 部署合约用的钱包私钥 |
| `SEPOLIA_RPC_URL` | Alchemy 的 Sepolia RPC，留空则回退到公共 RPC |
| `REACT_APP_PINATA_KEY` / `_SECRET` | IPFS 图床上传凭据 |
| `REACT_APP_CHAIN_ID` / `_CHAIN_NAME` | 前端要切换到的目标链（默认 Sepolia） |
| `REACT_APP_BLOCK_EXPLORER_URL` | 区块浏览器地址 |
| `REACT_APP_RPC_URL` | 前端只读查询用的 RPC |

> ⚠️ **`PRIVATE_KEY` 绝对不要写成 `REACT_APP_PRIVATE_KEY`。**
> Create React App 会把所有 `REACT_APP_*` 变量的值**内联进浏览器 bundle**，加了前缀等于把部署私钥公开发布到前端。

### 项目环境准备

1.  nodejs、hardhat
2.  依赖安装 `npm install`
3.  [创建 pinata 账号](https://app.pinata.cloud/)
    （创建 pinata 账号使用 ipfs 服务用于上传 NFT 图片）
4.  [创建 apikey](https://app.pinata.cloud/developers/api-keys)
    ![apikey](./screenshot/1.png)

    选择下面两个服务，创建 apikey
    ![create apikey](./screenshot/2.png)

    保存你的 JWT（项目用）、apikey、api_secret
    ![jwt](./screenshot/3.png)

    把 apiKey,apiSecret 写到.env 中，形如
    REACT_APP_PINATA_KEY=xxxx
    REACT_APP_PINATA_SECRET=xxxx

### 部署到 Sepolia 测试网

1. **申请 RPC**：注册 [Alchemy](https://www.alchemy.com/)，新建一个 Sepolia app，复制 HTTPS RPC URL，填入 `.env` 的 `SEPOLIA_RPC_URL` 和 `REACT_APP_RPC_URL`（两处同一个值）。
2. **准备测试钱包**：新建一个**专用**钱包并导出私钥（不要用主钱包），填入 `PRIVATE_KEY`。
3. **领测试币**：[Sepolia 水龙头](https://www.alchemy.com/faucets/ethereum-sepolia)，建议至少 0.1 ETH —— 合约部署要 gas，之后每挂一个 NFT 还要额外付 `listPrice`（默认 0.01 ETH）。
4. **配置 Pinata**：见上文「项目环境准备」中的 Pinata 步骤，把 key 填进 `.env`。
5. **部署合约**：

   ```bash
   npm run deploy:sepolia
   ```

   控制台会打印部署地址和 Etherscan 链接，并把地址写入 `src/Marketplace.json` —— 前端就是从这里读合约地址的。到 Etherscan 上确认合约已创建。

6. **启动前端**：`npm start`，点 Connect Wallet —— MetaMask 会自动提示切到（或添加）Sepolia。

> 前端用 Firebase Hosting 部署（`firebase.json` 已配好，`public` 指向 `build`）。
> 注意 CRA 的 `REACT_APP_*` 是**构建期内联**的，所以 `npm run build` 之前 `.env` 必须已经配好。
