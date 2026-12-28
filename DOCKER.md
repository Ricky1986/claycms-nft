# Docker 单镜像部署

只跑一个容器：

| 内容 | 说明 |
| --- | --- |
| 前端 | React 生产构建产物，由 Go 进程直接服务 |
| 后端 | `nft-go`：`/index.json` 的保存/读取、`/ipfs/<CID>` 网关代理 |
| 端口 | 容器内 `8787`，宿主机只绑 `127.0.0.1:8787` |
| 数据 | `nft-go/index.json`、`nft-go/ipfs_data/`，通过 bind mount 持久化 |

前端是 BrowserRouter，`/explorer`、`/nftPage/<tokenId>` 这类路径在磁盘上没有文件，
Go 进程会把它们回退到 `index.html`，直接刷新不会 404。

## 前置

- 构建机：Docker Desktop（`docker-push.sh` 会自动尝试启动）+ Node.js 20 以上。
  前端在宿主机上构建，镜像只装 `nft-react/build/` 的产物，不在容器里重新装依赖。
- 服务器：Docker Engine + Compose v2。
- 构建机上的 `nft-react/.env` 必须存在。里面是 Pinata 密钥、链参数等构建期变量；
  缺了也能构建，但页面里的铸造 / 上传图片功能会用空配置。
- 首次构建时如果 `nft-react/node_modules` 不存在，脚本会自动 `npm ci`。

## 本机构建并推送到 TCR

在项目根目录（Git Bash）：

```bash
./docker-push.sh
```

脚本依次做：前端 `npm run build` → `docker compose build` → 打标签 → 登录 TCR →
`docker push`。

前端会以同源方式构建（`REACT_APP_BACKEND_SERVER` 置空），请求打到当前域名下的
`/index.json` 和 `/ipfs/`。

> 直接运行 `docker compose build` 也可以，但前提是 `nft-react/build/index.html`
> 已经存在（先手动执行过 `npm run build`）。日常用脚本即可。

默认推到：

```text
ccr.ccs.tencentyun.com/keleiyun/claycms-nft:latest
```

可用环境变量覆盖：

```bash
TCR_REGISTRY=... TCR_NAMESPACE=... TCR_USERNAME=... ./docker-push.sh
```

登录密码交互输入，密码留空则沿用本机已有凭据。

## 服务器首次部署

以 Linux 服务器、部署目录 `/opt/claycms-nft` 为例。

### 1. 建目录并放部署文件

```bash
sudo mkdir -p /opt/claycms-nft
sudo chown "$USER" /opt/claycms-nft
```

在本机项目根目录，把三个文件传上去：

```bash
SERVER=user@你的服务器
scp docker-compose.yml docker-compose.prod.yml docker-pull.sh \
  $SERVER:/opt/claycms-nft/
```

compose 会把服务器上的 `./nft-go` 目录挂进容器的 `/app/data`，先建这个目录：

```bash
ssh $SERVER 'mkdir -p /opt/claycms-nft/nft-go'
```

**镜像里不含运行数据。** 传 `index.json` 可以立即显示现有作品；不传也可以，
首次打开页面时前端会自动从链上抓取并制作一份（和点「制作索引」同一套逻辑）。
自动制作需要构建时的 `REACT_APP_RPC_URL`，或者访客已连接钱包；第一次会比较慢。
IPFS 缓存可选，不传会在首次访问时重新从网关取。

```bash
scp nft-go/index.json $SERVER:/opt/claycms-nft/nft-go/index.json
scp -r nft-go/ipfs_data $SERVER:/opt/claycms-nft/nft-go/ipfs_data
```

全新部署没有这两个数据也不要紧，`ipfs_data/` 会自动创建，第一次保存索引后
`index.json` 才会出现。

### 2. 登录并启动

```bash
ssh $SERVER
cd /opt/claycms-nft
chmod +x docker-pull.sh
./docker-pull.sh
```

脚本会登录 TCR、`docker compose pull`、`up -d --no-build`，最后打印 `docker compose ps`。
私有仓库必须登录；公开仓库可以跳过。

等价的纯命令：

```bash
docker login ccr.ccs.tencentyun.com --username=<腾讯云账号ID>
docker compose -f docker-compose.yml -f docker-compose.prod.yml pull
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --no-build
```

`--no-build` 不能省：基础 compose 里留着 `build:`，不加的话镜像缺失时可能转去本地构建。

### 3. 验证

```bash
curl -I http://127.0.0.1:8787/                 # 200，返回 index.html
curl -s http://127.0.0.1:8787/index.json       # 已有索引时返回数组
docker compose -f docker-compose.yml -f docker-compose.prod.yml ps
```

容器状态应为 `Up (healthy)`。

## 公网访问

compose 只绑回环地址，公网映射指向 `127.0.0.1:8787` 即可。宿主机已有 Nginx 时：

```nginx
server {
    listen 80;
    server_name nft.example.com;

    location / {
        proxy_pass http://127.0.0.1:8787;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
        client_max_body_size 32m;    # 「保存索引」单次上限 32 MiB
    }
}
```

启用了 HTTPS 时记得把 `X-Forwarded-Proto` 一并传下去。

## 数据与持久化

| 宿主机 | 容器内 | 用途 |
| --- | --- | --- |
| `nft-go/index.json` | `/app/data/index.json` | 索引快照，「制作索引」覆盖写入 |
| `nft-go/ipfs_data/` | `/app/data/ipfs_data/` | `/ipfs/<CID>` 取回后的本地缓存 |

整个 `nft-go/` 目录挂进 `/app/data`，和本地 `go run .` 共用同一份数据。
容器以 root 运行，写入的文件在宿主机上也属于 root。备份直接拷这两个路径即可。

## 更新

本机改完代码：

```bash
./docker-push.sh
```

服务器：

```bash
cd /opt/claycms-nft
./docker-pull.sh
```

前端产物在镜像里，所以改任何前端代码都必须重新构建、推送、拉取。

## 前后端分域部署

默认构建时把 `REACT_APP_BACKEND_SERVER` 置空，前端请求同源的 `/index.json` 和
`/ipfs/`。如果页面和 API 不在同一个域，构建前指定：

```bash
REACT_APP_BACKEND_SERVER=https://api.example.com ./docker-push.sh
```

只写基址、不带路径。

## 常见问题

- **前端依赖安装超时**：默认走 `registry.npmmirror.com`，外网环境可以
  `NPM_REGISTRY=https://registry.npmjs.org ./docker-push.sh`。已有 `node_modules`
  时不会重新安装。
- **页面报「读取索引失败：还没有保存过索引」**：后端已经回了 404，前端会自动
  走一遍制作索引；如果仍失败，看浏览器控制台的 `index.json 不存在，正在自动制作索引…`
  后面跟的错误。常见原因是 `REACT_APP_RPC_URL` 没配或 RPC 不可用。也可以把本机的
  `nft-go/index.json` 传到服务器的 `/opt/claycms-nft/nft-go/`，不需要重启容器。
- **页面能开但索引报「连不上索引服务」**：检查 Nginx 是否把 `/index.json` 也转给了
  这个容器；不要只转 `/`。
- **刷新 `/explorer` 404**：宿主机反向代理没有把全部路径转给容器，或直接用了静态
  文件服务器。单镜像里 Go 已经处理回退，把所有请求都 `proxy_pass http://127.0.0.1:8787` 即可。
- **`port is already allocated`**：宿主机 8787 被占用。本地开发时 `go run .` 也用这个
  端口，先停掉开发服务。
- **保存索引报 413**：Nginx 的 `client_max_body_size` 太小，调到 `32m`。
- **镜像拉取失败**：确认 `docker login` 过、TCR 命名空间和镜像名拼写正确
  （`keleiyun/claycms-nft:latest`）。
