import type { ChatRequest, Message, Provider, ProviderReplay, ToolCall } from '../providers/types'

/** One reply, streamed and put together as `loop.ts` does, for a run that has tools of its own. */
export async function replyOf(provider: Provider, req: ChatRequest, signal: AbortSignal): Promise<Message> {
  let content = ''
  let reasoning = ''
  let replay: ProviderReplay | undefined
  const calls: ToolCall[] = []
  for await (const e of provider.stream(req, signal)) {
    if (e.type === 'text') content += e.text
    if (e.type === 'reasoning') reasoning += e.text
    if (e.type === 'tool') calls.push(e.call)
    if (e.type === 'done') replay = e.replay
  }
  return {
    role: 'assistant',
    content: content || null,
    ...(calls.length ? { tool_calls: calls } : {}),
    ...(reasoning ? { reasoning_content: reasoning } : {}),
    ...(replay ? { provider: replay } : {})
  }
}
