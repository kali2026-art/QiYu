import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  // CI 共享 Runner 上图谱惯性/动画类测试对时序敏感，失败时自动重试以排除偶发抖动
  retries: process.env.CI ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]]
})
