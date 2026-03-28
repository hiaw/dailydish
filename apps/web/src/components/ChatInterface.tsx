import { createSignal, createEffect, For, Show, onMount } from 'solid-js';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
}

export default function ChatInterface() {
  const [messages, setMessages] = createSignal<Message[]>([]);
  const [input, setInput] = createSignal('');
  const [streaming, setStreaming] = createSignal(false);
  const [error, setError] = createSignal('');
  const [streamingMessageId, setStreamingMessageId] = createSignal<string | null>(null);
  let messagesEndRef: HTMLDivElement | undefined;
  let textareaRef: HTMLTextAreaElement | undefined;

  const scrollToBottom = () => {
    messagesEndRef?.scrollIntoView({ behavior: 'smooth' });
  };

  createEffect(() => {
    messages();
    scrollToBottom();
  });

  onMount(() => {
    if (messages().length === 0) {
      setMessages([{
        id: 'welcome',
        role: 'assistant',
        content: "Hi! I'm your personal AI chef. Tell me what's in your fridge, and I'll suggest what to cook! 🍳",
        timestamp: new Date(),
      }]);
    }
  });

  const sendMessage = async () => {
    const content = input().trim();
    if (!content || streaming()) return;

    setInput('');
    setError('');
    setStreaming(true);

    const userMsg: Message = {
      id: crypto.randomUUID(),
      role: 'user',
      content,
      timestamp: new Date(),
    };
    setMessages(prev => [...prev, userMsg]);

    const assistantMsgId = crypto.randomUUID();
    setStreamingMessageId(assistantMsgId);
    setMessages(prev => [...prev, {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      timestamp: new Date(),
    }]);

    try {
      const response = await fetch('/api/agent/message', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || `Request failed (${response.status})`);
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error('No response body');

      const decoder = new TextDecoder();
      let fullContent = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n');

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6).trim();
            if (data === '[DONE]') continue;
            try {
              const parsed = JSON.parse(data);
              if (parsed.content) {
                fullContent += parsed.content;
                setMessages(prev => prev.map(m =>
                  m.id === assistantMsgId ? { ...m, content: fullContent } : m
                ));
              }
            } catch { /**/ }
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection lost. Please try again.');
      setMessages(prev => prev.filter(m => m.id !== assistantMsgId));
    } finally {
      setStreaming(false);
      setStreamingMessageId(null);
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const retryProvisioning = async () => {
    try {
      await fetch('/api/agent/retry-provision', {
        method: 'POST',
        credentials: 'include',
      });
    } catch { /* retry is best-effort, polling will pick up status */ }
  };

  return (
    <div class="chat-container">
      <div class="chat-messages">
        <For each={messages()}>
          {(msg) => (
            <div class={`message message-${msg.role}`}>
              <div class="message-icon">{msg.role === 'user' ? '👤' : '🍳'}</div>
              <div class="message-content">
                <div class="message-text">{msg.content}</div>
                <div class="message-time">
                  {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
            </div>
          )}
        </For>
        <Show when={streaming()}>
          <div class="message message-assistant">
            <div class="message-icon">🍳</div>
            <div class="message-content">
              <div class="typing-indicator">
                <span></span><span></span><span></span>
              </div>
            </div>
          </div>
        </Show>
        <Show when={error()}>
          <div class="error-banner">
            <span>{error()}</span>
            <button onClick={() => { setError(''); sendMessage(); }}>Retry</button>
          </div>
        </Show>
        <div ref={messagesEndRef} />
      </div>

      <div class="chat-input-area">
        <textarea
          ref={textareaRef}
          class="chat-input"
          placeholder="Tell me what you have in your fridge..."
          value={input()}
          onInput={(e) => setInput(e.currentTarget.value)}
          onKeyDown={handleKeyDown}
          disabled={streaming()}
          rows={1}
        />
        <button
          class="send-button"
          onClick={sendMessage}
          disabled={!input().trim() || streaming()}
        >
          Send
        </button>
      </div>

      <style>{`
        .chat-container {
          display: flex;
          flex-direction: column;
          height: 100%;
          max-width: 800px;
          margin: 0 auto;
          padding: 1rem;
        }
        .chat-messages {
          flex: 1;
          overflow-y: auto;
          padding: 1rem 0;
          display: flex;
          flex-direction: column;
          gap: 1rem;
        }
        .message {
          display: flex;
          gap: 0.75rem;
          max-width: 80%;
        }
        .message-user {
          margin-left: auto;
          flex-direction: row-reverse;
        }
        .message-icon {
          font-size: 1.5rem;
          flex-shrink: 0;
        }
        .message-content {
          background: #f5f5f4;
          padding: 0.75rem 1rem;
          border-radius: 12px;
        }
        .message-user .message-content {
          background: #1B4332;
          color: white;
        }
        .message-text {
          white-space: pre-wrap;
          line-height: 1.5;
        }
        .message-time {
          font-size: 0.75rem;
          color: #888;
          margin-top: 0.25rem;
        }
        .message-user .message-time {
          color: rgba(255,255,255,0.7);
        }
        .chat-input-area {
          display: flex;
          gap: 0.75rem;
          padding: 1rem 0;
          border-top: 1px solid #e5e5e5;
        }
        .chat-input {
          flex: 1;
          padding: 0.75rem 1rem;
          border: 1px solid #d4d4d4;
          border-radius: 8px;
          font-size: 1rem;
          font-family: inherit;
          resize: none;
          outline: none;
        }
        .chat-input:focus { border-color: #1B4332; }
        .chat-input:disabled { background: #f5f5f4; }
        .send-button {
          padding: 0.75rem 1.5rem;
          background: #1B4332;
          color: white;
          border: none;
          border-radius: 8px;
          font-size: 1rem;
          cursor: pointer;
        }
        .send-button:disabled { opacity: 0.6; cursor: not-allowed; }
        .typing-indicator {
          display: flex;
          gap: 4px;
          padding: 4px 0;
        }
        .typing-indicator span {
          width: 8px;
          height: 8px;
          background: #888;
          border-radius: 50%;
          animation: bounce 1.4s infinite ease-in-out;
        }
        .typing-indicator span:nth-child(1) { animation-delay: 0s; }
        .typing-indicator span:nth-child(2) { animation-delay: 0.2s; }
        .typing-indicator span:nth-child(3) { animation-delay: 0.4s; }
        @keyframes bounce {
          0%, 80%, 100% { transform: scale(0.8); opacity: 0.5; }
          40% { transform: scale(1); opacity: 1; }
        }
        .error-banner {
          background: #fef2f2;
          color: #dc2626;
          padding: 0.75rem 1rem;
          border-radius: 8px;
          display: flex;
          justify-content: space-between;
          align-items: center;
        }
        .error-banner button {
          padding: 0.5rem 1rem;
          background: #dc2626;
          color: white;
          border: none;
          border-radius: 6px;
          cursor: pointer;
        }
      `}</style>
    </div>
  );
}
