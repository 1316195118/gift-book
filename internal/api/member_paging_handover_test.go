package api

import (
	"net/http"
	"strings"
	"testing"

	"giftbook/internal/store"
)

// 成员配对码会签发带授权的家庭 Cookie，只读成员在服务端也不能写入礼金。
func TestFamilyMemberRoleAndRevocation(t *testing.T) {
	env := newEnv(t)
	ownerCookie := env.loginFamily(t, "", store.DefaultFamilyID)
	eventID := env.createEvent(t, "成员权限测试", noPassKey)

	res, payload := env.do(t, "POST", "/api/family/members", map[string]any{
		"name": "查询手机", "role": "viewer",
	}, map[string]string{"Cookie": ownerCookie})
	if res.StatusCode != http.StatusOK {
		t.Fatalf("创建成员失败: %d %v", res.StatusCode, payload)
	}
	data := payload["data"].(map[string]any)
	code := data["pairingCode"].(string)
	memberID := data["member"].(map[string]any)["id"].(string)

	res, payload = env.do(t, "POST", "/api/family/member-login", map[string]any{
		"memberCode": code,
	}, nil)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("成员登录失败: %d %v", res.StatusCode, payload)
	}
	var memberCookie string
	for _, cookie := range res.Cookies() {
		if cookie.Name == familyCookieName {
			memberCookie = familyCookieName + "=" + cookie.Value
		}
	}
	if memberCookie == "" {
		t.Fatal("成员登录没有签发家庭 Cookie")
	}

	res, payload = env.do(t, "GET", "/api/family/me", nil, map[string]string{"Cookie": memberCookie})
	if res.StatusCode != http.StatusOK {
		t.Fatalf("读取成员会话失败: %d %v", res.StatusCode, payload)
	}
	session := payload["data"].(map[string]any)
	if session["role"] != "viewer" || session["canEdit"] != false {
		t.Fatalf("成员角色不正确: %v", session)
	}

	res, payload = env.do(t, "POST", "/api/gifts", map[string]any{
		"eventId": eventID, "encryptedContent": validCipher(4), "requestId": "req-member-viewer-1",
	}, map[string]string{"Cookie": memberCookie})
	if res.StatusCode != http.StatusForbidden || payload["code"] != "family_readonly" {
		t.Fatalf("只读成员不应写入礼金: %d %v", res.StatusCode, payload)
	}
	res, payload = env.do(t, "POST", "/api/ocr", map[string]any{
		"image": "viewer-must-not-reach-the-recognizer",
	}, map[string]string{"Cookie": memberCookie, "X-GiftBook-OCR": "1"})
	if res.StatusCode != http.StatusForbidden || payload["code"] != "family_readonly" {
		t.Fatalf("只读成员不应调用本地识别: %d %v", res.StatusCode, payload)
	}

	// 只读角色也不能通过非礼金入口删除现场登记或追加交账快照。
	for _, tc := range []struct {
		method string
		path   string
		body   any
	}{
		{"DELETE", "/api/events/" + eventID + "/visit/visit-test", nil},
		{"DELETE", "/api/events/" + eventID + "/guest/pending/guest-test", nil},
		{"POST", "/api/events/" + eventID + "/handovers", map[string]any{"encryptedContent": validCipher(7)}},
	} {
		res, payload = env.do(t, tc.method, tc.path, tc.body, map[string]string{"Cookie": memberCookie})
		if res.StatusCode != http.StatusForbidden || payload["code"] != "family_readonly" {
			t.Fatalf("只读成员不应通过 %s 写入: %d %v", tc.path, res.StatusCode, payload)
		}
	}

	// 家庭备份是管理员工具：下载、校验和还原都不能向只读成员开放。
	for _, tc := range []struct {
		method string
		path   string
		body   any
	}{
		{"GET", "/api/family/backup", nil},
		{"GET", "/api/family/auto-backups", nil},
		{"POST", "/api/family/auto-backups/restore/auto-test.zip", nil},
		{"POST", "/api/family/backup/restore", nil},
		{"POST", "/api/family/backup/verify", nil},
		{"POST", "/api/trash/restore/event-test.zip", nil},
	} {
		res, payload = env.do(t, tc.method, tc.path, tc.body, map[string]string{"Cookie": memberCookie})
		if res.StatusCode != http.StatusForbidden || payload["code"] != "family_admin_required" {
			t.Fatalf("只读成员不应访问管理员工具 %s: %d %v", tc.path, res.StatusCode, payload)
		}
	}

	res, payload = env.do(t, "DELETE", "/api/family/members/"+memberID, nil, map[string]string{"Cookie": ownerCookie})
	if res.StatusCode != http.StatusOK {
		t.Fatalf("撤销成员失败: %d %v", res.StatusCode, payload)
	}
	res, payload = env.do(t, "GET", "/api/family/me", nil, map[string]string{"Cookie": memberCookie})
	if res.StatusCode != http.StatusUnauthorized {
		t.Fatalf("撤销后的旧 Cookie 应立即失效: %d %v", res.StatusCode, payload)
	}
}

// 大账簿分页保持旧接口兼容，并返回稳定总数与 hasMore。
func TestGiftsPaginationCompatibility(t *testing.T) {
	env := newEnv(t)
	cookie := env.loginFamily(t, "", store.DefaultFamilyID)
	eventID := env.createEvent(t, "分页测试", noPassKey)
	for index := 0; index < 3; index++ {
		res, payload := env.do(t, "POST", "/api/gifts", map[string]any{
			"eventId": eventID, "encryptedContent": validCipher(byte(index + 1)),
			"requestId": "req-page-" + string(rune('a'+index)),
		}, map[string]string{"Cookie": cookie})
		if res.StatusCode != http.StatusOK {
			t.Fatalf("创建第 %d 条礼金失败: %d %v", index, res.StatusCode, payload)
		}
	}
	res, payload := env.do(t, "GET", "/api/gifts?eventId="+eventID+"&page=1&pageSize=2", nil, map[string]string{"Cookie": cookie})
	if res.StatusCode != http.StatusOK {
		t.Fatalf("分页读取失败: %d %v", res.StatusCode, payload)
	}
	first := payload["data"].(map[string]any)
	if len(first["items"].(map[string]any)) != 2 || first["total"] != float64(3) || first["hasMore"] != true {
		t.Fatalf("第一页结果不正确: %v", first)
	}
	res, payload = env.do(t, "GET", "/api/gifts?eventId="+eventID+"&page=2&pageSize=2", nil, map[string]string{"Cookie": cookie})
	second := payload["data"].(map[string]any)
	if len(second["items"].(map[string]any)) != 1 || second["hasMore"] != false {
		t.Fatalf("第二页结果不正确: %v", second)
	}
}

// 交账接口只追加密文快照，可在持有账簿密钥时读取。
func TestHandoverEncryptedSnapshot(t *testing.T) {
	env := newEnv(t)
	cookie := env.loginFamily(t, "", store.DefaultFamilyID)
	eventID := env.createEvent(t, "交账测试", noPassKey)
	res, payload := env.do(t, "POST", "/api/events/"+eventID+"/handovers", map[string]any{
		"encryptedContent": validCipher(9),
	}, map[string]string{"Cookie": cookie})
	if res.StatusCode != http.StatusOK {
		t.Fatalf("保存交账失败: %d %v", res.StatusCode, payload)
	}
	res, payload = env.do(t, "GET", "/api/events/"+eventID+"/handovers", nil, map[string]string{"Cookie": cookie})
	if res.StatusCode != http.StatusOK {
		t.Fatalf("读取交账失败: %d %v", res.StatusCode, payload)
	}
	list := payload["data"].([]any)
	if len(list) != 1 {
		t.Fatalf("应有一条交账快照: %v", list)
	}
	item := list[0].(map[string]any)
	if item["encryptedContent"] != validCipher(9) {
		t.Fatalf("交账快照没有保持密文: %v", item)
	}
	res, payload = env.do(t, "POST", "/api/events/"+eventID+"/handovers", map[string]any{
		"encryptedContent": strings.Repeat("x", maxHandoverCipherSize+1),
	}, map[string]string{"Cookie": cookie})
	if res.StatusCode != http.StatusRequestEntityTooLarge {
		t.Fatalf("超大交账摘要应在解密前被拒绝: %d %v", res.StatusCode, payload)
	}
}
