package api

import (
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

const siteConfigFile = "site-config.json"

// siteConfig 是网页可编辑、需跨重启保留的站点级配置。
type siteConfig struct {
	PublicURL string `json:"publicUrl"`
}

// publicURLAccess 汇总当前生效地址及来源，供公开链接与设置页共同读取。
type publicURLAccess struct {
	SavedURL     string
	EnvURL       string
	DetectedURL  string
	EffectiveURL string
	Source       string
}

// sitePublicURLInfo 是公开地址接口返回给前端的稳定结构。
type sitePublicURLInfo struct {
	SavedURL     string `json:"savedUrl"`
	EnvURL       string `json:"envUrl"`
	DetectedURL  string `json:"detectedUrl"`
	EffectiveURL string `json:"effectiveUrl"`
	Source       string `json:"source"`
	Admin        bool   `json:"admin"`
}

// 返回站点配置文件路径；未单独指定配置目录时跟随账簿数据目录。
func (s *Server) siteConfigPath() string {
	dir := strings.TrimSpace(s.configDir)
	if dir == "" && s.store != nil {
		dir = s.store.Dir()
	}
	if dir == "" {
		return ""
	}
	return filepath.Join(dir, siteConfigFile)
}

// 启动时读取网页保存的公开地址，配置损坏时记录告警并安全回退。
func (s *Server) loadSavedPublicURL() {
	path := s.siteConfigPath()
	if path == "" {
		return
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		if !os.IsNotExist(err) {
			log.Printf("读取公开访问地址配置失败，将使用环境变量或当前主机: %v", err)
		}
		return
	}
	var cfg siteConfig
	if err := json.Unmarshal(raw, &cfg); err != nil {
		log.Printf("公开访问地址配置格式损坏，已安全忽略: %v", err)
		return
	}
	value := strings.TrimSpace(cfg.PublicURL)
	if value == "" {
		return
	}
	normalized := normalizePublicURL(value)
	if normalized == "" {
		log.Printf("公开访问地址配置无效，已安全忽略")
		return
	}
	s.publicURLMu.Lock()
	s.publicURL = normalized
	s.publicURLMu.Unlock()
}

// 以写临时文件、刷盘、原子改名的方式保存公开地址，避免断电留下半份 JSON。
func (s *Server) writeSavedPublicURL(value string) error {
	path := s.siteConfigPath()
	if path == "" {
		return fmt.Errorf("配置目录不可用")
	}
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o775); err != nil {
		return err
	}
	raw, err := json.MarshalIndent(siteConfig{PublicURL: value}, "", "  ")
	if err != nil {
		return err
	}
	raw = append(raw, '\n')
	file, err := os.CreateTemp(dir, ".site-config-*.tmp")
	if err != nil {
		return err
	}
	tmp := file.Name()
	cleanup := func() {
		_ = file.Close()
		_ = os.Remove(tmp)
	}
	if err := file.Chmod(0o600); err != nil {
		cleanup()
		return err
	}
	if _, err := file.Write(raw); err != nil {
		cleanup()
		return err
	}
	if err := file.Sync(); err != nil {
		cleanup()
		return err
	}
	if err := file.Close(); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	if err := os.Rename(tmp, path); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	syncSiteConfigDir(dir)
	return nil
}

// 导出公开地址配置供整站备份使用；配置损坏时不把坏文件带进备份。
func (s *Server) exportSiteState() []byte {
	path := s.siteConfigPath()
	if path == "" {
		return nil
	}
	raw, err := os.ReadFile(path)
	if err != nil || validateSiteState(raw) != nil {
		return nil
	}
	return raw
}

// 校验备份里的公开地址配置，避免还原时写入被篡改的域名。
func validateSiteState(raw []byte) error {
	var cfg siteConfig
	if err := json.Unmarshal(raw, &cfg); err != nil {
		return errors.New("公开地址配置损坏")
	}
	value := strings.TrimSpace(cfg.PublicURL)
	if value != "" && normalizePublicURL(value) == "" {
		return errors.New("公开地址配置无效")
	}
	return nil
}

// 从整站备份还原公开地址配置；旧备份缺少该条目时不会调用。
func (s *Server) importSiteState(raw []byte) error {
	if err := validateSiteState(raw); err != nil {
		return err
	}
	var cfg siteConfig
	if err := json.Unmarshal(raw, &cfg); err != nil {
		return err
	}
	normalized := normalizePublicURL(strings.TrimSpace(cfg.PublicURL))
	if err := s.writeSavedPublicURL(normalized); err != nil {
		return err
	}
	s.publicURLMu.Lock()
	s.publicURL = normalized
	s.publicURLMu.Unlock()
	return nil
}

// 尽量刷新配置目录项；Windows 不允许目录同步时静默跳过。
func syncSiteConfigDir(dir string) {
	handle, err := os.Open(dir)
	if err != nil {
		return
	}
	_ = handle.Sync()
	_ = handle.Close()
}

// 返回网页保存的公开根地址；空字符串表示没有网页级覆盖。
func (s *Server) savedPublicURL() string {
	s.publicURLMu.RLock()
	defer s.publicURLMu.RUnlock()
	return s.publicURL
}

// 从可信代理头或直接请求推断当前可访问的站点根地址。
func (s *Server) detectedSiteOrigin(r *http.Request) string {
	if r == nil {
		return ""
	}
	host := strings.TrimSpace(r.Host)
	scheme := "http"
	if s.trustProxyFor(r) {
		if forwardedProto := firstForwardedValue(r.Header.Get("X-Forwarded-Proto")); forwardedProto == "http" || forwardedProto == "https" {
			scheme = forwardedProto
		}
		if forwardedHost := firstForwardedValue(r.Header.Get("X-Forwarded-Host")); validRequestHost(forwardedHost) {
			host = forwardedHost
		}
	} else if s.isHTTPS(r) {
		scheme = "https"
	}
	if !validRequestHost(host) {
		return ""
	}
	return scheme + "://" + host
}

// 按“网页保存值 > 环境变量 > 当前请求”顺序返回有效公开地址和来源。
func (s *Server) sitePublicURLAccess(r *http.Request) publicURLAccess {
	saved := s.savedPublicURL()
	env := normalizePublicURL(s.envPublicURL)
	if saved != "" {
		return publicURLAccess{SavedURL: saved, EnvURL: env, EffectiveURL: saved, Source: "saved"}
	}
	if env != "" {
		return publicURLAccess{EnvURL: env, EffectiveURL: env, Source: "env"}
	}
	detected := s.detectedSiteOrigin(r)
	return publicURLAccess{DetectedURL: detected, EffectiveURL: detected, Source: "detected"}
}

// 把内部访问信息转换为 API 响应，供所有宾客码和来访码共用。
func (s *Server) publicURLInfo(r *http.Request, admin bool) sitePublicURLInfo {
	access := s.sitePublicURLAccess(r)
	return sitePublicURLInfo{
		SavedURL:     access.SavedURL,
		EnvURL:       access.EnvURL,
		DetectedURL:  access.DetectedURL,
		EffectiveURL: access.EffectiveURL,
		Source:       access.Source,
		Admin:        admin,
	}
}

// 返回当前有效公开地址、回退来源与当前设备的管理员编辑权限。
func (s *Server) handleSitePublicURL(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, response{
		Success: true,
		Data:    s.publicURLInfo(r, s.isSiteAdmin(r)),
	})
}

// 保存或清除网页级公开地址；保存成功后立即影响后续链接生成与 SEO 地址。
func (s *Server) handleSitePublicURLSave(w http.ResponseWriter, r *http.Request) {
	if !s.isSiteAdmin(r) {
		failCode(w, http.StatusForbidden, "admin_required", "只有站点管理员可以修改公开访问地址")
		return
	}
	var body struct {
		URL string `json:"url"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		fail(w, http.StatusBadRequest, "无效的请求数据")
		return
	}
	raw := strings.TrimSpace(body.URL)
	normalized := ""
	if raw != "" {
		normalized = normalizePublicURL(raw)
		if normalized == "" {
			fail(w, http.StatusBadRequest, "请填写 http:// 或 https:// 开头的域名根地址，不能包含账号、查询参数、片段或子路径")
			return
		}
	}
	if err := s.writeSavedPublicURL(normalized); err != nil {
		log.Printf("保存公开访问地址失败: %v", err)
		fail(w, http.StatusInternalServerError, "公开访问地址保存失败")
		return
	}
	s.publicURLMu.Lock()
	s.publicURL = normalized
	s.publicURLMu.Unlock()
	if normalized == "" {
		s.audit(r, "清除公开访问地址", "", "")
	} else {
		s.audit(r, "修改公开访问地址", "", normalized)
	}
	writeJSON(w, http.StatusOK, response{
		Success: true,
		Message: "公开访问地址已保存",
		Data:    s.publicURLInfo(r, true),
	})
}
