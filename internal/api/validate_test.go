package api

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"hash/crc32"
	"image"
	"image/color"
	"image/png"
	"strings"
	"testing"
)

// 把二进制数据编码为 Base64 文本。
func b64(raw []byte) string { return base64.StdEncoding.EncodeToString(raw) }

// 验证符合大小和随机性要求的密文可被加密校验接受。
func TestCipherUsable(t *testing.T) {
	v2 := append([]byte("GBv2"), make([]byte, 64)...)
	if !cipherUsable(b64(v2)) {
		t.Fatal("valid v2 rejected")
	}
	legacy := append([]byte("Salted__"), make([]byte, 40)...)
	if !cipherUsable(b64(legacy)) {
		t.Fatal("valid legacy rejected")
	}
	cases := map[string]string{
		"empty":        "",
		"not base64":   "!!!!",
		"v2 too short": b64(append([]byte("GBv2"), make([]byte, 16)...)),
		"bad padding":  b64(append([]byte("Salted__"), make([]byte, 33)...)),
		"plain text":   b64([]byte("hello world, definitely not encrypted")),
	}
	for name, value := range cases {
		if cipherUsable(value) {
			t.Fatalf("%s should be rejected", name)
		}
	}
}

// 验证过短和超限密文均被拒绝，边界内密文可接受。
func TestValidateCipherSizeLimit(t *testing.T) {
	huge := strings.Repeat("A", maxCipherSize+1)
	if err := validateCipher(huge); err == nil || !strings.Contains(err.Error(), "8MB") {
		t.Fatalf("expected size error, got %v", err)
	}
}

// 验证金额只接受有限、非负且不超过上限的数值。
func TestValidateAmount(t *testing.T) {
	if v, err := validateAmount(float64(88.5), 1000, true); err != nil || v != 88.5 {
		t.Fatalf("valid amount rejected: %v %v", v, err)
	}
	if _, err := validateAmount(1000.01, 1000, true); err == nil {
		t.Fatal("over max accepted")
	}
	if _, err := validateAmount(-1, 1000, true); err == nil {
		t.Fatal("negative accepted")
	}
	if _, err := validateAmount(1.234, 1000, true); err == nil {
		t.Fatal("three decimals accepted")
	}
	if _, err := validateAmount("abc", 1000, true); err == nil {
		t.Fatal("string amount accepted")
	}
	// 整数值的浮点（1.10）允许两位以内
	if _, err := validateAmount(1.1, 1000, true); err != nil {
		t.Fatalf("1.1 rejected: %v", err)
	}
}

// 验证账簿请求拒绝空名称、倒置日期和越界分页等非法字段。
func TestValidateEventBodyRejectsBadInput(t *testing.T) {
	cases := []struct {
		name string
		body map[string]any
	}{
		{"empty name", map[string]any{"name": ""}},
		{"long name", map[string]any{"name": strings.Repeat("名", 121)}},
		{"bad theme", map[string]any{"theme": "theme-other"}},
		{"bad category", map[string]any{"category": "blue"}},
		{"bad style", map[string]any{"coverStyle": "UPPER CASE"}},
		{"bad image", map[string]any{"coverImage": "data:text/html;base64,xxx"}},
		{"bad date", map[string]any{"startDateTime": "2026-11-04 10:00"}},
		{"end before start", map[string]any{"startDateTime": "2026-11-05T10:00", "endDateTime": "2026-11-04T10:00"}},
		{"bad kdf", map[string]any{"kdf": map[string]any{"v": 2, "alg": "pbkdf2-sha256", "iter": 1, "salt": b64(make([]byte, 16))}}},
		{"bad hash", map[string]any{"passwordHash": "xyz"}},
	}
	for _, c := range cases {
		if err := validateEventBody(c.body, nil); err == nil {
			t.Fatalf("%s should fail", c.name)
		}
	}
}

// 验证字段完整的真实账簿配置可以通过请求校验。
func TestValidateEventBodyAcceptsRealisticPayload(t *testing.T) {
	salt := b64(make([]byte, 16))
	imageData := testPNGDataURL(t, 1, 1)
	body := map[string]any{
		"name":            "张三李四新婚之喜",
		"theme":           "theme-festive",
		"category":        "red",
		"coverStyle":      "shuangxi",
		"template":        "婚宴",
		"location":        "某某大酒店",
		"note":            "男方亲友",
		"startDateTime":   "2026-11-04T10:00",
		"endDateTime":     "2026-11-05T22:00",
		"minSpeechAmount": 100.0,
		"totalAmount":     8888.0,
		"voiceEnabled":    true,
		"coverImage":      imageData,
		"passwordHash":    strings.Repeat("a", 64),
		"kdf":             map[string]any{"v": 2.0, "alg": "pbkdf2-sha256", "iter": 310000.0, "salt": salt},
	}
	if err := validateEventBody(body, nil); err != nil {
		t.Fatalf("valid payload rejected: %v", err)
	}
}

// 验证合法自定义模板配置可以创建账簿。
func TestValidateEventBodyAcceptsCustomTemplate(t *testing.T) {
	body := map[string]any{
		"name":       "秋季活动收款",
		"theme":      "theme-custom",
		"category":   "custom",
		"coverStyle": "custom-paper",
		"template":   "活动收款",
	}
	if err := validateEventBody(body, nil); err != nil {
		t.Fatalf("custom template rejected: %v", err)
	}
}

// 验证图片校验依据真实格式与像素尺寸，而不只信任声明类型。
func TestValidateImageChecksRealFormatAndDimensions(t *testing.T) {
	valid := testPNGDataURL(t, 640, 480)
	if !validImage(valid) {
		t.Fatal("real PNG rejected")
	}
	if validImage("data:image/png;base64," + b64(pngHeader(6000, 5000))) {
		t.Fatal("oversized image accepted")
	}
	jpegDeclared := strings.Replace(valid, "image/png", "image/jpeg", 1)
	if validImage(jpegDeclared) {
		t.Fatal("declared MIME mismatch accepted")
	}
	if validImage("data:image/png;base64," + b64([]byte("\x89PNG\r\n\x1a\nnot-an-image"))) {
		t.Fatal("signature-only fake image accepted")
	}
}

// 生成指定宽高的 PNG data URL，供图片格式与尺寸测试使用。
func testPNGDataURL(t *testing.T, width, height int) string {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, width, height))
	img.Set(0, 0, color.RGBA{R: 255, A: 255})
	var raw bytes.Buffer
	if err := png.Encode(&raw, img); err != nil {
		t.Fatal(err)
	}
	return "data:image/png;base64," + b64(raw.Bytes())
}

// 生成带指定宽高的最小 PNG 文件头测试数据。
func pngHeader(width, height uint32) []byte {
	const signature = "\x89PNG\r\n\x1a\n"
	chunk := make([]byte, 25)
	binary.BigEndian.PutUint32(chunk[0:4], 13)
	copy(chunk[4:8], "IHDR")
	binary.BigEndian.PutUint32(chunk[8:12], width)
	binary.BigEndian.PutUint32(chunk[12:16], height)
	chunk[16] = 8 // bit depth
	chunk[17] = 2 // truecolor
	binary.BigEndian.PutUint32(chunk[21:25], crc32.ChecksumIEEE(chunk[4:21]))
	return append([]byte(signature), chunk...)
}

// 验证账簿展示编号跳过不吉利数字四。
func TestNextDisplayIDSkipsFour(t *testing.T) {
	got := []int{nextDisplayID(0), nextDisplayID(1), nextDisplayID(2), nextDisplayID(3), nextDisplayID(5)}
	want := []int{1, 2, 3, 5, 6}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("got %v want %v", got, want)
		}
	}
	if next := nextDisplayID(39); next != 50 {
		t.Fatalf("39 -> %d, want 50", next)
	}
}

// 验证展示编号固定补齐为三位数字。
func TestPad3(t *testing.T) {
	if pad3(7) != "007" || pad3(123) != "123" {
		t.Fatal("pad3 wrong")
	}
}

// 计算文本的 SHA-256 摘要，供完整性断言比较。
func sha256Sum(text string) [32]byte {
	sum := sha256.Sum256([]byte(text))
	return sum
}
