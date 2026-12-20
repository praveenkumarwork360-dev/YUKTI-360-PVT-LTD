import { useState, useEffect, useCallback } from 'react';
import { checkAgent, invalidateAgentCache, type AgentState } from './agentStatus';
import type { AgentHealth } from './agentClient';

export function useAgent(pollMs = 15_000) {
  const [state, setState] = useState<AgentState>('checking');
  const [info, setInfo] = useState<AgentHealth | null>(null);

  const refresh = useCallback(async () => {
    setState('checking');
    const h = await checkAgent();
    setInfo(h);
    setState(h?.ok ? 'connected' : 'disconnected');
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, pollMs);
    return () => clearInterval(id);
  }, [refresh, pollMs]);

  const reconnect = useCallback(() => {
    invalidateAgentCache();
    refresh();
  }, [refresh]);

  return { state, info, reconnect };
}
