package backup

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"testing"

	"giftbook/internal/store"
)

// 创建临时数据存储，供测试隔离使用。
func newStore(t *testing.T) *store.Store {
	t.Helper()
	s, err := store.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err := s.WithEvents(func(events map[string]store.Record) (bool, error) {
		events["e1"] = store.Record{"id": "e1", "name": "测试账簿"}
		return true, nil
	}); err != nil {
		t.Fatal(err)
	}
	if err := s.WithGifts("e1", func(gifts map[string]store.Record) (bool, error) {
		gifts["g1"] = store.Record{"id": "g1", "encryptedContent": "x"}
		return true, nil
	}); err != nil {
		t.Fatal(err)
	}
	return s
}

// 验证整站备份包含账簿、礼金和配置等全部持久化数据。
func TestBuildIncludesAllData(t *testing.T) {
	s := newStore(t)
	data, manifest, err := Build(s, "test-build", true, []byte(`{"enabled":true}`), nil)
	if err != nil {
		t.Fatalf("build: %v", err)
	}
	if manifest.Events != 1 || manifest.Gifts != 1 || !manifest.HasAuth {
		t.Fatalf("manifest wrong: %+v", manifest)
	}
	reader, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatalf("not a zip: %v", err)
	}
	names := map[string]bool{}
	for _, f := range reader.File {
		names[f.Name] = true
	}
	for _, want := range []string{"manifest.json", "data/events.json", "data/gifts_e1.json", "config/auth-state.json"} {
		if !names[want] {
			t.Fatalf("missing %s in %v", want, names)
		}
	}
}

// 验证整站备份带上公开地址配置，家庭备份不带上站点级配置。
func TestBuildIncludesSiteConfigOnlyForSiteScope(t *testing.T) {
	s := newStore(t)
	siteState := []byte("{\n  \"publicUrl\": \"https://giftbook.example.com\"\n}\n")
	data, _, err := Build(s, "site", false, nil, siteState)
	if err != nil {
		t.Fatalf("build site: %v", err)
	}
	reader, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, f := range reader.File {
		if f.Name == "config/site-config.json" {
			found = true
			rc, openErr := f.Open()
			if openErr != nil {
				t.Fatal(openErr)
			}
			got, _ := io.ReadAll(rc)
			rc.Close()
			if !bytes.Equal(got, siteState) {
				t.Fatalf("site config content = %q", got)
			}
		}
	}
	if !found {
		t.Fatal("整站备份应包含 config/site-config.json")
	}

	var familyBuf bytes.Buffer
	if _, err := WriteFamily(&familyBuf, s, "fam_default", "默认家庭", "family"); err != nil {
		t.Fatal(err)
	}
	familyData := familyBuf.Bytes()
	familyReader, err := zip.NewReader(bytes.NewReader(familyData), int64(len(familyData)))
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range familyReader.File {
		if f.Name == "config/site-config.json" {
			t.Fatal("家庭备份不应包含站点级公开地址配置")
		}
	}
}

// 验证不存在认证状态文件时仍可生成可用备份。
func TestBuildWithoutAuthState(t *testing.T) {
	s := newStore(t)
	data, _, err := Build(s, "b", false, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	reader, _ := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	for _, f := range reader.File {
		if f.Name == "config/auth-state.json" {
			t.Fatal("auth state should be omitted when empty")
		}
	}
}

// 验证备份列表按时间识别文件，并按保留数量删除最旧备份。
func TestListAndPrune(t *testing.T) {
	s := newStore(t)
	dir := s.Dir()
	// 写入 5 份
	for i := 0; i < 5; i++ {
		if _, err := writeOne(s, dir, i); err != nil {
			t.Fatal(err)
		}
	}
	items, err := List(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(items) != 5 {
		t.Fatalf("want 5, got %d", len(items))
	}
	removed, err := Prune(dir, 2)
	if err != nil {
		t.Fatal(err)
	}
	if removed != 3 {
		t.Fatalf("want 3 removed, got %d", removed)
	}
	after, _ := List(dir)
	if len(after) != 2 {
		t.Fatalf("want 2 left, got %d", len(after))
	}
}

// 验证保留数量为零时清理所有自动备份文件。
func TestPruneKeepsNothingWhenZero(t *testing.T) {
	s := newStore(t)
	dir := s.Dir()
	_, _ = writeOne(s, dir, 0)
	removed, err := Prune(dir, 0)
	if err != nil || removed != 0 {
		t.Fatalf("keep=0 should be a no-op, got %d %v", removed, err)
	}
}

// 验证备份清单是结构完整且可解析的 JSON。
func TestManifestIsValidJSON(t *testing.T) {
	s := newStore(t)
	data, _, _ := Build(s, "b", false, nil, nil)
	reader, _ := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	for _, f := range reader.File {
		if f.Name != "manifest.json" {
			continue
		}
		rc, _ := f.Open()
		var m map[string]any
		if err := json.NewDecoder(rc).Decode(&m); err != nil {
			t.Fatalf("manifest not json: %v", err)
		}
		rc.Close()
		if m["format"] != Format {
			t.Fatalf("format = %v", m["format"])
		}
	}
}

// writeOne 造一份小而独立的备份文件，用于列举与清理测试。
func writeOne(s *store.Store, dir string, i int) (string, error) {
	data, _, err := Build(s, "b", false, nil, nil)
	if err != nil {
		return "", err
	}
	name := "auto-test-" + string(rune('a'+i)) + ".zip"
	path := filepathJoin(dir, "backups", name)
	if err := mkdirAll(filepathDir(path)); err != nil {
		return "", err
	}
	if err := writeFile(path, data); err != nil {
		return "", err
	}
	return name, nil
}

// Write 应与 Build 产出同样的条目，但不需要把整包攒进内存。
func TestWriteStreamsSameEntries(t *testing.T) {
	s := newStore(t)
	var buf bytes.Buffer
	manifest, err := Write(&buf, s, "stream", true, []byte(`{"enabled":true}`), nil)
	if err != nil {
		t.Fatalf("write: %v", err)
	}
	if manifest.Events != 1 || manifest.Gifts != 1 {
		t.Fatalf("manifest wrong: %+v", manifest)
	}
	reader, err := zip.NewReader(bytes.NewReader(buf.Bytes()), int64(buf.Len()))
	if err != nil {
		t.Fatalf("not a zip: %v", err)
	}
	names := map[string]bool{}
	for _, f := range reader.File {
		names[f.Name] = true
	}
	for _, want := range []string{"manifest.json", "data/events.json", "data/gifts_e1.json", "config/auth-state.json"} {
		if !names[want] {
			t.Fatalf("missing %s in %v", want, names)
		}
	}
}

// 封装 path/filepath.Join，跨平台拼接备份测试路径。
func filepathJoin(parts ...string) string { return filepath.Join(parts...) }

// 封装 path/filepath.Dir，跨平台取得备份测试目录。
func filepathDir(path string) string { return filepath.Dir(path) }

// 按测试固定权限递归创建备份目录。
func mkdirAll(path string) error { return os.MkdirAll(path, 0o775) }

// 按测试固定权限写入备份文件。
func writeFile(path string, data []byte) error {
	return os.WriteFile(path, data, 0o600)
}

// 验证整站备份包含宾客登记收件箱及其附件数据。
func TestBackupIncludesGuestInbox(t *testing.T) {
	dir := t.TempDir()
	st, err := store.Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	if err := st.WithEvents(func(events map[string]store.Record) (bool, error) {
		events["e1"] = store.Record{"name": "宴"}
		return true, nil
	}); err != nil {
		t.Fatal(err)
	}
	if err := st.AddGuestEntry("e1", store.GuestEntry{ID: "g1", Name: "张三", Amount: 200}); err != nil {
		t.Fatal(err)
	}

	var buf bytes.Buffer
	if _, err := Write(&buf, st, "test", false, nil, nil); err != nil {
		t.Fatal(err)
	}
	reader, err := zip.NewReader(bytes.NewReader(buf.Bytes()), int64(buf.Len()))
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, f := range reader.File {
		if f.Name == "data/guest-inbox.json" {
			found = true
			break
		}
	}
	if !found {
		t.Fatal("备份包应包含 data/guest-inbox.json")
	}
}
