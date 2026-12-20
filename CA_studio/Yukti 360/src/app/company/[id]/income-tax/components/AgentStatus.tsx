import { useAgent } from '@/lib/agent/useAgent';

export function AgentStatus() {
  const { state, info, reconnect } = useAgent();

  if (state === 'checking') {
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="h-2 w-2 rounded-full bg-yellow-400 animate-pulse" />
        Checking Agent…
      </div>
    );
  }

  if (state === 'disconnected') {
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="h-2 w-2 rounded-full bg-red-500" />
        <span>Agent offline</span>
        <button onClick={reconnect} className="underline hover:text-foreground">Retry</button>
      </div>
    );
  }

  const portals = info?.portals ?? {};
  const activeCount = Object.values(portals).filter(p => p?.active).length;

  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <span className="h-2 w-2 rounded-full bg-green-500" />
      <span>Agent connected</span>
      {activeCount > 0 && (
        <span className="text-green-600">({activeCount} portal{activeCount > 1 ? 's' : ''} active)</span>
      )}
    </div>
  );
}
