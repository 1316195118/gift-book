package api

import (
	"fmt"
	"net/http"
	"strings"
)

// 输出站点爬虫规则，并指向动态生成的 sitemap。
func (s *Server) handleRobots(w http.ResponseWriter, r *http.Request) {
	origin := s.siteOrigin(r)
	lines := []string{
		"User-agent: *",
		"Allow: /",
		"Disallow: /api/",
		"Disallow: /?gift=",
	}
	if origin != "" {
		lines = append(lines, "Sitemap: "+origin+"/sitemap.xml")
	}
	writeSEO(w, r, "text/plain; charset=utf-8", strings.Join(lines, "\n")+"\n")
}

// 输出公开页面的 sitemap；无法确定可信站点地址时返回 404。
func (s *Server) handleSitemap(w http.ResponseWriter, r *http.Request) {
	origin := s.siteOrigin(r)
	if origin == "" {
		fail(w, http.StatusNotFound, "无法确定站点地址")
		return
	}
	body := fmt.Sprintf(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>%s/</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>
  <url><loc>%s/privacy</loc><changefreq>yearly</changefreq><priority>0.4</priority></url>
  <url><loc>%s/terms</loc><changefreq>yearly</changefreq><priority>0.4</priority></url>
</urlset>
`, origin, origin, origin)
	writeSEO(w, r, "application/xml; charset=utf-8", body)
}

// 统一写入 SEO 响应的内容类型、缓存策略和 nosniff 安全头。
func writeSEO(w http.ResponseWriter, r *http.Request, contentType, body string) {
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Cache-Control", "public, max-age=3600")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if r.Method != http.MethodHead {
		_, _ = w.Write([]byte(body))
	}
}
