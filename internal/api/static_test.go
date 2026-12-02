package api

import (
	"bytes"
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"testing/fstest"
)

// 静态资源压缩与缓存头：Vary 必须在「未压缩」响应上也带，
// 否则共享缓存可能把 gzip 内容发给未声明 Accept-Encoding 的客户端。
func TestStaticGzipAndVary(t *testing.T) {
	big := []byte(strings.Repeat("body { color: red; }\n", 100)) // > 1024，可压缩
	assets := fstest.MapFS{
		"index.html":     {Data: []byte("<!doctype html><title>app</title>")},
		"404.html":       {Data: []byte("<!doctype html><title>missing</title>")},
		"assets/big.css": {Data: big},
		"assets/tiny.js": {Data: []byte("var a=1;")},                    // 太小，不压缩
		"assets/pic.png": {Data: bytes.Repeat([]byte{0x89, 0x50}, 900)}, // 二进制，不压缩
	}
	h := (&Server{assets: assets}).staticHandler()

	request := func(path, encoding, method string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, nil)
		if encoding != "" {
			r.Header.Set("Accept-Encoding", encoding)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}

	t.Run("未声明 gzip 也要带 Vary", func(t *testing.T) {
		w := request("/assets/big.css", "", http.MethodGet)
		if w.Code != http.StatusOK {
			t.Fatalf("状态码 = %d", w.Code)
		}
		if got := w.Header().Get("Content-Encoding"); got != "" {
			t.Fatalf("不应压缩，Content-Encoding = %q", got)
		}
		if got := w.Header().Get("Vary"); got != "Accept-Encoding" {
			t.Fatalf("Vary = %q，期望 Accept-Encoding", got)
		}
		if !bytes.Equal(w.Body.Bytes(), big) {
			t.Fatal("响应体与源文件不一致")
		}
	})

	t.Run("声明 gzip 时压缩且可还原", func(t *testing.T) {
		w := request("/assets/big.css", "gzip", http.MethodGet)
		if w.Header().Get("Content-Encoding") != "gzip" {
			t.Fatal("未返回 gzip")
		}
		if w.Header().Get("Vary") != "Accept-Encoding" {
			t.Fatal("gzip 响应缺少 Vary")
		}
		if w.Body.Len() >= len(big) {
			t.Fatalf("压缩后没有变小：%d >= %d", w.Body.Len(), len(big))
		}
		zr, err := gzip.NewReader(bytes.NewReader(w.Body.Bytes()))
		if err != nil {
			t.Fatal(err)
		}
		defer zr.Close()
		out, err := io.ReadAll(zr)
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Equal(out, big) {
			t.Fatal("解压后内容与源文件不一致")
		}
	})

	t.Run("小文件不压缩也不带 Vary", func(t *testing.T) {
		w := request("/assets/tiny.js", "gzip", http.MethodGet)
		if w.Header().Get("Content-Encoding") != "" || w.Header().Get("Vary") != "" {
			t.Fatalf("小文件不应进入压缩分支：enc=%q vary=%q",
				w.Header().Get("Content-Encoding"), w.Header().Get("Vary"))
		}
	})

	t.Run("二进制不压缩也不带 Vary", func(t *testing.T) {
		w := request("/assets/pic.png", "gzip", http.MethodGet)
		if w.Header().Get("Content-Encoding") != "" || w.Header().Get("Vary") != "" {
			t.Fatalf("图片不应压缩：enc=%q vary=%q",
				w.Header().Get("Content-Encoding"), w.Header().Get("Vary"))
		}
	})

	t.Run("HEAD 不写响应体", func(t *testing.T) {
		w := request("/assets/big.css", "gzip", http.MethodHead)
		if w.Body.Len() != 0 {
			t.Fatalf("HEAD 不应有响应体，实际 %d 字节", w.Body.Len())
		}
		if w.Header().Get("Content-Length") == "" {
			t.Fatal("HEAD 缺少 Content-Length")
		}
	})

	t.Run("assets 缺失返回 404，未知页面返回品牌 404", func(t *testing.T) {
		if got := request("/assets/missing.js", "", http.MethodGet).Code; got != http.StatusNotFound {
			t.Fatalf("/assets/ 缺失应 404，实际 %d", got)
		}
		w := request("/some/deep/route", "", http.MethodGet)
		if w.Code != http.StatusNotFound || !strings.Contains(w.Body.String(), "<title>missing</title>") {
			t.Fatalf("未知路径未返回 404 页面：code=%d body=%q", w.Code, w.Body.String())
		}
		if got := request("/terms", "", http.MethodGet).Code; got != http.StatusOK {
			t.Fatalf("/terms 应由应用承载，实际 %d", got)
		}
		if got := request("/privacy", "", http.MethodGet).Code; got != http.StatusOK {
			t.Fatalf("/privacy 应由应用承载，实际 %d", got)
		}
	})
}

// 验证静态资源第二次读取复用内存缓存，不再访问文件系统。
func TestStaticAssetReusedFromMemory(t *testing.T) {
	original := []byte(strings.Repeat("cached static payload\n", 100))
	assets := fstest.MapFS{"assets/app.js": {Data: original}}
	var cache sync.Map

	first, err := loadStaticAsset(assets, "assets/app.js", &cache)
	if err != nil {
		t.Fatal(err)
	}
	// 模拟磁盘内容已不可读；若仍能从缓存取到，说明请求路径没有重复读文件和压缩。
	assets["assets/app.js"] = &fstest.MapFile{Data: []byte("changed")}
	second, err := loadStaticAsset(assets, "assets/app.js", &cache)
	if err != nil {
		t.Fatal(err)
	}
	if first != second {
		t.Fatal("第二次请求没有复用内存中的静态资源")
	}
	if !bytes.Equal(second.data, original) || second.gzipped == nil {
		t.Fatal("缓存的原文件或预压缩内容不正确")
	}
}

// 验证公开页面注入个性化标题、描述和规范链接后仍可正常访问。
func TestPersonalizeIndexForPublicPages(t *testing.T) {
	server := &Server{}
	server.publicURL = "https://giftbook.example"
	index := []byte(`<html><head>
<title>首页标题</title>
<meta name="description" content="首页描述" />
<meta property="og:title" content="首页标题" />
<meta property="og:description" content="首页描述" />
<meta property="og:image" content="/og-cover.png" />
<meta name="twitter:title" content="首页标题" />
<meta name="twitter:description" content="首页描述" />
</head></html>`)
	request := httptest.NewRequest(http.MethodGet, "https://giftbook.example/privacy", nil)
	page := string(server.personalizeIndex(index, request))
	for _, want := range []string{
		"隐私政策｜",
		`content="https://giftbook.example/og-cover.png"`,
		`rel="canonical" href="https://giftbook.example/privacy"`,
		`property="og:url" content="https://giftbook.example/privacy"`,
	} {
		if !strings.Contains(page, want) {
			t.Fatalf("个性化首页缺少 %q：%s", want, page)
		}
	}
}
