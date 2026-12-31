import { describe, expect, it } from 'vitest'
import { isAutomationPromptFocused } from './automation-view'

describe('automation prompt focus', () => {
  it('keeps the current prompt focused while retrying', () => {
    expect(isAutomationPromptFocused('retrying', 'shell')).toBe(true)
  })

  it('does not focus a prompt when automation is inactive or has no current prompt', () => {
    expect(isAutomationPromptFocused('idle', 'shell')).toBe(false)
    expect(isAutomationPromptFocused('completed', 'shell')).toBe(false)
    expect(isAutomationPromptFocused('running', null)).toBe(false)
    expect(isAutomationPromptFocused('running', undefined)).toBe(false)
  })
})