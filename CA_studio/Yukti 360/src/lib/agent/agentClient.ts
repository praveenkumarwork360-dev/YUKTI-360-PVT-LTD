const BASE = 'http://localhost:7360/api';

export type Portal = 'it' | 'gst' | 'traces' | 'mca';

export interface AgentHealth {
  ok: boolean;
  version: string;
  portals: Partial<Record<Portal, { active: boolean; expiry?: string }>>;
}

export interface DownloadResult {
  success: boolean;
  data?: unknown;
  filePath?: string;
  error?: string;
}

export interface FileResult {
  success: boolean;
  ack?: string;
  arn?: string;
  error?: string;
}

async function agentFetch<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`Agent ${res.status}: ${text}`);
  }
  return res.json();
}

export async function health(): Promise<AgentHealth> {
  return agentFetch<AgentHealth>('/health');
}

export async function portalLogin(portal: Portal, credentials: { username: string; password: string }): Promise<{ success: boolean; error?: string }> {
  return agentFetch('/portal/login', { portal, credentials });
}

export async function portalDownload(portal: Portal, action: string): Promise<DownloadResult> {
  return agentFetch('/portal/download', { portal, action });
}

export async function portalFile(portal: Portal, action: string, data: unknown): Promise<FileResult> {
  return agentFetch('/portal/file', { portal, action, data });
}

export async function portalStatus(): Promise<AgentHealth['portals']> {
  const h = await health();
  return h.portals;
}

export function progressSocket(): WebSocket {
  return new WebSocket('ws://localhost:7360/ws/portal/progress');
}
