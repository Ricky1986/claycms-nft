# nft-go2

一个只做两件事的 Go 服务：

1. **接收「制作索引」生成的 JSON，保存到本目录的 `index.json`。**
2. **按 `/ipfs/<CID>` 取内容**：本地没有就先去网关取回来存进 `ipfs_data/<CID>`，
   再把这份文件输出；本地已经有了就直接输出，不再碰网络。

两件事都是「给前端一个固定的本机地址」：索引因为 IPFS 做不到固定地址而搬到这里，
图片则是因为地址里的网关域名被写死在索引里，中间加一层才好换。

## 为什么需要它

`nft-cex` 的「制作索引」原本把 JSON 上传到 Pinata，但 **IPFS 的 CID 是内容哈希**——
内容一变，CID 就跟着变，所以「每次都存到同一个地址」在 IPFS 上做不到。

这个服务把地址换成一个普通的固定 HTTP URL：

```
POST http://127.0.0.1:8787/index.json   保存（覆盖）
GET  http://127.0.0.1:8787/index.json   读取
```

地址永远不变，内容随便更新。

代价是**放弃了内容寻址**：文件在你自己手里，谁能改、改成什么，没有第三方能验证。
IPFS 那套「CID 就是内容的指纹」的性质在这里是没有的。

## 为什么还要代理 /ipfs/&lt;CID&gt;

索引里每个 NFT 的 `image` 是 `https://blush-realistic-chimpanzee-659.mypinata.cloud/ipfs/<CID>`
这样的完整地址——网关域名和 CID 一样被写进了索引。想换网关（换成公共网关、
换成自建网关、或者哪天专用网关的额度用完了）就得重新制作一遍整份索引。

多一个 `/ipfs/<CID>` 之后，取图的地址可以只写相对形式，指向哪台网关由**本服务**
的 `-gateway` 决定，索引里那份不用动：

```
GET http://127.0.0.1:8787/ipfs/QmeyZqutGntLaAg43rthJyKJSjCExcrrXokVircN7wr7Mv
    → 200 image/jpeg，内容取自 https://blush-realistic-chimpanzee-659.mypinata.cloud/ipfs/QmeyZq…
```

### 为什么要落盘，而不是每次转发

第一次访问走两步：从上游取回内容、写进 `ipfs_data/<CID>`，然后输出这份文件。
之后再访问同一个 CID 直接读文件，**不再走网络**——上游网关连不上也照样能出图。

这件事之所以能这么做，是因为 **CID 就是内容哈希**：同一个 CID 的内容永远一样，
本地这份不存在「过期」的可能，第二次去网上取只可能拿到一模一样的字节。
所以这里没有 TTL、没有失效判断、也不需要校验——文件名本身就把内容钉死了。

代价要说清楚：输出的**是本地那份文件**，不是上游这次的响应。这份文件被谁在磁盘上
改过，这个端点发出去的就是改过的东西，没有任何验证手段。想较真就得比对文件哈希
和 CID 是否相符——而现在并没有做这件事。

## 运行

```bash
cd nft-go2
go run .
```

默认监听 `127.0.0.1:8787`，数据目录是当前目录：`index.json` 和缓存目录
`ipfs_data/` 都在它下面（`ipfs_data/` 在启动时自动创建，不需要先建好）。

选项：

| 参数 | 默认值 | 说明 |
|---|---|---|
| `-addr` | `127.0.0.1:8787` | 监听地址。改成 `:8787` 会暴露到局域网 |
| `-dir` | `.` | `index.json` 与 `ipfs_data/` 的保存目录 |
| `-gateway` | `https://blush-realistic-chimpanzee-659.mypinata.cloud` | `/ipfs/<CID>` 的上游网关 |

启动后访问 <http://127.0.0.1:8787/> 会看到当前配置。

## 用法

保存：

```bash
curl -X POST http://127.0.0.1:8787/index.json \
  -H "Content-Type: application/json" \
  -d '[{"tokenId":1,"name":"asd"}]'
```

读取：

```bash
curl http://127.0.0.1:8787/index.json
```

取 IPFS 内容（第一次会写进 `ipfs_data/`，之后就直接读它）：

```bash
curl -O http://127.0.0.1:8787/ipfs/QmeyZqutGntLaAg43rthJyKJSjCExcrrXokVircN7wr7Mv
ls ipfs_data/     # QmeyZqutGntLaAg43rthJyKJSjCExcrrXokVircN7wr7Mv
```

## 接口约定

**`POST /index.json`** — 请求体必须是 **JSON 数组**（就是「制作索引」产出的格式）。

成功返回：

```json
{ "ok": true, "bytes": 139, "records": 3, "savedAt": "...", "path": "..." }
```

失败：

| 状态码 | 原因 |
|---|---|
| 400 | 请求体为空 / 不是合法 JSON / 顶层不是数组 |
| 413 | 请求体超过 32 MiB |
| 405 | 用了 GET/POST/OPTIONS 以外的方法 |

顶层强制要求是数组，是为了挡住一种具体的误用：`pinata.js` 上传时需要把数组包一层
`{pinataContent: [...]}` 外壳，如果哪个调用方把整个外壳发过来，这里会当场报错，
而不是写进去之后让「读取索引」显示成一个对象才发现。

**`GET /index.json`** — 返回保存的文件。还没保存过时返回 404。

严格来说读取不是「保存」必须的，留着是因为它是验证保存成功最直接的手段。
不需要的话删掉 `main.go` 里 `save` 之外的 `serve` 分支即可，不影响保存。

**`GET /ipfs/<CID>`** — 输出 `ipfs_data/<CID>` 的内容，本地没有就先去上游取回来存下。

| 情况 | 结果 |
|---|---|
| `ipfs_data/<CID>` 已存在 | 200 + 文件内容，**不访问网络** |
| 本地没有 | 取回 200 的内容 → 落盘 → 输出这份文件 |
| CID 没 pin / 格式不合法 | 上游的 403 / 400 原样透传，**不落盘** |
| 内容超过 64 MiB | 413，不落盘（不设上限的话，随便一个 CID 都能把磁盘灌满） |
| 上游连不上或超时（60s） | 502 |
| CID 不是一个合法的路径段（空、含 `/`、`.`、`:`…） | 400 |
| GET / HEAD / OPTIONS 以外的方法 | 405 |

上游的状态码照搬不改写：上游说 403（没 pin），对调用方来说就是这个地址没内容，
这时候回一个 200 或者说成 500，都会把真实原因盖掉。

**错误响应不落盘**是必须的：以 CID 命名的文件一旦落下来，下次请求就会被当成
「本地已有」直接发出去——磁盘上留的是一份错误页，而不是那个 CID 的内容。

HEAD 在**未命中缓存**时只把上游的元信息透传回去（不下载、不落盘，为一个 HEAD
拉一份几百 KB 的文件没有道理）；命中缓存时和 GET 走同一个出口。预检的
`Access-Control-Allow-Methods` 里也列了 HEAD。

一个已知的小差别：**缓存命中时 `Content-Type` 由内容嗅探决定**。文件名是 CID、
没有扩展名，而这份「一个 CID 一个文件」的存法里没地方记上游给的类型。图片
（这个端点的主要用途）嗅出来和上游说的完全一致；嗅不出来的（比如 JSON 元数据）
会退成 `text/plain`，只有**首次**取回那一次带的是上游的精确类型。

## 实现上的三个要点

**原子写入。** 先写临时文件、`Sync`、再 `rename`，不直接截断覆盖。因为 `index.json`
是读取端唯一的数据源，写到一半失败留下半截 JSON 的话，「读取索引」会直接坏掉。
同目录 rename 在 Windows 上也是原子的（Go 内部用 `MoveFileEx` +
`MOVEFILE_REPLACE_EXISTING`）。

缓存的 `<CID>` 文件同理，而且后果更隐蔽：半截的文件会被当成完整内容发出去，
又因为「本地已有就不再取」的逻辑，这个坏文件会一直留在那儿。两个写入点共用
`writeAtomic` 这一个实现，差别只在传不传大小上限。

**CORS 与预检。** 前端在 `:3000`、服务在 `:8787`，是跨源请求；`Content-Type:
application/json` 又会触发预检 `OPTIONS`，所以 `Access-Control-Allow-Origin` /
`-Methods` / `-Headers` 三个头都得给，预检也要单独应答。

**代理的上游地址是拼出来的，不是用户给的。** `/ipfs/` 后面那段只当作路径，
拼到启动时解析好的网关 URL 上；绝不用 `http.Get(r.URL.Path)` 那种写法——
那等于开了个能请求任意主机的代理。

这一段同时还是 `ipfs_data/` 下的**文件名**，所以字符集卡在 CID 实际会用到的
`[0-9A-Za-z]`。这一个条件就挡掉了 `/`（穿越）、`.`（相对路径）、`:`（NTFS 数据流）
和 Windows 文件名里的各种麻烦字符，剩下的保留设备名（`CON`、`NUL`、`COM1`…）
单独再挡一道——写 `NUL` 不会报错，而是写到设备上去。

响应头也不整份复制，只挑 `Content-Type` / `Content-Length` / `Cache-Control` /
`ETag` / `Last-Modified` 转发。上游响应里也带着 `Access-Control-Allow-Origin`，
整套复制下来会和 `setCORS` 设的那份重复，而重复的 CORS 头浏览器判为无效。

## 依赖

只用标准库，没有第三方依赖，不需要联网拉模块。

## 和 nft-cex 的对接

前端两侧都已经接上这个服务：

- **「制作索引」** 把 JSON 直接 POST 过来（不再传 Pinata）。数组原样发送，
  不再需要 Pinata 时代那层 `{pinataContent: [...]}` 外壳——发外壳会被这里 400 拒掉。
- **「读取索引」** GET 这个地址。
- **图片** 目前还直连专用网关（索引里的 `image` 就是完整地址），
  `/ipfs/<CID>` 这个入口暂时没有前端调用方。它先摆在这里，
  前端哪天改成写相对地址，索引里那份就不用跟着网关一起变。

两边共用 `nft-cex/src/indexStore.js` 里的同一个 `BACKEND_SERVER`，所以「存到哪」和
「从哪读」不会各写一份然后悄悄对不上。

地址可以用环境变量覆盖（和 `REACT_APP_RPC_URL` 一个路子）。配的是**基址**，
`/index.json` 这条路径由 `indexStore.js` 拼上去：

```
REACT_APP_BACKEND_SERVER=http://127.0.0.1:8787
```

**这是必填项**：前端侧没有兜底默认值，不设的话请求会打到前端页面自己的源上。

注意：每个 NFT **自己**的元数据仍然走 Pinata 上 IPFS（那部分是铸造时写进链上的，
本来也改不了）。只有「索引」改到了这里。
