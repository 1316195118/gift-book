package api

import (
	"errors"
	"net/http"
	"sort"
	"strings"
	"time"

	"giftbook/internal/store"
)

const (
	maxHandovers = 240
	// 交账摘要只含现场汇总和少量备注，256 KiB 足以容纳表单，
	// 同时避免异常客户端借 240 条快照扩张账簿存储。
	maxHandoverCipherSize = 256 << 10
)

// 交账快照只保存客户端加密后的密文；服务端不知道实收金额、差额或备注。
func (s *Server) handleListHandovers(w http.ResponseWriter, r *http.Request, eventID string) {
	family, ok := s.requireFamily(w, r)
	if !ok {
		return
	}
	events, err := s.store.ReadEvents()
	if err != nil {
		fail(w, http.StatusInternalServerError, "账簿读取失败")
		return
	}
	event, exists := events[eventID]
	if !exists || !eventBelongsTo(event, family.ID) {
		fail(w, http.StatusNotFound, "事件不存在")
		return
	}
	if !s.requireLedgerKey(w, r, event) {
		return
	}
	list := handoverRecords(event)
	sort.Slice(list, func(i, j int) bool {
		return stringValue(list[i]["createdAt"]) > stringValue(list[j]["createdAt"])
	})
	writeJSON(w, http.StatusOK, response{Success: true, Data: list})
}

// 追加一份交账密文快照；不修改礼金、不同步会计总额。
func (s *Server) handleCreateHandover(w http.ResponseWriter, r *http.Request, eventID string) {
	family, ok := s.requireFamily(w, r)
	if !ok || !s.requireFamilyEditor(w, r, family) {
		return
	}
	var body struct {
		EncryptedContent string `json:"encryptedContent"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		fail(w, http.StatusBadRequest, "无效的请求数据")
		return
	}
	cipher := strings.TrimSpace(body.EncryptedContent)
	if len(cipher) > maxHandoverCipherSize {
		fail(w, http.StatusRequestEntityTooLarge, "交账摘要过大，请精简备注后重试")
		return
	}
	if err := validateCipher(cipher); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	var created store.Record
	var status int
	var message string
	err := s.store.Tx(eventID, false, func(events map[string]store.Record, gifts map[string]store.Record) (bool, bool, error) {
		event, exists := events[eventID]
		if !exists || !eventBelongsTo(event, family.ID) {
			status, message = http.StatusNotFound, "事件不存在"
			return false, false, errors.New(message)
		}
		if !ledgerRequestStillMatches(r, event) {
			status, message = http.StatusConflict, "账簿权限已变更，请刷新后重试"
			return false, false, errors.New(message)
		}
		list := handoverRecords(event)
		created = store.Record{
			"id": store.NewID(), "encryptedContent": cipher,
			"createdAt": time.Now().Format(time.RFC3339),
		}
		list = append(list, created)
		if len(list) > maxHandovers {
			list = list[len(list)-maxHandovers:]
		}
		raw := make([]any, len(list))
		for index, item := range list {
			raw[index] = map[string]any(item)
		}
		event["handovers"] = raw
		return true, false, nil
	})
	if err != nil {
		if status == 0 {
			status, message = http.StatusInternalServerError, "交账记录保存失败"
		}
		fail(w, status, message)
		return
	}
	s.audit(r, "保存交账复核", family.Name, eventID)
	writeJSON(w, http.StatusOK, response{Success: true, Data: created})
}

// 从账簿记录读取交账快照，并清理字段不完整的旧数据。
func handoverRecords(event store.Record) []store.Record {
	raw, _ := event["handovers"].([]any)
	out := make([]store.Record, 0, len(raw))
	for _, value := range raw {
		item := recordValue(value)
		cipher := stringValue(item["encryptedContent"])
		if item == nil || validateCipher(cipher) != nil {
			continue
		}
		out = append(out, store.Record{
			"id": stringValue(item["id"]), "encryptedContent": cipher,
			"createdAt": stringValue(item["createdAt"]),
		})
	}
	return out
}
