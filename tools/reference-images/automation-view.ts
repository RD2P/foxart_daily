export type AutomationUiStatus = 'idle' | 'running' | 'retrying' | 'paused' | 'completed'

export function isAutomationPromptFocused(
  status: AutomationUiStatus | undefined,
  currentPromptId: string | null | undefined,
) {
  return (status === 'running' || status === 'retrying' || status === 'paused')
    && Boolean(currentPromptId)
}