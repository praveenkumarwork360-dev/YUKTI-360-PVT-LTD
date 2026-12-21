/**
 * Portal session manager — tracks active Playwright browser sessions,
 * cookies, and expiry per portal.
 */

export interface PortalSession {
  portal: string;
  active: boolean;
  startedAt: number;
  expiresAt: number;
  cookies?: Record<string, string>;
}

const sessions = new Map<string, PortalSession>();
const DEFAULT_TTL = 20 * 60 * 1000; // 20 minutes

export function createSession(portal: string, ttl = DEFAULT_TTL): PortalSession {
  const now = Date.now();
  const session: PortalSession = {
    portal,
    active: true,
    startedAt: now,
    expiresAt: now + ttl,
  };
  sessions.set(portal, session);
  return session;
}

export function getSession(portal: string): PortalSession | null {
  const s = sessions.get(portal);
  if (!s) return null;
  if (Date.now() > s.expiresAt) {
    s.active = false;
    return s;
  }
  return s;
}

export function endSession(portal: string): void {
  sessions.delete(portal);
}

export function allSessions(): Record<string, { active: boolean; expiry?: string }> {
  const result: Record<string, { active: boolean; expiry?: string }> = {};
  for (const [portal, s] of sessions) {
    result[portal] = {
      active: s.active && Date.now() < s.expiresAt,
      expiry: new Date(s.expiresAt).toISOString(),
    };
  }
  return result;
}

export function extendSession(portal: string, ttl = DEFAULT_TTL): void {
  const s = sessions.get(portal);
  if (s) s.expiresAt = Date.now() + ttl;
}
