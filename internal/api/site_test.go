package api

import (
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"giftbook/internal/auth"
)

// 验证公开地址只接受可安全拼接的 HTTP(S) 根地址。
func TestNormalizePublicURL(t *testing.T) {
	valid := map[string]string{
		"https://giftbook.example.com":    "https://giftbook.example.com",
		" HTTPS://GiftBook.example.com/ ": "https://GiftBook.example.com",
		"http://192.168.1.10:8099":        "http://192.168.1.10:8099",
		"https://xn--fiqs8s.example:8443": "https://xn--fiqs8s.example:8443",
		"https://[2001:db8::1]:443":       "https://[2001:db8::1]:443",
	}
	for raw, want := range valid {
		if got := normalizePublicURL(raw); got != want {
			t.Fatalf("normalizePublicURL(%q) = %q，期望 %q", raw, got, want)
		}
	}
	invalid := []string{
		"javascript:alert(1)",
		"file:///etc/passwd",
		"ftp://giftbook.example.com",
		"https://user" + ":pass@" + "giftbook.example.com",
		"https://giftbook.example.com/path",
		"https://giftbook.example.com/?invite=1",
		"https://giftbook.example.com/#top",
		"//giftbook.example.com",
		"https://",
		strings.Repeat("x", 2049),
	}
	for _, raw := range invalid {
		if got := normalizePublicURL(raw); got != "" {
			t.Fatalf("normalizePublicURL(%q) 应拒绝，实际得到 %q", raw, got)
		}
	}
}

// 验证网页保存的公开地址会持久化、立即影响 SEO，并在清除后回退环境变量。
func TestSitePublicURLPersistenceAndFallback(t *testing.T) {
	env := newEnv(t, Options{PublicURL: "https://env.example.com"})
	res, payload := env.do(t, "GET", "/api/site/public-url", nil, nil)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("读取公开地址失败: %d %v", res.StatusCode, payload)
	}
	data := payload["data"].(map[string]any)
	if data["source"] != "env" || data["effectiveUrl"] != "https://env.example.com" {
		t.Fatalf("初始应使用环境变量地址: %v", data)
	}

	res, payload = env.do(t, "PUT", "/api/site/public-url", map[string]any{
		"url": "https://giftbook.example.com",
	}, nil)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("保存公开地址失败: %d %v", res.StatusCode, payload)
	}
	data = payload["data"].(map[string]any)
	if data["source"] != "saved" || data["effectiveUrl"] != "https://giftbook.example.com" || data["admin"] != true {
		t.Fatalf("保存后应优先使用网页地址: %v", data)
	}

	raw, err := os.ReadFile(filepath.Join(env.dir, siteConfigFile))
	if err != nil {
		t.Fatalf("公开地址配置文件未落盘: %v", err)
	}
	if !strings.Contains(string(raw), `"publicUrl": "https://giftbook.example.com"`) {
		t.Fatalf("公开地址配置文件内容不正确: %s", raw)
	}

	restarted := New(Options{
		Store: env.store, Auth: env.auth, Assets: fstest.MapFS{}, Build: "test",
		Version: "test", ConfigDir: env.dir,
	})
	request := httptest.NewRequest(http.MethodGet, "http://internal.example/", nil)
	if got := restarted.siteOrigin(request); got != "https://giftbook.example.com" {
		t.Fatalf("重启后没有恢复网页保存地址: %q", got)
	}

	res, err = http.Get(env.server.URL + "/robots.txt")
	if err != nil {
		t.Fatal(err)
	}
	robots, _ := io.ReadAll(res.Body)
	res.Body.Close()
	if res.StatusCode != http.StatusOK {
		t.Fatalf("robots.txt 读取失败: %d", res.StatusCode)
	}
	if !strings.Contains(string(robots), "Sitemap: https://giftbook.example.com/sitemap.xml") {
		t.Fatalf("SEO 没有采用网页保存地址: %s", robots)
	}

	res, payload = env.do(t, "PUT", "/api/site/public-url", map[string]any{"url": ""}, nil)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("清除公开地址失败: %d %v", res.StatusCode, payload)
	}
	data = payload["data"].(map[string]any)
	if data["source"] != "env" || data["effectiveUrl"] != "https://env.example.com" {
		t.Fatalf("清除网页地址后应回退环境变量: %v", data)
	}
}

// 验证公开地址拒绝非法内容，且只有站点管理员可以保存。
func TestSitePublicURLValidationAndAdminOnly(t *testing.T) {
	env := newEnv(t)
	for _, value := range []string{
		"javascript:alert(1)",
		"https://user" + ":pass@" + "giftbook.example.com",
		"https://giftbook.example.com/nested",
		"https://giftbook.example.com/?query=1",
		"https://giftbook.example.com/#fragment",
	} {
		res, _ := env.do(t, "PUT", "/api/site/public-url", map[string]any{"url": value}, nil)
		if res.StatusCode != http.StatusBadRequest {
			t.Fatalf("非法地址 %q 应返回 400，实际 %d", value, res.StatusCode)
		}
	}

	res, payload := env.do(t, "PUT", "/api/auth", map[string]any{
		"enabled": true, "password": "longenough1",
	}, nil)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("开启管理员密码失败: %d %v", res.StatusCode, payload)
	}
	res, _ = env.do(t, "PUT", "/api/site/public-url", map[string]any{"url": "https://giftbook.example.com"}, nil)
	if res.StatusCode != http.StatusForbidden {
		t.Fatalf("未登录管理员不应能保存公开地址，实际 %d", res.StatusCode)
	}

	res, payload = env.do(t, "POST", "/api/auth", map[string]any{"password": "longenough1"}, nil)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("管理员登录失败: %d %v", res.StatusCode, payload)
	}
	var cookie *http.Cookie
	for _, item := range res.Cookies() {
		if item.Name == "ledger_auth" {
			cookie = item
		}
	}
	if cookie == nil {
		t.Fatal("管理员登录后没有会话 Cookie")
	}
	res, payload = env.do(t, "PUT", "/api/site/public-url", map[string]any{
		"url": "https://giftbook.example.com",
	}, map[string]string{"Cookie": cookie.Name + "=" + cookie.Value})
	if res.StatusCode != http.StatusOK {
		t.Fatalf("管理员保存公开地址失败: %d %v", res.StatusCode, payload)
	}
}

// 验证配置公网域名后，从局域网 HTTP 地址直连仍能正常写入。
func TestSavedPublicURLKeepsDirectLANWriteAllowed(t *testing.T) {
	env := newEnv(t)
	res, payload := env.do(t, "PUT", "/api/site/public-url", map[string]any{
		"url": "https://giftbook.example.com",
	}, map[string]string{"Origin": env.server.URL})
	if res.StatusCode != http.StatusOK {
		t.Fatalf("保存公网域名失败: %d %v", res.StatusCode, payload)
	}

	res, payload = env.do(t, "POST", "/api/events", map[string]any{
		"name": "局域网直连", "passwordHash": noPassKey,
	}, map[string]string{"Origin": env.server.URL})
	if res.StatusCode != http.StatusOK {
		t.Fatalf("配置公网域名后局域网同源写入应放行，实际 %d %v", res.StatusCode, payload)
	}

	res, _ = env.do(t, "POST", "/api/events", map[string]any{
		"name": "其他来源", "passwordHash": noPassKey,
	}, map[string]string{"Origin": "http://evil.example"})
	if res.StatusCode != http.StatusForbidden {
		t.Fatalf("配置公网域名后仍应拒绝其他来源，实际 %d", res.StatusCode)
	}
}

// 验证配置损坏时服务仍可启动，并回退到请求主机而不崩溃。
func TestSitePublicURLCorruptConfigFallsBack(t *testing.T) {
	env := newEnv(t)
	if err := os.WriteFile(filepath.Join(env.dir, siteConfigFile), []byte("{broken"), 0o600); err != nil {
		t.Fatal(err)
	}
	restarted := New(Options{
		Store: env.store, Auth: env.auth, Assets: fstest.MapFS{}, Build: "test",
		Version: "test", ConfigDir: env.dir,
	})
	request := httptest.NewRequest(http.MethodGet, "http://giftbook.local:8099/", nil)
	if got := restarted.siteOrigin(request); got != "http://giftbook.local:8099" {
		t.Fatalf("损坏配置应回退当前主机，实际 %q", got)
	}
}

// 验证公开地址自动检测只采信可信代理来源的转发头。
func TestDetectedSiteOriginHonorsProxyCIDRs(t *testing.T) {
	m, err := auth.NewWithOptions(t.TempDir(), auth.Options{
		TrustProxy:        true,
		TrustedProxyCIDRs: []string{"127.0.0.1/32"},
	})
	if err != nil {
		t.Fatal(err)
	}
	srv := &Server{auth: m, trustProxy: true}

	trusted := httptest.NewRequest(http.MethodGet, "http://internal.example/", nil)
	trusted.RemoteAddr = "127.0.0.1:1234"
	trusted.Header.Set("X-Forwarded-Proto", "https")
	trusted.Header.Set("X-Forwarded-Host", "public.example")
	if got := srv.detectedSiteOrigin(trusted); got != "https://public.example" {
		t.Fatalf("可信代理检测地址 = %q", got)
	}

	untrusted := httptest.NewRequest(http.MethodGet, "http://internal.example/", nil)
	untrusted.RemoteAddr = "10.0.0.5:1234"
	untrusted.Header.Set("X-Forwarded-Proto", "https")
	untrusted.Header.Set("X-Forwarded-Host", "evil.example")
	if got := srv.detectedSiteOrigin(untrusted); got != "http://internal.example" {
		t.Fatalf("非可信来源检测地址 = %q", got)
	}
}
