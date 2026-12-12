// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AppApi } from '@shared/types'
import TitleBar from '../../src/renderer/src/components/TitleBar'

describe('TitleBar window controls', () => {
  const originalApi = window.api

  afterEach(() => {
    window.api = originalApi
  })

  it('调用最小化、最大化切换与关闭接口，并随主进程事件同步图标状态', async () => {
    let listener: ((payload: { maximized: boolean }) => void) | null = null
    let isMax = false

    const minimizeWindow = vi.fn().mockResolvedValue({ ok: true })
    const toggleMaximizeWindow = vi.fn().mockImplementation(async () => {
      isMax = !isMax
      return { maximized: isMax }
    })
    const closeWindow = vi.fn().mockResolvedValue({ ok: true })
    const isWindowMaximized = vi.fn().mockResolvedValue({ maximized: false })
    const onWindowMaximized = vi.fn((cb: (payload: { maximized: boolean }) => void) => {
      listener = cb
      return () => {
        listener = null
      }
    })

    window.api = {
      ...originalApi,
      minimizeWindow,
      toggleMaximizeWindow,
      closeWindow,
      isWindowMaximized,
      onWindowMaximized
    } as unknown as AppApi

    render(<TitleBar />)

    fireEvent.click(screen.getByRole('button', { name: '最小化窗口' }))
    expect(minimizeWindow).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: '最大化窗口' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '向下还原窗口' })).toBeInTheDocument()
    })

    act(() => {
      listener?.({ maximized: false })
    })
    expect(screen.getByRole('button', { name: '最大化窗口' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '关闭窗口' }))
    expect(closeWindow).toHaveBeenCalledTimes(1)
  })
})
