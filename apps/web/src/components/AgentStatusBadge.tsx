import { createSignal, onCleanup } from 'solid-js';

export type AgentStatus = 'running' | 'starting' | 'error' | 'stopped' | 'not_provisioned';

const STATUS_CONFIG: Record<AgentStatus, { emoji: string; label: string; color: string }> = {
  running: { emoji: '🟢', label: 'Running', color: '#22c55e' },
  starting: { emoji: '🟡', label: 'Starting', color: '#eab308' },
  error: { emoji: '🔴', label: 'Error', color: '#ef4444' },
  stopped: { emoji: '⚪', label: 'Stopped', color: '#9ca3af' },
  not_provisioned: { emoji: '⚪', label: 'Not Provisioned', color: '#9ca3af' },
};

export default function AgentStatusBadge(props: { status: AgentStatus; onRetry?: () => void }) {
  const config = () => STATUS_CONFIG[props.status] || STATUS_CONFIG.stopped;

  return (
    <div style={{ display: 'flex', 'align-items': 'center', gap: '0.5rem' }}>
      <span style={{ 'font-size': '1.25rem' }}>{config().emoji}</span>
      <span style={{ color: config().color, 'font-weight': '500' }}>{config().label}</span>
      {props.status === 'error' && props.onRetry && (
        <button
          onClick={props.onRetry}
          style={{
            'margin-left': '0.5rem',
            padding: '0.25rem 0.75rem',
            background: '#1B4332',
            color: 'white',
            border: 'none',
            'border-radius': '6px',
            cursor: 'pointer',
            'font-size': '0.875rem',
          }}
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function useAgentStatus(pollInterval = 30000) {
  const [status, setStatus] = createSignal<AgentStatus>('stopped');

  const fetchStatus = async () => {
    try {
      const res = await fetch('/api/agent/status', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        setStatus(data.status);
      } else if (res.status === 404) {
        setStatus('not_provisioned');
      } else {
        setStatus('error');
      }
    } catch {
      setStatus('error');
    }
  };

  fetchStatus();
  const interval = setInterval(fetchStatus, pollInterval);
  onCleanup(() => clearInterval(interval));

  return { status, refetch: fetchStatus };
}
