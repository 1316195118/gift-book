package api

import (
	"errors"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	"giftbook/internal/auth"
	"giftbook/internal/store"
)

// 家庭成员授权只保存配对码哈希；明文配对码仅在创建时返回一次。
const memberCookieGrantPrefix = "member-"

type familyMemberPublic struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Role       string `json:"role"`
	CreatedAt  string `json:"createdAt"`
	LastUsedAt string `json:"lastUsedAt,omitempty"`
}

// 安全转换任意 JSON 对象值，兼容落盘前后两种 map 类型。
func recordValue(value any) store.Record {
	switch item := value.(type) {
	case store.Record:
		return item
	case map[string]any:
		return store.Record(item)
	default:
		return nil
	}
}

// 读取家庭记录中的成员授权表，损坏的单项直接忽略。
func familyMemberRecords(rec store.Record) map[string]store.Record {
	out := map[string]store.Record{}
	raw := recordValue(rec["members"])
	for id, value := range raw {
		member := recordValue(value)
		if member == nil || strings.TrimSpace(stringValue(member["codeHash"])) == "" {
			continue
		}
		out[id] = member
	}
	return out
}

// 把成员授权表写回家庭记录。
func setFamilyMemberRecords(rec store.Record, members map[string]store.Record) {
	raw := make(map[string]any, len(members))
	for id, member := range members {
		raw[id] = map[string]any(member)
	}
	rec["members"] = raw
}

// 根据 Cookie 中的授权标识解析当前角色；权限变更下一次请求立即生效。
func familyGrantRole(rec store.Record, grant string) (string, bool) {
	if grant == "" || grant == "owner" {
		return "admin", true
	}
	member, ok := familyMemberRecords(rec)[grant]
	if !ok {
		return "", false
	}
	return normalizeFamilyRole(stringValue(member["role"])), true
}

// 生成便于手抄、但仍有足够熵的家庭成员配对码。
func newMemberPairingCode() string {
	raw := strings.ToUpper(randomFamilyHex(8))
	return raw[0:4] + "-" + raw[4:8] + "-" + raw[8:12] + "-" + raw[12:16]
}

// 去除配对码里的分隔符和空白，仅用于哈希比较。
func normalizeMemberCode(code string) string {
	return strings.ToUpper(strings.ReplaceAll(strings.TrimSpace(code), "-", ""))
}

// 家庭管理员创建成员授权，并一次性返回配对码。
func (s *Server) handleCreateFamilyMember(w http.ResponseWriter, r *http.Request) {
	family, ok := s.requireFamily(w, r)
	if !ok || !s.requireFamilyManager(w, r, family) {
		return
	}
	var body struct {
		Name string `json:"name"`
		Role string `json:"role"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		fail(w, http.StatusBadRequest, "无效的请求数据")
		return
	}
	name := strings.TrimSpace(body.Name)
	if name == "" || len([]rune(name)) > 30 {
		fail(w, http.StatusBadRequest, "成员名称不能为空，且不超过 30 个字")
		return
	}
	role := normalizeFamilyRole(body.Role)
	code := newMemberPairingCode()
	normalized := normalizeMemberCode(code)
	salt := randomFamilyHex(16)
	memberID := "mem_" + randomFamilyHex(6)
	now := time.Now().Format("2006-01-02 15:04:05")
	member := store.Record{
		"id": memberID, "name": name, "role": role, "createdAt": now,
		"codeHash": hashFamilyCode(normalized, salt), "salt": salt,
	}
	err := s.store.WithFamilies(func(families map[string]store.Record) (bool, error) {
		rec, exists := families[family.ID]
		if !exists {
			return false, errors.New("家庭不存在")
		}
		members := familyMemberRecords(rec)
		members[memberID] = member
		setFamilyMemberRecords(rec, members)
		rec["updatedAt"] = now
		return true, nil
	})
	if err != nil {
		fail(w, http.StatusInternalServerError, "成员授权保存失败")
		return
	}
	s.audit(r, "创建家庭成员", family.Name, name+" · "+role)
	writeJSON(w, http.StatusOK, response{Success: true, Data: map[string]any{
		"member": familyMemberPublic{
			ID: memberID, Name: name, Role: role, CreatedAt: now,
		},
		"pairingCode": code,
	}})
}

// 家庭管理员列出当前成员，不返回配对码或哈希。
func (s *Server) handleListFamilyMembers(w http.ResponseWriter, r *http.Request) {
	family, ok := s.requireFamily(w, r)
	if !ok || !s.requireFamilyManager(w, r, family) {
		return
	}
	families, err := s.store.ReadFamilies()
	if err != nil {
		fail(w, http.StatusInternalServerError, "家庭数据读取失败")
		return
	}
	rec := families[family.ID]
	members := familyMemberRecords(rec)
	list := make([]familyMemberPublic, 0, len(members))
	for id, member := range members {
		list = append(list, familyMemberPublic{
			ID: id, Name: stringValue(member["name"]),
			Role:       normalizeFamilyRole(stringValue(member["role"])),
			CreatedAt:  stringValue(member["createdAt"]),
			LastUsedAt: stringValue(member["lastUsedAt"]),
		})
	}
	sort.Slice(list, func(i, j int) bool {
		if list[i].CreatedAt != list[j].CreatedAt {
			return list[i].CreatedAt < list[j].CreatedAt
		}
		return list[i].ID < list[j].ID
	})
	writeJSON(w, http.StatusOK, response{Success: true, Data: list})
}

// 家庭管理员撤销一个成员授权；该设备的下一次请求立即失效。
func (s *Server) handleDeleteFamilyMember(w http.ResponseWriter, r *http.Request, memberID string) {
	family, ok := s.requireFamily(w, r)
	if !ok || !s.requireFamilyManager(w, r, family) {
		return
	}
	if !eventIDPattern.MatchString(memberID) {
		fail(w, http.StatusBadRequest, "无效的成员ID")
		return
	}
	removed := ""
	err := s.store.WithFamilies(func(families map[string]store.Record) (bool, error) {
		rec, exists := families[family.ID]
		if !exists {
			return false, errors.New("家庭不存在")
		}
		members := familyMemberRecords(rec)
		member, exists := members[memberID]
		if !exists {
			return false, errors.New("成员不存在")
		}
		removed = stringValue(member["name"])
		delete(members, memberID)
		setFamilyMemberRecords(rec, members)
		rec["updatedAt"] = time.Now().Format("2006-01-02 15:04:05")
		return true, nil
	})
	if err != nil {
		fail(w, http.StatusNotFound, err.Error())
		return
	}
	s.audit(r, "撤销家庭成员", family.Name, removed)
	writeJSON(w, http.StatusOK, response{Success: true})
}

// 家庭成员用配对码登录；角色从服务端授权表读取并写入签名 Cookie。
func (s *Server) handleMemberLogin(w http.ResponseWriter, r *http.Request) {
	var body struct {
		FamilyID string `json:"familyId"`
		Code     string `json:"memberCode"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		fail(w, http.StatusBadRequest, "无效的请求数据")
		return
	}
	familyID := strings.TrimSpace(body.FamilyID)
	code := normalizeMemberCode(body.Code)
	if code == "" {
		fail(w, http.StatusBadRequest, "请输入成员配对码")
		return
	}
	throttleScope := familyID
	if throttleScope == "" {
		throttleScope = "member-code"
	}
	throttleTarget := auth.ThrottleTarget("family-member", s.auth.ClientIP(r), throttleScope)
	if s.auth.ThrottleLocked(throttleTarget) {
		retry := s.auth.ThrottleRetryAfter(throttleTarget)
		w.Header().Set("Retry-After", strconv.Itoa(auth.RetryAfterSeconds(retry)))
		failCode(w, http.StatusTooManyRequests, "family_locked",
			"配对码错误次数过多，请 "+auth.RetryAfterLabel(retry)+"后再试")
		return
	}
	families, err := s.store.ReadFamilies()
	if err != nil {
		fail(w, http.StatusInternalServerError, "家庭数据读取失败")
		return
	}
	var family familyInfo
	var matchedID string
	for candidateID, candidateRec := range families {
		if familyID != "" && candidateID != familyID {
			continue
		}
		candidate := familyFromRecord(candidateID, candidateRec)
		if candidate.Archived {
			continue
		}
		for id, member := range familyMemberRecords(candidateRec) {
			salt := stringValue(member["salt"])
			expected := stringValue(member["codeHash"])
			if expected != "" && hashFamilyCode(code, salt) == expected {
				family, matchedID = candidate, id
				break
			}
		}
		if matchedID != "" {
			break
		}
	}
	if matchedID == "" {
		s.auth.ThrottleFail(throttleTarget, code)
		failCode(w, http.StatusForbidden, "member_code", "成员配对码不正确或已被撤销")
		return
	}
	s.auth.ThrottleClear(throttleTarget)
	var role string
	_ = s.store.WithFamilies(func(families map[string]store.Record) (bool, error) {
		current, ok := families[family.ID]
		if !ok {
			return false, errors.New("家庭不存在")
		}
		members := familyMemberRecords(current)
		member, ok := members[matchedID]
		if !ok {
			return false, errors.New("成员不存在")
		}
		role = normalizeFamilyRole(stringValue(member["role"]))
		member["lastUsedAt"] = time.Now().Format("2006-01-02 15:04:05")
		setFamilyMemberRecords(current, members)
		return true, nil
	})
	if role == "" {
		fail(w, http.StatusForbidden, "成员授权已失效")
		return
	}
	s.setFamilyCookieWithGrant(w, r, family.ID, family.SessionEpoch, matchedID)
	out := family.public()
	out.Role = role
	out.CanEdit = familyRoleCanEdit(role)
	out.CanManage = role == "admin"
	out.CanManageMembers = role == "admin"
	writeJSON(w, http.StatusOK, response{Success: true, Data: out})
}
