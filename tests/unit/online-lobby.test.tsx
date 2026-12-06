// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OnlineLobby } from '../../src/components/OnlineLobby'
import { ONLINE_UNCONFIGURED_MESSAGE } from '../../src/hooks/useWebSocket'

afterEach(cleanup)

describe('線上大廳', () => {
  it('ONL-8 未設定後端時顯示未開放、按鈕停用', () => {
    render(
      <OnlineLobby
        connectionState={{ isConfigured: false, isConnected: false, isConnecting: false, error: ONLINE_UNCONFIGURED_MESSAGE }}
        lastError={null}
        onJoinGame={vi.fn()}
        onBack={vi.fn()}
      />,
    )
    expect(screen.getByText(ONLINE_UNCONFIGURED_MESSAGE)).toBeTruthy()
    expect(screen.getByText('Disconnected')).toBeTruthy()
    for (const name of [/創建房間/, /加入房間/]) {
      expect((screen.getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(true)
    }
  })
})
