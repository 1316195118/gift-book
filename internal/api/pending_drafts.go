package api

import (
	"net/http"

	"giftbook/internal/store"
)

// 待补传礼金的服务端副本。前端把本地队列里的密文同步到这里落盘，
// 清掉浏览器数据后可从服务端恢复。内容始终是 encryptedContent 密文。
// 所有读写按 familyId 隔离，跨家庭一律看不到。

const maxPendingDrafts = 500

// 校验并裁剪待补传草稿，拒绝超限或畸形字段。
func cleanPendingDraft(raw any, familyID string) (string, store.Record, bool) {
	src, ok := raw.(map[string]any)
	if !ok {
		return "", nil, false
	}
	qid, _ := src["qid"].(string)
	if len(qid) < 8 || len(qid) > 80 {
		return "", nil, false
	}
	eventID, _ := src["eventId"].(string)
	if !eventIDPattern.MatchString(eventID) {
		return "", nil, false
	}
	content, _ := src["encryptedContent"].(string)
	if len(content) < 16 || len(content) > 200000 {
		return "", nil, false
	}
	requestID, _ := src["requestId"].(string)
	if len(requestID) < 8 || len(requestID) > 64 {
		return "", nil, false
	}
	clientAt, _ := src["clientAt"].(string)
	if len(clientAt) > 40 {
		clientAt = ""
	}
	nameHash, _ := src["nameHash"].(string)
	if len(nameHash) > 64 {
		nameHash = ""
	}
	draft := store.Record{
		"familyId":         familyID,
		"eventId":          eventID,
		"encryptedContent": content,
		"requestId":        requestID,
		"clientAt":         clientAt,
		"nameHash":         nameHash,
	}
	return qid, draft, true
}

// GET /api/pending-drafts：取回本家庭的待补传草稿。
func (s *Server) handlePendingDrafts(w http.ResponseWriter, r *http.Request) {
	family, ok := s.requireFamily(w, r)
	if !ok {
		return
	}
	drafts, err := s.store.ReadPendingDrafts()
	if err != nil {
		fail(w, http.StatusInternalServerError, "读取暂存失败")
		return
	}
	out := store.Record{}
	for qid, rec := range drafts {
		owner, _ := rec["familyId"].(string)
		if owner == family.ID {
			out[qid] = rec
		}
	}
	writeJSON(w, http.StatusOK, response{Success: true, Data: out})
}

// POST /api/pending-drafts：批量 upsert 草稿（幂等键是 qid）。
func (s *Server) handlePendingDraftsSave(w http.ResponseWriter, r *http.Request) {
	family, ok := s.requireFamily(w, r)
	if !ok || !s.requireFamilyEditor(w, r, family) {
		return
	}
	var body struct {
		Drafts []any `json:"drafts"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		fail(w, http.StatusBadRequest, "无效的请求数据")
		return
	}
	if len(body.Drafts) > maxPendingDrafts {
		fail(w, http.StatusBadRequest, "暂存数量超过上限")
		return
	}
	accepted := 0
	err := s.store.WithPendingDrafts(func(drafts map[string]store.Record) (bool, error) {
		mine := 0
		for _, rec := range drafts {
			if owner, _ := rec["familyId"].(string); owner == family.ID {
				mine++
			}
		}
		for _, raw := range body.Drafts {
			qid, draft, valid := cleanPendingDraft(raw, family.ID)
			if !valid {
				continue
			}
			if _, exists := drafts[qid]; !exists {
				if mine >= maxPendingDrafts {
					continue
				}
				mine++
			}
			drafts[qid] = draft
			accepted++
		}
		return true, nil
	})
	if err != nil {
		fail(w, http.StatusInternalServerError, "保存暂存失败")
		return
	}
	writeJSON(w, http.StatusOK, response{Success: true, Data: map[string]any{"accepted": accepted}})
}

// DELETE /api/pending-drafts：补传成功后删除服务端副本。
func (s *Server) handlePendingDraftsDelete(w http.ResponseWriter, r *http.Request) {
	family, ok := s.requireFamily(w, r)
	if !ok || !s.requireFamilyEditor(w, r, family) {
		return
	}
	var body struct {
		Qids []string `json:"qids"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		fail(w, http.StatusBadRequest, "无效的请求数据")
		return
	}
	err := s.store.WithPendingDrafts(func(drafts map[string]store.Record) (bool, error) {
		changed := false
		for _, qid := range body.Qids {
			rec, exists := drafts[qid]
			if !exists {
				continue
			}
			if owner, _ := rec["familyId"].(string); owner != family.ID {
				continue
			}
			delete(drafts, qid)
			changed = true
		}
		return changed, nil
	})
	if err != nil {
		fail(w, http.StatusInternalServerError, "清理暂存失败")
		return
	}
	writeJSON(w, http.StatusOK, response{Success: true})
}
