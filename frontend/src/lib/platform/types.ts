export type AuthBroadcastMessage =
  | { type: "REFRESH_SUCCESS"; accessToken: string }
  | { type: "REFRESH_START" }
  | { type: "AUTH_LOGOUT" };

export interface Platform {
  readCookie(name: string): string | null;
  emitLogout(): void;
  getEpoch(): number;
  setEpoch(n: number): void;
  broadcast(msg: AuthBroadcastMessage): void;
  onBroadcast(handler: (msg: AuthBroadcastMessage) => void): () => void;
  withRefreshLock<T>(lockName: string, fn: () => Promise<T>): Promise<T>;
}
