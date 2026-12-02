package store

import "path/filepath"

// 待补传礼金的服务端副本。浏览器 localStorage 队列只是临时草稿，
// 这里在同一份密文入队时同步落盘到 data/pending-drafts.json，
// 避免用户清掉浏览器数据后丢失尚未写入账簿的礼金。
// 内容仍是 encryptedContent 密文；qid 由客户端生成，作为幂等键。

// 构造待补传草稿文件的固定路径。
func (s *Store) pendingDraftsPath() string {
	return filepath.Join(s.dir, "pending-drafts.json")
}

// 读取当前家庭的待补传草稿列表。
func (s *Store) ReadPendingDrafts() (map[string]Record, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return readMap(s.pendingDraftsPath())
}

// WithPendingDrafts 在写锁内修改草稿表，语义同 WithFamilies。
func (s *Store) WithPendingDrafts(fn func(drafts map[string]Record) (bool, error)) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	drafts, err := readMap(s.pendingDraftsPath())
	if err != nil {
		return err
	}
	changed, err := fn(drafts)
	if err != nil {
		return err
	}
	if changed {
		return writeJSON(s.pendingDraftsPath(), drafts)
	}
	return nil
}
