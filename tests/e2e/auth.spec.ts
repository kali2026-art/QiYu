import { expect, test } from '@playwright/test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { closeApp, configureModel, launchApp, type LaunchedApp } from './helpers'

let launched: LaunchedApp | null = null

test.afterEach(async () => {
  if (launched) await closeApp(launched.app, launched.dataDir)
  launched = null
})

test('本地账号注册、退出登录、多账号隔离、修改密码与记住登录持久化', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'qiyu-auth-e2e-'))
  try {
    // 1. 首次启动干净环境：展示注册引导
    launched = await launchApp({ dataDir, skipAuth: true })
    let { page } = launched
    await expect(page.getByText('创建你的本地账号')).toBeVisible()

    // 注册账号 A（勾选记住登录）
    await page.getByLabel('用户名').fill('Alice')
    await page.getByLabel('密码', { exact: true }).fill('AlicePass123')
    await page.getByLabel('确认密码').fill('AlicePass123')
    await page.getByRole('button', { name: '创建账号并进入栖语' }).click()

    await expect(page.getByRole('dialog', { name: '设置' })).toBeVisible({ timeout: 10000 })
    await page.getByRole('button', { name: '关闭设置' }).click()

    // 账号 A 配置专属模型并创建会话
    await configureModel(page, 'http://127.0.0.1:19999/v1')
    await page.getByLabel('新建对话').click()
    await expect(page.getByText('Alice')).toBeVisible()
    await expect(page.locator('nav li')).toHaveCount(1)

    // 2. 退出并切换为账号 B：验证完全隔离
    await page.getByRole('button', { name: '切换或退出账号' }).click()
    await expect(page.getByText('欢迎回到栖语')).toBeVisible()

    await page.getByRole('tab', { name: '注册新账号' }).click()
    await page.getByLabel('用户名').fill('Bob')
    await page.getByLabel('密码', { exact: true }).fill('BobPass123')
    await page.getByLabel('确认密码').fill('BobPass123')
    await page.getByRole('button', { name: '创建账号并进入栖语' }).click()

    await expect(page.getByRole('dialog', { name: '设置' })).toBeVisible({ timeout: 10000 })
    await page.getByRole('button', { name: '关闭设置' }).click()
    await expect(page.getByText('Bob')).toBeVisible()
    // 账号 B 没有任何会话
    await expect(page.locator('nav li')).toHaveCount(0)

    // 3. 切回账号 A，确认不展示已有账号且不自动填写，并在设置中修改密码
    await page.getByRole('button', { name: '切换或退出账号' }).click()
    await expect(page.getByText('本机已有账号')).toHaveCount(0)
    await expect(page.getByLabel('用户名')).toHaveValue('')
    await page.getByLabel('用户名').fill('Alice')
    await page.getByLabel('密码', { exact: true }).fill('WrongPass')
    await page.getByRole('button', { name: '登录进入栖语' }).click()
    await expect(page.getByRole('alert')).toContainText('用户名或密码错误')

    await page.getByLabel('密码', { exact: true }).fill('AlicePass123')
    await page.getByRole('button', { name: '登录进入栖语' }).click()
    // 账号 A 已配置过模型，直接进入主界面且原本的新对话仍在
    await expect(page.getByText('Alice')).toBeVisible({ timeout: 10000 })
    await expect(page.locator('nav li')).toHaveCount(1)

    await page.getByLabel('打开设置').click()
    await page.getByRole('tab', { name: '账号安全' }).click()
    await page.getByLabel('原密码').fill('AlicePass123')
    await page.getByLabel('新密码', { exact: true }).fill('AliceNewPass456')
    await page.getByLabel('确认新密码').fill('AliceNewPass456')
    await page.getByRole('button', { name: '保存新密码' }).click()
    await expect(page.getByText('密码已更新')).toBeVisible()
    await page.getByRole('button', { name: '关闭设置' }).click()

    // 4. 重启应用验证“记住登录状态”自动恢复 Alice 会话
    await launched.app.close()
    launched = await launchApp({ dataDir, skipAuth: true })
    page = launched.page
    await expect(page.getByText('Alice')).toBeVisible({ timeout: 10000 })
    await expect(page.locator('nav li')).toHaveCount(1)
  } finally {
    if (launched) {
      await launched.app.close().catch(() => undefined)
      launched = null
    }
    await rm(dataDir, { recursive: true, force: true }).catch(() => undefined)
  }
})
