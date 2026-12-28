# 单镜像：前端构建产物 + Go 服务，最终只有一个容器。
#
# Go 进程同时提供：
#   /            前端静态文件（SPA 路由回退到 index.html）
#   /index.json  索引的保存（POST）与读取（GET）
#   /ipfs/<CID>  IPFS 网关代理，本地缓存到 -dir 指定的目录
#
# 前端在宿主机上先构建（docker-push.sh 会自动做）：
#   cd nft-react && npm run build
# 这样不用在镜像里重新 npm ci，构建快很多。
# 直接 docker compose build 之前，先确认 nft-react/build/index.html 存在。
#
# 构建（项目根目录）：
#   docker build -t claycms-nft:latest .
#
# 日常用 docker-push.sh 构建并推送到腾讯云 TCR。

# ── 后端：Go 静态二进制 ────────────────────────────────────────────────
FROM golang:1.24-alpine AS build

ENV CGO_ENABLED=0 GOTOOLCHAIN=local

WORKDIR /src
COPY nft-go/go.mod ./
COPY nft-go/main.go ./
RUN go build -trimpath -ldflags="-s -w" -o /out/nft-go .

# ── 运行镜像 ───────────────────────────────────────────────────────────
FROM alpine:3.20

ENV TZ=Asia/Shanghai

# ca-certificates 给 /ipfs/ 代理访问 HTTPS 网关；tzdata 给日志时区
RUN apk add --no-cache ca-certificates tzdata

WORKDIR /app
COPY --from=build /out/nft-go /usr/local/bin/nft-go
COPY nft-react/build /app/web
RUN mkdir -p /app/data

EXPOSE 8787

# / 返回 index.html，HTTP 200 即视为健康
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -qO- http://127.0.0.1:8787/ >/dev/null || exit 1

# -dir /app/data：index.json 与 ipfs_data/ 的持久化目录（compose 里 bind mount）
# -static /app/web：前端构建产物
ENTRYPOINT ["/usr/local/bin/nft-go"]
CMD ["-addr", "0.0.0.0:8787", "-dir", "/app/data", "-static", "/app/web"]
