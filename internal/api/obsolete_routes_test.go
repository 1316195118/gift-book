package api

import (
	"net/http"
	"testing"
)

// 确认生产路由表没有暴露测试、调试或模拟入口，未知 API 必须统一返回 404。
func TestObsoleteDevelopmentRoutesAreUnavailable(t *testing.T) {
	env := newEnv(t)
	routes := []string{
		"/api/test",
		"/api/test/seed",
		"/api/debug",
		"/api/debug/pprof",
		"/api/dev",
		"/api/mock",
	}
	methods := []string{http.MethodGet, http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete}
	for _, path := range routes {
		for _, method := range methods {
			res, payload := env.do(t, method, path, nil, nil)
			if res.StatusCode != http.StatusNotFound {
				t.Errorf("%s %s 应返回 404，实际为 %d", method, path, res.StatusCode)
			}
			if payload["success"] != false {
				t.Errorf("%s %s 应返回标准错误响应，实际为 %v", method, path, payload)
			}
		}
	}
}
