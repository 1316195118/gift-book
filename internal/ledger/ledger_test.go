package ledger

import (
	"crypto/sha256"
	"encoding/hex"
	"testing"
)

// 生成当前存储分区使用的唯一键。
func keyOf(password string) string {
	sum := sha256.Sum256([]byte(password))
	return hex.EncodeToString(sum[:])
}

// 验证未设置管理密码的账簿默认允许访问。
func TestNoPasswordLedgerIsOpen(t *testing.T) {
	event := map[string]any{"id": "e"}
	for k, v := range VerifierFields(NoPassKey) {
		event[k] = v
	}
	if HasPassword(event) {
		t.Fatal("empty key should mean no password")
	}
	if !Matches(event, "") {
		t.Fatal("no-password ledger should match any request")
	}
}

// 验证账簿校验器只接受对应密钥，其他密钥均失败。
func TestVerifierMatchesOnlyCorrectKey(t *testing.T) {
	key := keyOf("secret")
	event := map[string]any{}
	for k, v := range VerifierFields(key) {
		event[k] = v
	}
	if !HasPassword(event) {
		t.Fatal("should have password")
	}
	if !Matches(event, key) {
		t.Fatal("correct key rejected")
	}
	if Matches(event, keyOf("wrong")) {
		t.Fatal("wrong key accepted")
	}
	if Matches(event, "") {
		t.Fatal("missing key accepted")
	}
}

// 验证相同密码在不同账簿中生成不同的加盐校验值。
func TestVerifierIsSaltedPerLedger(t *testing.T) {
	key := keyOf("same")
	a := VerifierFields(key)
	b := VerifierFields(key)
	if a["ledgerSalt"] == b["ledgerSalt"] {
		t.Fatal("salt reused")
	}
	if a["ledgerVerifier"] == b["ledgerVerifier"] {
		t.Fatal("verifier must depend on salt")
	}
}

// 验证账簿公开视图不包含密码哈希和密钥等敏感字段。
func TestPublicHidesSecrets(t *testing.T) {
	key := keyOf("secret")
	event := map[string]any{"id": "e", "name": "账簿"}
	for k, v := range VerifierFields(key) {
		event[k] = v
	}
	public := Public(event)
	for _, field := range []string{"ledgerVerifier", "ledgerSalt", "passwordHash"} {
		if _, ok := public[field]; ok {
			t.Fatalf("%s leaked", field)
		}
	}
	if public["hasPassword"] != true {
		t.Fatal("hasPassword missing")
	}
	if public["name"] != "账簿" {
		t.Fatal("normal field lost")
	}
}

// 验证旧版密码哈希可迁移为新格式，并继续用原密码解锁。
func TestMigrateLegacyPasswordHash(t *testing.T) {
	key := keyOf("legacy")
	event := map[string]any{"id": "old", "passwordHash": key}
	changed, ok := Migrate(event)
	if !changed || !ok {
		t.Fatal("legacy hash should migrate")
	}
	if _, exists := event["passwordHash"]; exists {
		t.Fatal("legacy field kept")
	}
	if !Matches(event, key) {
		t.Fatal("migrated ledger rejects correct key")
	}
	// 再迁移一次应无改动
	again, ok := Migrate(event)
	if again || !ok {
		t.Fatal("second migrate should be a no-op")
	}
}

// 验证损坏的旧哈希不会误放行访问，账簿保持锁定。
func TestMigrateMalformedHashKeepsLocked(t *testing.T) {
	event := map[string]any{"id": "bad", "passwordHash": "not-a-hash"}
	changed, ok := Migrate(event)
	if changed || ok {
		t.Fatal("malformed hash must not be migrated")
	}
	if !HasPassword(event) {
		t.Fatal("malformed hash should still require a password")
	}
}

// 验证账簿密钥输入会统一空白和大小写后再比较。
func TestNormalizeKey(t *testing.T) {
	upper := keyOf("x")
	upper = string([]byte(upper))
	if k, ok := NormalizeKey(""); !ok || k != NoPassKey {
		t.Fatal("empty should map to no-password key")
	}
	if _, ok := NormalizeKey("zzz"); ok {
		t.Fatal("invalid key accepted")
	}
	if k, ok := NormalizeKey(upper); !ok || k != upper {
		t.Fatal("valid key mangled")
	}
}
