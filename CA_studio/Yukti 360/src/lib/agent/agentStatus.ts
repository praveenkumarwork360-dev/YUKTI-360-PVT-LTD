import { health, type AgentHealth } from './agentClient';

let cached: { health: AgentHealth; at: number } | null = null;
const TTL = 10_000;

export type AgentState = 'connected' | 'disconnected' | 'checking';

export async function checkAgent(): Promise<AgentHealth | null> {
  if (cached && Date.now() - cached.at < TTL) return cached.health;
  try {
    const h = await health();
    cached = { health: h, at: Date.now() };
    return h;
  } catch {
    cached = null;
    return null;
  }
}

export function invalidateAgentCache(): void {
  cached = null;
}
