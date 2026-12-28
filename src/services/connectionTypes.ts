export type ConnectResult =
  | { ok: true; version: string }
  | { ok: false; reason: "address" | "key" | "offline" | "readOnly" | "version" };

export interface ConnectionServices {
  /** Saves the server only with `ok: true`. A connect or disconnect that was called later wins. */
  connect(address: string, apiKey: string): Promise<ConnectResult>;
  /** Removes the address and the key, and nothing else. */
  disconnect(): Promise<void>;
  /** The user's id on the server, null when not connected. */
  account(): Promise<string | null>;
  /** Sends the time zone when connected, and otherwise does nothing. Never fails. */
  onStart(): Promise<void>;
}
