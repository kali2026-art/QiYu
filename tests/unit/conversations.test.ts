import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ConversationRepo } from '../../src/main/storage/conversations'

let dataDir: string
let repo: ConversationRepo

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'ai-chat-conv-'))
  repo = new ConversationRepo(dataDir)
  await repo.init()
})

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true })
})

describe('ConversationRepo', () => {
  it('创建后可以按 id 读回', async () => {
    const conversation = await repo.create('profile-1', null)

    expect(conversation.title).toBe('新对话')
    expect(conversation.messages).toEqual([])
    expect(conversation.profileId).toBe('profile-1')

    const loaded = await repo.get(conversation.id)
    expect(loaded.id).toBe(conversation.id)
    expect(loaded.createdAt).toBe(conversation.createdAt)
  })

  it('列表按 updatedAt 倒序返回摘要', async () => {
    const older = await repo.create('profile-1', null)
    const newer = await repo.create('profile-1', null)

    await repo.save({ ...older, updatedAt: 1000 })
    await repo.save({ ...newer, updatedAt: 2000 })

    const list = await repo.list()

    expect(list.map((item) => item.id)).toEqual([newer.id, older.id])
    expect(list[0]).toEqual({
      id: newer.id,
      title: '新对话',
      updatedAt: 2000,
      profileId: 'profile-1',
      personaId: null
    })
  })

  it('重命名不改变 updatedAt', async () => {
    const conversation = await repo.create('profile-1', null)
    await repo.save({ ...conversation, updatedAt: 1234 })

    const summary = await repo.rename(conversation.id, '关于长记忆')

    expect(summary.title).toBe('关于长记忆')
    expect(summary.updatedAt).toBe(1234)
    expect((await repo.get(conversation.id)).title).toBe('关于长记忆')
  })

  it('mutate 会刷新 updatedAt 并持久化', async () => {
    const conversation = await repo.create('profile-1', null)
    await repo.save({ ...conversation, updatedAt: 1 })

    const updated = await repo.mutate(conversation.id, (draft) => {
      draft.personaId = 'builtin:editor'
    })

    expect(updated.personaId).toBe('builtin:editor')
    expect(updated.updatedAt).toBeGreaterThan(1)
    expect((await repo.get(conversation.id)).personaId).toBe('builtin:editor')
  })

  it('删除会话时联动删除图片目录与记忆目录', async () => {
    const conversation = await repo.create('profile-1', null)
    await mkdir(join(dataDir, 'images', conversation.id), { recursive: true })
    await mkdir(join(dataDir, 'memories', conversation.id), { recursive: true })

    await repo.delete(conversation.id)

    await expect(
      stat(join(dataDir, 'conversations', `${conversation.id}.json`))
    ).rejects.toThrow()
    await expect(stat(join(dataDir, 'images', conversation.id))).rejects.toThrow()
    await expect(
      stat(join(dataDir, 'memories', conversation.id))
    ).rejects.toThrow()
  })

  it('init 把遗留的 streaming 消息修复为 aborted', async () => {
    const conversation = await repo.create('profile-1', null)
    conversation.messages.push({
      id: 'message-1',
      role: 'assistant',
      kind: 'text',
      content: '只写了一半',
      status: 'streaming',
      createdAt: Date.now()
    })
    await repo.save(conversation)

    const fresh = new ConversationRepo(dataDir)
    const result = await fresh.init()

    expect(result.corrupted).toBe(0)
    const loaded = await fresh.get(conversation.id)
    expect(loaded.messages[0].status).toBe('aborted')
  })

  it('init 统计损坏文件且列表跳过它们', async () => {
    await writeFile(
      join(dataDir, 'conversations', 'broken.json'),
      '{ not json',
      'utf8'
    )

    const fresh = new ConversationRepo(dataDir)
    const result = await fresh.init()

    expect(result.corrupted).toBe(1)
    expect(await fresh.list()).toEqual([])
  })

  it('拒绝非法会话 ID 以防路径穿越', async () => {
    await expect(repo.get('../config')).rejects.toThrow('非法会话 ID')
    await expect(repo.delete('a/b')).rejects.toThrow('非法会话 ID')
  })

  it('读取不存在的会话抛出明确错误', async () => {
    await expect(repo.get('missing')).rejects.toThrow('会话不存在')
  })

  it('截断消息或启动扫描时自动清理未引用的孤儿图片', async () => {
    const conversation = await repo.create('profile-1', null)
    const imgDir = join(dataDir, 'images', conversation.id)
    await mkdir(imgDir, { recursive: true })
    await writeFile(join(imgDir, 'kept.png'), '1')
    await writeFile(join(imgDir, 'dropped.png'), '2')
    await writeFile(join(imgDir, 'orphan-draft.png'), '3')

    await repo.mutate(conversation.id, (draft) => {
      draft.messages.push(
        {
          id: 'u1',
          role: 'user',
          kind: 'text',
          content: '图1',
          images: [{ id: 'i1', file: 'kept.png', width: 10, height: 10 }],
          status: 'done',
          createdAt: 1
        },
        {
          id: 'u2',
          role: 'user',
          kind: 'text',
          content: '图2',
          images: [{ id: 'i2', file: 'dropped.png', width: 10, height: 10 }],
          status: 'done',
          createdAt: 2
        }
      )
    })

    // 截断第二条消息时，dropped.png 自动回收，kept.png 保留
    await repo.mutate(conversation.id, (draft) => {
      draft.messages = draft.messages.slice(0, 1)
    })
    await expect(stat(join(imgDir, 'kept.png'))).resolves.toBeDefined()
    await expect(stat(join(imgDir, 'dropped.png'))).rejects.toThrow()

    // 启动初始化扫描时，未发送草稿 orphan-draft.png 也被清理
    const fresh = new ConversationRepo(dataDir)
    await fresh.init()
    await expect(stat(join(imgDir, 'orphan-draft.png'))).rejects.toThrow()
    await expect(stat(join(imgDir, 'kept.png'))).resolves.toBeDefined()
  })
})
