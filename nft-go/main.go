// nft-go2 干两件事：
//
//  1. 接收「制作索引」生成的 JSON，落盘到本目录的 index.json。
//     为什么需要它：IPFS 的 CID 是内容哈希，内容一变 CID 就变，所以「每次都存到
//     同一个地址」在 IPFS 上做不到。这个服务把地址固定成一个普通 HTTP URL：
//
//     POST http://127.0.0.1:8787/index.json   ← 「制作索引」上传
//     GET  http://127.0.0.1:8787/index.json   ← 「读取索引」读取
//
//     地址永远不变，内容随便更新。代价是放弃了内容寻址——文件在你自己手里，
//     谁能改、改成什么，都没有人能验证。
//
//  2. 把 /ipfs/<CID> 代理到 IPFS 网关，等于在本机开了一个网关入口：
//
//     GET  http://127.0.0.1:8787/ipfs/<CID>   ← 内容从上游网关取回后原样输出
//
//     索引里存的图片地址是写死的上游网关域名，页面要显示图片就得直连它。
//     多这一层之后，取图的地址可以只写 /ipfs/<CID> 这种相对形式，指向哪个
//     网关由本服务的 -gateway 决定，换网关不用回头去改索引。
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strings"
	"time"
)

const (
	// 文件名写死，不接受调用方指定，这样就不存在路径穿越的问题——
	// 这个服务只能写「保存目录下的 index.json」这一个文件。
	indexFile = "index.json"

	// 索引是整个市场的元信息快照，给足余量；设上限是防止有人往这里灌数据。
	maxBodyBytes = 32 << 20 // 32 MiB

	// /ipfs/ 的默认上游：Pinata 专用网关。索引里的 image 就是指向它，
	// 内容公开、不需要 token（已实测：直接 GET 返回 200 + image/jpeg）。
	// defaultGateway = "https://blush-realistic-chimpanzee-659.mypinata.cloud"
	defaultGateway = "https://gateway.pinata.cloud"

	// 取回的内容按 CID 存到这个子目录（在 -dir 之下）。
	ipfsDataDir = "ipfs_data"

	// 单个 CID 的大小上限，超过就不缓存。随便一个 CID 都能让这个服务往磁盘上
	// 写数据，不设上限的话磁盘会被灌满；演示站的图片都在几百 KB 量级，
	// 64 MiB 已经宽到不可能误伤。
	maxIPFSBytes = 64 << 20 // 64 MiB

	// 取一个 CID 的超时。给的是整段交换的时间，包含把响应体读完并落盘——
	// 图片几百 KB，正常几十毫秒；网关那边真卡住时不能让连接一直挂着。
	ipfsTimeout = 60 * time.Second
)

// errTooLarge 表示内容超过了 maxIPFSBytes。调用方据此回 413，
// 而不是当成一般的写盘失败回 500——两种情况读者要做的事不一样。
var errTooLarge = errors.New("内容超过大小上限")

// 代理用的客户端。超时统一由每次请求的 context 管（见 proxyIPFS），
// 这里不设 Client.Timeout，免得两个超时互相打架、报错时分不清是谁掐的。
// 跟随重定向用默认行为即可：网关偶尔会把请求跳到别的主机名上。
var ipfsClient = &http.Client{}

func main() {
	addr := flag.String("addr", "127.0.0.1:8787", "监听地址")
	dir := flag.String("dir", ".", "index.json 与 ipfs_data/ 的保存目录")
	gateway := flag.String("gateway", defaultGateway, "/ipfs/<CID> 的上游网关")
	static := flag.String("static", "", "前端静态目录（index.html 所在）；为空则不提供静态站点")
	flag.Parse()

	// 提前解析成绝对路径：日志里打绝对路径比 "." 有用得多，
	// 而且能在启动时就发现目录不存在，不用等到第一次保存才报错。
	absDir, err := filepath.Abs(*dir)
	if err != nil {
		log.Fatalf("解析目录失败: %v", err)
	}
	if info, err := os.Stat(absDir); err != nil || !info.IsDir() {
		log.Fatalf("目录不存在或不是目录: %s", absDir)
	}
	path := filepath.Join(absDir, indexFile)

	// 网关地址在启动时解析一次。后面每个请求都基于这份解析结果拼上游 URL，
	// 而不是把用户给的路径直接当成 URL 去请求——那样等于开了个任意地址的
	// 代理（SSRF），请求能被引导到任意主机上。
	gwURL, err := url.Parse(*gateway)
	if err != nil || gwURL.Scheme == "" || gwURL.Host == "" {
		log.Fatalf("网关地址不合法（要形如 https://host）: %s", *gateway)
	}
	// 末尾斜杠统一去掉，拼接时一律写成 根 + "/ipfs/" + CID
	gwURL.Path = strings.TrimSuffix(gwURL.Path, "/")

	// 缓存目录跟着 -dir 走，不再单独开一个参数：索引和它引用的内容放同一棵树里，
	// 部署时只需要记住一个目录。MkdirAll 而不是像 absDir 那样直接报错——
	// 这是服务自己建的子目录，第一次跑时不存在是正常的。
	cacheDir := filepath.Join(absDir, ipfsDataDir)
	if err := os.MkdirAll(cacheDir, 0o755); err != nil {
		log.Fatalf("创建缓存目录失败: %v", err)
	}

	// 静态站点目录。Docker 镜像里由 Dockerfile 放到 /app/web；
	// 留空时保持原来的行为，只提供 index.json 与 /ipfs/ 两个端点。
	staticDir := ""
	if *static != "" {
		p, err := filepath.Abs(*static)
		if err != nil {
			log.Fatalf("解析静态目录失败: %v", err)
		}
		if info, err := os.Stat(p); err != nil || !info.IsDir() {
			log.Fatalf("静态目录不存在或不是目录: %s", p)
		}
		if _, err := os.Stat(filepath.Join(p, "index.html")); err != nil {
			log.Fatalf("静态目录里没有 index.html: %s", p)
		}
		staticDir = p
	}

	mux := http.NewServeMux()

	mux.HandleFunc("/index.json", func(w http.ResponseWriter, r *http.Request) {
		setCORS(w)
		// 预检单独处理：Content-Type: application/json 不是简单请求，
		// 浏览器会先发 OPTIONS，这里不答应它就不会发真正的 POST。
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		switch r.Method {
		case http.MethodPost:
			save(w, r, path)
		case http.MethodGet:
			serve(w, r, path)
		default:
			w.Header().Set("Allow", "GET, POST, OPTIONS")
			http.Error(w, "只支持 GET / POST / OPTIONS", http.StatusMethodNotAllowed)
		}
	})

	// 前缀带斜杠：ServeMux 会把这棵子树整个交给它，/ipfs/ 之下的路径都从这里走。
	mux.HandleFunc("/ipfs/", func(w http.ResponseWriter, r *http.Request) {
		proxyIPFS(w, r, gwURL, cacheDir)
	})

	if staticDir != "" {
		// 单镜像部署：前端构建产物也由这个进程提供。
		// /index.json 和 /ipfs/ 在上面注册得更具体，ServeMux 会优先命中它们；
		// 其余路径都交给静态处理器，找不到文件的路径回退到 index.html。
		mux.Handle("/", staticHandler(staticDir))
	} else {
		// 浏览器直接打开根路径时给个提示，省得看到一个光秃秃的 404。
		mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path != "/" {
				http.NotFound(w, r)
				return
			}
			setCORS(w)
			fmt.Fprintf(w, "nft-go2：保存「制作索引」生成的 JSON，并按需缓存 IPFS 内容\n\n"+
				"  POST http://%s/index.json    保存（覆盖）\n"+
				"  GET  http://%s/index.json    读取\n"+
				"  GET  http://%s/ipfs/<CID>    取 IPFS 内容（首次从上游取回并缓存）\n\n"+
				"保存目录：%s\n"+
				"缓存目录：%s\n"+
				"上游网关：%s\n", *addr, *addr, *addr, absDir, cacheDir, gwURL)
		})
	}

	log.Printf("nft-go2 已启动")
	log.Printf("  保存文件: %s", path)
	log.Printf("  上传/读取: http://%s/index.json", *addr)
	log.Printf("  IPFS 缓存: %s", cacheDir)
	log.Printf("  IPFS 读取: http://%s/ipfs/<CID>  →  %s", *addr, gwURL)
	if staticDir != "" {
		log.Printf("  静态站点: %s", staticDir)
	}

	srv := &http.Server{
		Addr:    *addr,
		Handler: mux,
		// 不给超时的话，一个半开连接就能一直占着 goroutine
		ReadHeaderTimeout: 10 * time.Second,
	}
	if err := srv.ListenAndServe(); err != nil {
		log.Fatal(err)
	}
}

// staticHandler 服务前端构建产物，并把磁盘上不存在的路径回退到 index.html。
//
// 前端用的是 BrowserRouter：/explorer、/collection/<series>、/nftPage/<tokenId>
// 这些只是浏览器里的路由，磁盘上没有对应文件。直接刷新或收藏这些地址时，
// 必须回 index.html 让 React 自己解析，否则会得到一个 404。
func staticHandler(dir string) http.Handler {
	fs := http.Dir(dir)
	files := http.FileServer(fs)

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "只支持 GET / HEAD", http.StatusMethodNotAllowed)
			return
		}

		// CRA 的 /static/ 文件名带内容哈希，内容变了文件名就变，可以长期缓存。
		if strings.HasPrefix(r.URL.Path, "/static/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		}

		name := path.Clean(r.URL.Path)
		if name == "/" {
			name = "/index.html"
		}
		// 只有确实存在的普通文件才交给 FileServer；目录和不存在都回 index.html。
		if f, err := fs.Open(name); err == nil {
			info, statErr := f.Stat()
			f.Close()
			if statErr == nil && !info.IsDir() {
				files.ServeHTTP(w, r)
				return
			}
		}
		serveIndex(w, r, fs)
	})
}

// serveIndex 输出 index.html，作为前端路由的回退。
func serveIndex(w http.ResponseWriter, r *http.Request, fs http.FileSystem) {
	f, err := fs.Open("/index.html")
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()

	info, err := f.Stat()
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	// index.html 引用的是带哈希的静态文件，本身不能长缓存，否则发版后拿不到新入口。
	w.Header().Set("Cache-Control", "no-cache")
	http.ServeContent(w, r, "index.html", info.ModTime(), f)
}

// save 接收请求体并覆盖写入 index.json。
func save(w http.ResponseWriter, r *http.Request, path string) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBodyBytes))
	if err != nil {
		http.Error(w, "读取请求体失败（或超过 32MiB 上限）: "+err.Error(),
			http.StatusRequestEntityTooLarge)
		return
	}
	if len(body) == 0 {
		http.Error(w, "请求体为空", http.StatusBadRequest)
		return
	}

	// 两道校验。先验合法 JSON，再验顶层是数组。
	// 顶层必须是数组，因为「制作索引」产出的就是数组；如果有人把
	// {pinataContent:[...]} 那个外壳整个发过来，在这里就挡住，
	// 而不是写进去之后让「读取索引」显示成一个对象才发现。
	if !json.Valid(body) {
		http.Error(w, "请求体不是合法 JSON", http.StatusBadRequest)
		return
	}
	var records []json.RawMessage
	if err := json.Unmarshal(body, &records); err != nil {
		http.Error(w, "索引顶层必须是 JSON 数组", http.StatusBadRequest)
		return
	}

	// 大小上限这里传 0：body 已经被上面的 MaxBytesReader 卡在 32MiB 以内了，
	// 再卡一道是重复的（写出上限属于 /ipfs/ 那边的事）。
	if _, err := writeAtomic(path, bytes.NewReader(body), 0); err != nil {
		log.Printf("保存失败: %v", err)
		http.Error(w, "保存失败: "+err.Error(), http.StatusInternalServerError)
		return
	}

	log.Printf("已保存 %s：%d 字节，%d 条记录", path, len(body), len(records))
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"bytes":   len(body),
		"records": len(records),
		"savedAt": time.Now().Format(time.RFC3339),
		"path":    path,
	})
}

// serve 把保存下来的 index.json 原样返回。
//
// 用户要求这个项目「唯一作用是保存」，读取严格说是额外的。留着它的理由是
// 它是验证「保存成功了」最直接的手段，也是「读取索引」接下来要接的地址。
// 不需要的话删掉这个 case 和 serve 函数即可，不影响保存功能。
func serve(w http.ResponseWriter, r *http.Request, path string) {
	f, err := os.Open(path)
	if err != nil {
		if os.IsNotExist(err) {
			http.Error(w, "还没有保存过索引", http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	defer f.Close()

	info, err := f.Stat()
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	// ServeContent 会按 .json 后缀设 Content-Type，并自动处理
	// Range 和 If-Modified-Since；modtime 用文件真实的修改时间，
	// 这样每次覆盖保存之后 ETag/Last-Modified 都会跟着变。
	http.ServeContent(w, r, indexFile, info.ModTime(), f)
}

// proxyIPFS 处理 GET /ipfs/<CID>，分两步：
//
//	step1  本地没有就先去上游网关把内容取回来，存成 ipfs_data/<CID>
//	step2  输出 ipfs_data/<CID> 的内容
//
// 本地已经有这份文件时跳过 step1，直接 step2。这不是「优化」，是这件事能成立的
// 前提：CID 是内容哈希，同一个 CID 的内容永远一样，本地这份不存在过期的可能，
// 再去网上取一遍只可能拿到一模一样的字节。所以缓存没有过期和失效要处理，
// 也不需要 TTL——文件名本身就把内容钉死了。
//
// 代价要说清楚：输出的是**本地那份文件**，不是上游这次的响应。也就是说这份
// 文件被谁在磁盘上改过，这个端点发出去的就是改过的东西，没有校验手段。
// （这正是放弃内容寻址的代价；真在意的话应该去比对文件哈希和 CID 是否相符。）
func proxyIPFS(w http.ResponseWriter, r *http.Request, gwURL *url.URL, cacheDir string) {
	setCORS(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	// 只放行 GET / HEAD：这个端点没有可写的东西，其他方法放过去只会让上游
	// 返回一个 405，不如在这里就挡掉。
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD, OPTIONS")
		http.Error(w, "只支持 GET / HEAD / OPTIONS", http.StatusMethodNotAllowed)
		return
	}

	// r.URL.Path 已经解码过了，去掉前缀就是 CID 本身。
	cid := strings.TrimPrefix(r.URL.Path, "/ipfs/")
	if !validCID(cid) {
		http.Error(w, "用法：/ipfs/<CID>", http.StatusBadRequest)
		return
	}
	local := filepath.Join(cacheDir, cid)

	// step2（缓存命中）：本地有就直接输出，全程不碰网络。
	if info, err := os.Stat(local); err == nil && info.Mode().IsRegular() {
		serveLocal(w, r, cid, local)
		return
	}

	// step1：上游 URL 只换路径，主机和协议固定用 -gateway 指定的那个。
	// 拼完的地址一定落在网关这个域里，用户改不了要去请求哪台机器。
	target := *gwURL
	target.Path = gwURL.Path + "/ipfs/" + cid
	target.RawQuery = r.URL.RawQuery // ?download=1 这类参数原样带上

	ctx, cancel := context.WithTimeout(r.Context(), ipfsTimeout)
	defer cancel()
	// 基于 r.Context()：浏览器取消请求（比如图片滚出屏幕）时上游请求跟着取消，
	// 不会留一个还在下载的 goroutine。

	req, err := http.NewRequestWithContext(ctx, r.Method, target.String(), nil)
	if err != nil {
		http.Error(w, "构造上游请求失败: "+err.Error(), http.StatusInternalServerError)
		return
	}

	resp, err := ipfsClient.Do(req)
	if err != nil {
		log.Printf("转发失败 %s: %v", target.String(), err)
		// 502 而不是 500：出问题的是上游，本服务本身是好的。
		http.Error(w, "读取上游网关失败: "+err.Error(), http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		// 上游说这个 CID 取不到（403 没 pin / 400 格式不合法），照搬状态码和内容。
		// 这类响应不落盘——磁盘上留一份「错误」以 CID 命名，下次就会被当成内容发出去。
		passthrough(w, resp)
		return
	}

	// HEAD 只问元信息，不为它下载并落一份盘；上游的 Content-Length 直接透传。
	if r.Method == http.MethodHead {
		passthrough(w, resp)
		return
	}

	n, err := writeAtomic(local, resp.Body, maxIPFSBytes)
	if err == errTooLarge {
		log.Printf("内容超过上限，不缓存 %s", target.String())
		http.Error(w, fmt.Sprintf("内容超过 %d MiB 上限，不缓存", maxIPFSBytes>>20),
			http.StatusRequestEntityTooLarge)
		return
	}
	if err != nil {
		log.Printf("写入缓存失败 %s: %v", local, err)
		http.Error(w, "写入缓存失败: "+err.Error(), http.StatusInternalServerError)
		return
	}
	log.Printf("已缓存 %s：%d 字节", local, n)

	// step2：输出刚存下的这份文件，而不是把内存里的响应体转出去。
	// 两个分支因此走的是同一个出口，返回的头和状态也就不会有差别。
	// 类型先按上游给的设上：文件名是 CID、没有扩展名，ServeContent 只能嗅探，
	// 图片嗅得准，JSON 这类嗅不出来会退成 text/plain。
	if ct := resp.Header.Get("Content-Type"); ct != "" {
		w.Header().Set("Content-Type", ct)
	}
	serveLocal(w, r, cid, local)
}

// passthrough 把上游响应原样转出去。
//
// 只挑着转发响应头，不用 for k, v := range resp.Header 整体复制：上游也带着
// Access-Control-Allow-Origin 之类的头，整份复制下来会和 setCORS 设的那份重复，
// 而重复的 CORS 头浏览器会直接判为无效。
func passthrough(w http.ResponseWriter, resp *http.Response) {
	for _, h := range []string{"Content-Type", "Content-Length", "Cache-Control", "ETag", "Last-Modified"} {
		if v := resp.Header.Get(h); v != "" {
			w.Header().Set(h, v)
		}
	}
	// 状态码照搬：上游 403（CID 没 pin）对调用方来说就是这个地址没内容，
	// 改写成 200 或 500 都会掩盖真实原因。
	w.WriteHeader(resp.StatusCode)

	// HEAD 的上游响应本来就没有 body，不用为它单独分支。
	if _, err := io.Copy(w, resp.Body); err != nil {
		// 响应头已经发出去了，这时只能记日志——已经没法再改状态码。
		log.Printf("转发中断: %v", err)
	}
}

// serveLocal 输出缓存里那份文件。
//
// 用 ServeContent 而不是 io.Copy：Range、If-Modified-Since（304）、HEAD 都由它
// 处理，和 serve() 输出 index.json 是同一套。文件没扩展名，类型靠内容嗅探
// （调用方可以先设好 Content-Type 覆盖它）。
func serveLocal(w http.ResponseWriter, r *http.Request, name, path string) {
	f, err := os.Open(path)
	if err != nil {
		http.Error(w, "读取缓存文件失败: "+err.Error(), http.StatusInternalServerError)
		return
	}
	defer f.Close()

	info, err := f.Stat()
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	http.ServeContent(w, r, name, info.ModTime(), f)
}

// validCID 判断 /ipfs/ 后面那一段能不能当 CID 用。
//
// 这一段有两个身份：拼到上游 URL 上的路径、以及 ipfs_data/ 下的文件名。
// 两个身份都要求它**只是**一个路径段，所以字符集卡在 CID 实际会用到的
// [0-9A-Za-z]（base58 的 CIDv0、base32 的 CIDv1 都落在这个范围内）。
// 这一个条件就同时挡住了：
//
//	"/"  路径穿越，以及往缓存目录之外写文件
//	"."  相对路径，同上
//	":"  NTFS 数据流（ipfs_data/Qm...:x 会写成另一条流）
//	控制字符、空格、通配符等 Windows 文件名里的麻烦字符
//
// 剩下唯一能钻过字符集的是 Windows 的保留设备名（CON、NUL、COM1…），
// 单独再挡一道——写 "NUL" 不会报错，而是写到设备上去。
func validCID(cid string) bool {
	// CIDv0 是 46 字符，CIDv1 到 100 上下；留点余量，太长的直接不当 CID。
	if cid == "" || len(cid) > 128 {
		return false
	}
	for i := 0; i < len(cid); i++ {
		c := cid[i]
		if (c >= '0' && c <= '9') || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') {
			continue
		}
		return false
	}
	return !isReservedName(cid)
}

// isReservedName 判断是不是 Windows 的保留设备名。
func isReservedName(s string) bool {
	u := strings.ToUpper(s)
	switch u {
	case "CON", "PRN", "AUX", "NUL":
		return true
	}
	// COM1-9 / LPT1-9：都是「三个字母 + 一位数字」
	if len(u) == 4 && (strings.HasPrefix(u, "COM") || strings.HasPrefix(u, "LPT")) {
		return u[3] >= '1' && u[3] <= '9'
	}
	return false
}

// writeAtomic 把 src 写到 path：先写同目录的临时文件、Sync、再 rename，返回字节数。
//
// 不能直接截断覆盖：如果写到一半失败（磁盘满、进程被杀），index.json 会留下
// 一个半截的 JSON，而它正是读取端唯一的数据源，坏掉的代价是「读取索引」直接报错。
// /ipfs/ 的缓存同理——半截的 <CID> 会被当成完整内容发出去，而且因为「本地已有
// 就不再取」的逻辑，这个坏文件会一直留在那儿。
// 同目录内的 rename 在 Windows 上也是原子的——Go 内部走 MoveFileEx +
// MOVEFILE_REPLACE_EXISTING，所以覆盖已存在的文件没问题。
//
// limit > 0 时是内容大小上限：超了返回 errTooLarge，且**不会** rename 成正式文件
// （临时文件在 defer 里被删掉）。写超限的文件再回头删掉是不行的——中间那段窗口里
// 它已经是一个能被读到的正式文件了。
func writeAtomic(path string, src io.Reader, limit int64) (int64, error) {
	tmp, err := os.CreateTemp(filepath.Dir(path), filepath.Base(path)+".tmp*")
	if err != nil {
		return 0, err
	}
	tmpName := tmp.Name()
	// 任何一条失败路径都要把临时文件清掉，否则目录里会攒下一堆 .tmp
	defer func() {
		if tmpName != "" {
			os.Remove(tmpName)
		}
	}()

	// 多读 1 字节来判定「超了」：读满 limit+1 就说明内容比上限大。
	var r io.Reader = src
	if limit > 0 {
		r = io.LimitReader(src, limit+1)
	}
	n, err := io.Copy(tmp, r)
	if err != nil {
		tmp.Close()
		return n, err
	}
	if limit > 0 && n > limit {
		tmp.Close()
		return n, errTooLarge
	}

	// 先 Sync 再 rename：否则掉电时可能 rename 成功了，内容却还在页缓存里没落盘
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return n, err
	}
	if err := tmp.Close(); err != nil {
		return n, err
	}
	if err := os.Rename(tmpName, path); err != nil {
		return n, err
	}
	tmpName = "" // rename 成功，这个文件已经是正式文件了，别再删了
	return n, nil
}

// setCORS 放开跨源。
//
// 前端跑在 CRA 的 :3000，这个服务在 :8787，是跨源请求；而且
// Content-Type: application/json 会触发预检 OPTIONS，所以三个头都得给。
// 演示项目放开成 *，真要收窄应该改成按 Origin 白名单判断。
//
// HEAD 也要列进 Allow-Methods：/ipfs/ 支持它，预检时列表里没有的话
// 浏览器会把这个方法判为不允许。
func setCORS(w http.ResponseWriter) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}
