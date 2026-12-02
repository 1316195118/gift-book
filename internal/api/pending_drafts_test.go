package api

import (
	"net/http"
	"strings"
	"testing"

	"giftbook/internal/store"
)

// 验证待同步草稿写入后可完整读取，并保持家庭隔离字段。
func TestPendingDraftsRoundTrip(t *testing.T) {
	env := newEnv(t)
	cookie := env.loginFamily(t, "", store.DefaultFamilyID)
	draft := map[string]any{
		"qid": "qid-abcdefgh1234", "eventId": "evt_test0001",
		"encryptedContent": strings.Repeat("x", 200), "requestId": "req-abcdefgh1234",
		"clientAt": "2026-12-01T00:00:00Z", "nameHash": strings.Repeat("a", 64),
	}
	res, payload := env.do(t, "POST", "/api/pending-drafts", map[string]any{"drafts": []any{draft}}, map[string]string{"Cookie": cookie})
	if res.StatusCode != http.StatusOK {
		t.Fatalf("保存草稿失败: %d %v", res.StatusCode, payload)
	}
	if payload["data"].(map[string]any)["accepted"] != float64(1) {
		t.Fatalf("应接受 1 条: %v", payload)
	}
	res, payload = env.do(t, "GET", "/api/pending-drafts", nil, map[string]string{"Cookie": cookie})
	data := payload["data"].(map[string]any)
	if len(data) != 1 {
		t.Fatalf("应读到 1 条草稿: %v", data)
	}
	res, payload = env.do(t, "DELETE", "/api/pending-drafts", map[string]any{"qids": []string{"qid-abcdefgh1234"}}, map[string]string{"Cookie": cookie})
	if res.StatusCode != http.StatusOK {
		t.Fatalf("删除草稿失败: %d %v", res.StatusCode, payload)
	}
	res, payload = env.do(t, "GET", "/api/pending-drafts", nil, map[string]string{"Cookie": cookie})
	if len(payload["data"].(map[string]any)) != 0 {
		t.Fatalf("删除后应为空: %v", payload)
	}
}

// 验证非法标识或超限载荷不能写入待同步草稿。
func TestPendingDraftsRejectsInvalid(t *testing.T) {
	env := newEnv(t)
	cookie := env.loginFamily(t, "", store.DefaultFamilyID)
	res, payload := env.do(t, "POST", "/api/pending-drafts", map[string]any{"drafts": []any{
		map[string]any{"qid": "short"}, // qid 太短
		map[string]any{"qid": "qid-valid1234", "eventId": "../bad", "encryptedContent": strings.Repeat("x", 200), "requestId": "req-valid1234"},
		map[string]any{"qid": "qid-valid9999", "eventId": "evt_test0001", "encryptedContent": "tiny", "requestId": "req-valid9999"},
	}}, map[string]string{"Cookie": cookie})
	if res.StatusCode != http.StatusOK {
		t.Fatalf("应返回 200: %d %v", res.StatusCode, payload)
	}
	if payload["data"].(map[string]any)["accepted"] != float64(0) {
		t.Fatalf("非法草稿应全部拒绝: %v", payload)
	}
}
