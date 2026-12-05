package auth

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"testing"
	"time"
)

// 创建使用临时目录的认证管理器测试实例。
func newManager(t *testing.T) *Manager {
	t.Helper()
	m, err := New(t.TempDir())
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	return m
}

// 为测试认证管理器启用指定管理员密码。
func enable(t *testing.T, m *Manager, password string) {
	t.Helper()
	req := httptest.NewRequest(http.MethodPut, "/api/auth", nil)
	if err := m.Update(req, UpdateRequest{Enabled: true, Password: password}); err != nil {
		t.Fatalf("开启访问保护失败: %v", err)
	}
}

// 验证新建认证存储默认未启用管理员密码。
func TestDisabledByDefault(t *testing.T) {
	m := newManager(t)
	if m.Enabled() {
		t.Fatal("默认应为未开启")
	}
	if !m.Check(httptest.NewRequest(http.MethodGet, "/", nil)) {
		t.Fatal("未开启保护时 Check 应放行")
	}
}

// 验证启用管理员密码后，正确密码通过而错误密码失败。
func TestEnableAndVerifyPassword(t *testing.T) {
	m := newManager(t)
	enable(t, m, "secret-123")
	if !m.Enabled() {
		t.Fatal("应已开启")
	}
	if !m.VerifyPassword("secret-123") {
		t.Fatal("正确密码应通过")
	}
	if m.VerifyPassword("wrong-pass") {
		t.Fatal("错误密码不应通过")
	}
	if m.VerifyPassword("") {
		t.Fatal("空密码不应通过")
	}
}

// 验证长度或复杂度不足的弱管理员密码被拒绝。
func TestWeakPasswordRejected(t *testing.T) {
	m := newManager(t)
	req := httptest.NewRequest(http.MethodPut, "/api/auth", nil)
	err := m.Update(req, UpdateRequest{Enabled: true, Password: "short"})
	if !errors.Is(err, ErrTooWeak) {
		t.Fatalf("期望 ErrTooWeak，得到 %v", err)
	}
}

// 验证登录签发的 Cookie 会话可校验、可失效，并带正确安全属性。
func TestCookieSession(t *testing.T) {
	m := newManager(t)
	enable(t, m, "secret-123")

	rec := httptest.NewRecorder()
	m.SetCookie(rec, httptest.NewRequest(http.MethodPost, "/api/auth", nil))
	cookies := rec.Result().Cookies()
	if len(cookies) == 0 {
		t.Fatal("应签发登录 Cookie")
	}

	authed := httptest.NewRequest(http.MethodGet, "/", nil)
	authed.AddCookie(cookies[0])
	if !m.Check(authed) {
		t.Fatal("有效 Cookie 应通过")
	}
	if m.Check(httptest.NewRequest(http.MethodGet, "/", nil)) {
		t.Fatal("无 Cookie 不应通过")
	}

	tampered := httptest.NewRequest(http.MethodGet, "/", nil)
	tampered.AddCookie(&http.Cookie{Name: cookieName, Value: cookies[0].Value + "0"})
	if m.Check(tampered) {
		t.Fatal("篡改签名不应通过")
	}
}

// 验证连续输错后触发锁定，锁定期内即使输入正确密码也拒绝。
func TestVerifyOrFailLocksAfterRepeatedFailures(t *testing.T) {
	m := newManager(t)
	enable(t, m, "secret-123")
	req := httptest.NewRequest(http.MethodPost, "/api/auth", nil)
	req.RemoteAddr = "192.0.2.10:3456"
	throttleIP := ThrottleTarget("admin", "192.0.2.10", "")

	if ok, _, _ := m.VerifyOrFail(req, "secret-123"); !ok {
		t.Fatal("正确密码应立即通过")
	}

	locked := false
	for i := 0; i < 8; i++ {
		ok, _, retry := m.VerifyOrFail(req, "bad-pass-"+strconv.Itoa(i))
		if ok {
			t.Fatal("错误密码不应通过")
		}
		if retry > 0 {
			locked = true
			break
		}
	}
	if !locked {
		t.Fatal("连续失败后应触发锁定")
	}
	if !m.ThrottleLocked(throttleIP) {
		t.Fatal("锁定状态应可查询")
	}
	if m.ThrottleRetryAfter(throttleIP) <= 0 {
		t.Fatal("锁定剩余时间应大于 0")
	}
}

// 验证短时间内重复的相同失败尝试只计一次。
func TestThrottleDeduplicatesSameAttemptWithinBurst(t *testing.T) {
	m := newManager(t)
	ip := ThrottleTarget("ledger", "192.0.2.10", "ledger-a")
	for i := 0; i < 5; i++ {
		m.ThrottleFail(ip, "same-wrong-key")
	}
	if got := m.ThrottleFails(ip); got != 1 {
		t.Fatalf("同一瞬间的重复失败只应计数一次，实际 %d", got)
	}
}

// 验证未达到锁定前输入正确密码，会清除单次失败记录。
func TestCorrectPasswordClearsSingleMistake(t *testing.T) {
	m := newManager(t)
	enable(t, m, "secret-123")
	req := httptest.NewRequest(http.MethodPost, "/api/auth", nil)
	req.RemoteAddr = "192.0.2.11:3456"
	target := ThrottleTarget("admin", "192.0.2.11", "")

	if ok, _, _ := m.VerifyOrFail(req, "one-wrong-password"); ok {
		t.Fatal("错误密码不应通过")
	}
	if got := m.ThrottleFails(target); got != 1 {
		t.Fatalf("一次错误应只计一次，实际 %d", got)
	}
	if ok, _, retry := m.VerifyOrFail(req, "secret-123"); !ok || retry != 0 {
		t.Fatal("紧接着输入正确密码应立即通过，不应进入冷却")
	}
	if got := m.ThrottleFails(target); got != 0 {
		t.Fatalf("正确密码通过后应清空失败记录，实际 %d", got)
	}
}

// 验证不同登录目标的失败次数彼此隔离。
func TestThrottleTargetsAreIsolated(t *testing.T) {
	m := newManager(t)
	a := ThrottleTarget("ledger", "192.0.2.10", "ledger-a")
	b := ThrottleTarget("ledger", "192.0.2.10", "ledger-b")
	for i := 0; i < 5; i++ {
		m.ThrottleFail(a, "wrong-"+strconv.Itoa(i))
	}
	if !m.ThrottleLocked(a) {
		t.Fatal("目标账簿应进入冷却")
	}
	if m.ThrottleLocked(b) {
		t.Fatal("另一本账簿不应被同一来源的失败连坐")
	}
}

// 验证短暂冷却的 Retry-After 标签以秒为单位显示。
func TestRetryAfterLabelUsesSecondsForShortCooldown(t *testing.T) {
	if got := RetryAfterLabel(14 * time.Second); got != "14 秒" {
		t.Fatalf("短冷却应显示秒数，实际 %q", got)
	}
	if got := RetryAfterLabel(61 * time.Second); got != "2 分钟" {
		t.Fatalf("长冷却应向上取整到分钟，实际 %q", got)
	}
}

// 验证限流状态无法持久化时采用失败关闭策略，不放行登录。
func TestThrottleStorageFailureFailsClosed(t *testing.T) {
	m := newManager(t)
	enable(t, m, "secret-123")
	blockingFile := filepath.Join(t.TempDir(), "not-a-directory")
	if err := os.WriteFile(blockingFile, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	// 指向普通文件后 auth-throttle.json 无法写入，正确密码也不能绕过计数。
	m.configDir = blockingFile
	req := httptest.NewRequest(http.MethodPost, "/api/auth", nil)
	req.RemoteAddr = "192.0.2.55:3456"
	throttleIP := ThrottleTarget("admin", "192.0.2.55", "")
	if ok, _, _ := m.VerifyOrFail(req, "bad-pass"); ok {
		t.Fatal("bad password accepted")
	}
	if !m.ThrottleLocked(throttleIP) {
		t.Fatal("throttle storage failure must fail closed")
	}
	if m.ThrottleRetryAfter(throttleIP) <= 0 {
		t.Fatal("fail-closed state must include a retry delay")
	}
}

// 验证客户端 IP 仅在可信代理请求中采用转发头，否则使用连接地址。
func TestClientIP(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.RemoteAddr = "192.0.2.10:3456"
	req.Header.Set("X-Forwarded-For", "203.0.113.9, 10.0.0.1")

	direct, err := NewWithOptions(t.TempDir(), Options{})
	if err != nil {
		t.Fatal(err)
	}
	if got := direct.ClientIP(req); got != "192.0.2.10" {
		t.Fatalf("未信任代理时应取 RemoteAddr，得到 %s", got)
	}

	proxied, err := NewWithOptions(t.TempDir(), Options{TrustProxy: true})
	if err != nil {
		t.Fatal(err)
	}
	// 默认 1 跳：取最右端（由紧邻应用的反代写入），左侧伪造值不被采信。
	if got := proxied.ClientIP(req); got != "10.0.0.1" {
		t.Fatalf("信任代理时应取 XFF 最右地址，得到 %s", got)
	}

	// 两层反代（CDN → Nginx → 应用）：取从右往左第 2 个。
	twoHops, err := NewWithOptions(t.TempDir(), Options{TrustProxy: true, TrustProxyHops: 2})
	if err != nil {
		t.Fatal(err)
	}
	if got := twoHops.ClientIP(req); got != "203.0.113.9" {
		t.Fatalf("两跳应取倒数第二个地址，得到 %s", got)
	}
}

// 客户端伪造的 XFF 左侧地址不应覆盖反代写入的真实客户端 IP。
func TestClientIPIgnoresSpoofedLeftmost(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.RemoteAddr = "10.0.0.5:1234"
	// 攻击者发来 X-Forwarded-For: 1.2.3.4，反代追加真实来源 198.51.100.7
	req.Header.Set("X-Forwarded-For", "1.2.3.4, 198.51.100.7")
	m, err := NewWithOptions(t.TempDir(), Options{TrustProxy: true})
	if err != nil {
		t.Fatal(err)
	}
	if got := m.ClientIP(req); got != "198.51.100.7" {
		t.Fatalf("伪造的左侧 IP 不应被采信，得到 %s", got)
	}
}

// 反代使用覆盖模式（XFF 只有一个地址）时，行为应与原来一致。
func TestClientIPSingleHop(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.RemoteAddr = "10.0.0.5:1234"
	req.Header.Set("X-Forwarded-For", "198.51.100.9")
	m, err := NewWithOptions(t.TempDir(), Options{TrustProxy: true})
	if err != nil {
		t.Fatal(err)
	}
	if got := m.ClientIP(req); got != "198.51.100.9" {
		t.Fatalf("单地址 XFF 应直接使用，得到 %s", got)
	}
}

// 验证签名错误、过期或结构异常的管理员会话状态被拒绝。
func TestValidateStateRejectsInvalid(t *testing.T) {
	m := newManager(t)
	cases := []string{
		"not-json",
		`{"enabled":true}`,
		`{"enabled":true,"salt":"!!!","hash":"AAAA","secret":"00"}`,
		`{"iterations":1}`,
		`{"unreadable":true}`,
	}
	for _, raw := range cases {
		if err := m.ValidateState([]byte(raw)); err == nil {
			t.Fatalf("应拒绝非法状态: %s", raw)
		}
	}
	if err := m.ValidateState([]byte(`{"enabled":false,"iterations":210000}`)); err != nil {
		t.Fatalf("合法状态不应报错: %v", err)
	}
}

// 验证修改管理员密码时必须提供正确的当前密码。
func TestUpdateRejectsWrongCurrentPassword(t *testing.T) {
	m := newManager(t)
	enable(t, m, "secret-123")
	req := httptest.NewRequest(http.MethodPut, "/api/auth", nil)
	err := m.Update(req, UpdateRequest{Enabled: true, Password: "new-secret-1", CurrentPassword: "bad-pass"})
	if !errors.Is(err, ErrWrongPassword) {
		t.Fatalf("期望 ErrWrongPassword，得到 %v", err)
	}
}

// 验证可信代理 CIDR 同时约束 HTTPS 判断和客户端 IP 提取。
func TestTrustedProxyCIDRsLimitForwardedHeaders(t *testing.T) {
	m, err := NewWithOptions(t.TempDir(), Options{
		TrustProxy:        true,
		TrustedProxyCIDRs: []string{"127.0.0.1/32"},
	})
	if err != nil {
		t.Fatal(err)
	}
	trusted := httptest.NewRequest(http.MethodGet, "/", nil)
	trusted.RemoteAddr = "127.0.0.1:1234"
	trusted.Header.Set("X-Forwarded-Proto", "https")
	trusted.Header.Set("X-Forwarded-For", "203.0.113.9")
	if !m.TrustedProxy(trusted) || !m.IsHTTPS(trusted) {
		t.Fatal("可信代理来源应采信转发头")
	}
	if got := m.ClientIP(trusted); got != "203.0.113.9" {
		t.Fatalf("可信代理 ClientIP = %q", got)
	}

	untrusted := httptest.NewRequest(http.MethodGet, "/", nil)
	untrusted.RemoteAddr = "10.0.0.5:1234"
	untrusted.Header.Set("X-Forwarded-Proto", "https")
	untrusted.Header.Set("X-Forwarded-For", "203.0.113.9")
	if m.TrustedProxy(untrusted) || m.IsHTTPS(untrusted) {
		t.Fatal("非可信来源不得采信转发头")
	}
	if got := m.ClientIP(untrusted); got != "10.0.0.5" {
		t.Fatalf("非可信来源 ClientIP = %q", got)
	}
}

// 验证非法可信代理网段会在启动时直接失败，而不是静默放宽信任边界。
func TestInvalidTrustedProxyCIDRRejected(t *testing.T) {
	if _, err := NewWithOptions(t.TempDir(), Options{
		TrustProxy:        true,
		TrustedProxyCIDRs: []string{"not-a-cidr"},
	}); err == nil {
		t.Fatal("非法可信代理网段应返回错误")
	}
}
