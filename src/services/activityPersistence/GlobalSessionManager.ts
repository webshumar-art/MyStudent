import type { PersistentActivityItem } from './ActivityRegistry.ts';

const TAB_ID_SESSION_KEY = 'mystudent:activity-tab-id';
const SESSION_ID_LOCAL_KEY = 'mystudent:activity-session-id';
const TAB_LEASE_PREFIX = 'mystudent:activity-lease:v1:';
const CHANNEL_NAME = 'mystudent:activity-session';
const LEASE_TTL_MS = 18_000;

export type CrossTabMessage =
  | { type: 'ACTIVITY_UPSERT'; senderTabId: string; userId: string; item: PersistentActivityItem }
  | { type: 'ACTIVITY_DELETE'; senderTabId: string; userId: string; activityKey: string }
  | { type: 'TIMER_SYNC'; senderTabId: string; userId: string; item: PersistentActivityItem }
  | { type: 'CLAIM_EXCLUSIVE_SOCKET'; senderTabId: string; userId: string; domain: 'hide-seek' | 'party' }
  | { type: 'LOGOUT'; senderTabId: string; userId: string }
  | { type: 'LEADER_HEARTBEAT'; senderTabId: string; userId: string; ts: number };

interface TabLeasePayload {
  tabId: string;
  sessionId: string;
  updatedAt: number;
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export class GlobalSessionManager {
  readonly tabId: string;
  readonly sessionId: string;

  private userId: string | null = null;
  private channel: BroadcastChannel | null = null;
  private leaseTimer: ReturnType<typeof setInterval> | null = null;
  private messageListeners = new Set<(msg: CrossTabMessage) => void>();
  private networkListeners = new Set<(online: boolean) => void>();
  private isLeaderTab = true;
  private exclusiveOwnerByDomain = new Map<string, string>();
  private initialized = false;

  constructor() {
    this.tabId = this.resolveOrCreateTabId();
    this.sessionId = this.resolveOrCreateSessionId();
  }

  private resolveOrCreateTabId(): string {
    if (typeof window === 'undefined') return generateId('tab');
    try {
      const existing = window.sessionStorage.getItem(TAB_ID_SESSION_KEY);
      if (existing) return existing;
      const created = generateId('tab');
      window.sessionStorage.setItem(TAB_ID_SESSION_KEY, created);
      return created;
    } catch {
      return generateId('tab');
    }
  }

  private resolveOrCreateSessionId(): string {
    if (typeof window === 'undefined') return generateId('sess');
    try {
      const existing = window.localStorage.getItem(SESSION_ID_LOCAL_KEY);
      if (existing) return existing;
      const created = generateId('sess');
      window.localStorage.setItem(SESSION_ID_LOCAL_KEY, created);
      return created;
    } catch {
      return generateId('sess');
    }
  }

  private handleOnline = () => {
    this.networkListeners.forEach((fn) => fn(true));
  };

  private handleOffline = () => {
    this.networkListeners.forEach((fn) => fn(false));
  };

  private handleVisibility = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      this.refreshLease();
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        this.networkListeners.forEach((fn) => fn(true));
      }
    }
  };

  private handleStorage = (evt: StorageEvent) => {
    if (!this.userId) return;
    if (evt.key === `${TAB_LEASE_PREFIX}${this.userId}` && evt.newValue) {
      try {
        const parsed = JSON.parse(evt.newValue) as TabLeasePayload;
        this.isLeaderTab = parsed.tabId === this.tabId;
      } catch {
        // ignore
      }
    }
  };

  start(userId: string): void {
    this.userId = userId;
    if (typeof window === 'undefined') return;

    if (!this.initialized) {
      this.initialized = true;
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          this.channel = new BroadcastChannel(CHANNEL_NAME);
          this.channel.onmessage = (evt: MessageEvent<CrossTabMessage>) => {
            const msg = evt.data;
            if (!msg || msg.senderTabId === this.tabId) return;
            if (this.userId && msg.userId !== this.userId) return;
            if (msg.type === 'CLAIM_EXCLUSIVE_SOCKET') {
              this.exclusiveOwnerByDomain.set(msg.domain, msg.senderTabId);
            } else if (msg.type === 'LEADER_HEARTBEAT') {
              if (msg.senderTabId !== this.tabId) {
                this.evaluateLeaderFromLease();
              }
            }
            this.messageListeners.forEach((fn) => fn(msg));
          };
        } catch {
          this.channel = null;
        }
      }
      window.addEventListener('online', this.handleOnline);
      window.addEventListener('offline', this.handleOffline);
      window.addEventListener('storage', this.handleStorage);
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', this.handleVisibility);
      }
    }

    this.refreshLease();
    if (this.leaseTimer) clearInterval(this.leaseTimer);
    this.leaseTimer = setInterval(() => this.refreshLease(), 6000);
  }

  stop(): void {
    if (this.leaseTimer) {
      clearInterval(this.leaseTimer);
      this.leaseTimer = null;
    }
    this.releaseLeaseIfOwned();
    this.userId = null;
  }

  destroy(): void {
    this.stop();
    if (typeof window !== 'undefined' && this.initialized) {
      window.removeEventListener('online', this.handleOnline);
      window.removeEventListener('offline', this.handleOffline);
      window.removeEventListener('storage', this.handleStorage);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', this.handleVisibility);
      }
    }
    if (this.channel) {
      try {
        this.channel.close();
      } catch {
        // ignore
      }
      this.channel = null;
    }
    this.initialized = false;
  }

  private evaluateLeaderFromLease(): void {
    if (typeof window === 'undefined' || !this.userId) {
      this.isLeaderTab = true;
      return;
    }
    try {
      const key = `${TAB_LEASE_PREFIX}${this.userId}`;
      const raw = window.localStorage.getItem(key);
      if (!raw) {
        this.isLeaderTab = true;
        return;
      }
      const parsed = JSON.parse(raw) as TabLeasePayload;
      const expired = Date.now() - parsed.updatedAt > LEASE_TTL_MS;
      this.isLeaderTab = expired || parsed.tabId === this.tabId;
    } catch {
      this.isLeaderTab = true;
    }
  }

  refreshLease(): boolean {
    if (typeof window === 'undefined' || !this.userId) {
      this.isLeaderTab = true;
      return true;
    }
    try {
      const key = `${TAB_LEASE_PREFIX}${this.userId}`;
      const raw = window.localStorage.getItem(key);
      const now = Date.now();
      let current: TabLeasePayload | null = raw ? (JSON.parse(raw) as TabLeasePayload) : null;
      const expired = !current || now - current.updatedAt > LEASE_TTL_MS;
      if (expired || current?.tabId === this.tabId || (typeof document !== 'undefined' && document.visibilityState === 'visible' && !current)) {
        const next: TabLeasePayload = {
          tabId: this.tabId,
          sessionId: this.sessionId,
          updatedAt: now,
        };
        window.localStorage.setItem(key, JSON.stringify(next));
        this.isLeaderTab = true;
        this.broadcast({
          type: 'LEADER_HEARTBEAT',
          senderTabId: this.tabId,
          userId: this.userId,
          ts: now,
        });
      } else {
        this.isLeaderTab = current?.tabId === this.tabId;
      }
    } catch {
      this.isLeaderTab = true;
    }
    return this.isLeaderTab;
  }

  private releaseLeaseIfOwned(): void {
    if (typeof window === 'undefined' || !this.userId) return;
    try {
      const key = `${TAB_LEASE_PREFIX}${this.userId}`;
      const raw = window.localStorage.getItem(key);
      if (!raw) return;
      const parsed = JSON.parse(raw) as TabLeasePayload;
      if (parsed.tabId === this.tabId) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // ignore
    }
  }

  getIsLeaderTab(): boolean {
    return this.isLeaderTab;
  }

  claimExclusiveSocket(domain: 'hide-seek' | 'party'): void {
    this.exclusiveOwnerByDomain.set(domain, this.tabId);
    if (!this.userId) return;
    this.broadcast({
      type: 'CLAIM_EXCLUSIVE_SOCKET',
      senderTabId: this.tabId,
      userId: this.userId,
      domain,
    });
  }

  ownsExclusiveSocket(domain: 'hide-seek' | 'party'): boolean {
    const owner = this.exclusiveOwnerByDomain.get(domain);
    return !owner || owner === this.tabId;
  }

  broadcast(msg: CrossTabMessage): void {
    if (!this.channel) return;
    try {
      this.channel.postMessage(msg);
    } catch {
      // ignore
    }
  }

  subscribeMessages(fn: (msg: CrossTabMessage) => void): () => void {
    this.messageListeners.add(fn);
    return () => {
      this.messageListeners.delete(fn);
    };
  }

  subscribeNetwork(fn: (online: boolean) => void): () => void {
    this.networkListeners.add(fn);
    return () => {
      this.networkListeners.delete(fn);
    };
  }
}

export const globalSessionManager = new GlobalSessionManager();
