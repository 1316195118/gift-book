import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api.js', () => ({
  api: {
    listPendingDrafts: vi.fn(),
    savePendingDrafts: vi.fn(),
    deletePendingDrafts: vi.fn(),
  },
}))

let api
let draftSync
let offline
let st

beforeEach(async () => {
  vi.resetModules()
  localStorage.clear()
  api = (await import('../api.js')).api
  Object.values(api).forEach((fn) => fn.mockReset())
  api.savePendingDrafts.mockResolvedValue({})
  api.deletePendingDrafts.mockResolvedValue({})
  offline = await import('../offline.js')
  offline.setCacheFamily('fam_a')
  st = (await import('../../store.js')).state
  st.family = { id: 'fam_a' }
  draftSync = await import('../draft-sync.js')
})

describe('待补传草稿的服务端副本', () => {
  it('启动恢复：服务端草稿合并进本机队列，按 qid 去重且服务端优先', async () => {
    offline.writeQueue([
      { qid: 'q1', eventId: 'e1', encryptedContent: 'local-old', queuedAt: '2026-01-01T00:00:00Z' },
    ])
    api.listPendingDrafts.mockResolvedValue({
      data: {
        q1: { eventId: 'e1', encryptedContent: 'server-new', clientAt: '2026-01-01T09:00:00Z' },
        q2: { eventId: 'e2', encryptedContent: 'server-only', nameHash: 'h2' },
      },
    })

    const restored = await draftSync.restoreDraftsFromServer()

    expect(restored).toBe(1)
    const queue = offline.readQueue()
    expect(queue).toHaveLength(2)
    expect(queue.find((item) => item.qid === 'q1').encryptedContent).toBe('server-new')
    expect(queue.find((item) => item.qid === 'q2').nameHash).toBe('h2')
  })

  it('恢复失败时不动本机队列', async () => {
    offline.writeQueue([{ qid: 'q1', eventId: 'e1', encryptedContent: 'c1', queuedAt: '2026-01-01T00:00:00Z' }])
    api.listPendingDrafts.mockRejectedValue(new Error('offline'))

    expect(await draftSync.restoreDraftsFromServer()).toBe(0)
    expect(offline.readQueue()).toHaveLength(1)
  })

  it('入队自动写服务端副本，出队自动删除', async () => {
    draftSync.initDraftSync()
    const item = offline.enqueueGift({
      eventId: 'e1',
      encryptedContent: 'cipher-1',
      requestId: 'req-123456',
      clientAt: '2026-02-01T10:00:00Z',
      nameHash: 'hash-1',
    })

    expect(api.savePendingDrafts).toHaveBeenCalledTimes(1)
    const [drafts] = api.savePendingDrafts.mock.calls[0]
    expect(drafts[0]).toMatchObject({
      qid: item.qid,
      eventId: 'e1',
      encryptedContent: 'cipher-1',
      requestId: 'req-123456',
      clientAt: '2026-02-01T10:00:00Z',
      nameHash: 'hash-1',
    })

    offline.removeQueued(item.qid)
    expect(api.deletePendingDrafts).toHaveBeenCalledWith([item.qid])
  })

  it('没有家庭会话时不写服务端（避免写到别家）', async () => {
    st.family = null
    draftSync.syncDraftToServer({ qid: 'q9', eventId: 'e1', encryptedContent: 'cipher-2' })

    expect(api.savePendingDrafts).not.toHaveBeenCalled()
    expect(await draftSync.restoreDraftsFromServer()).toBe(0)
    expect(api.listPendingDrafts).not.toHaveBeenCalled()
  })
})
