/** The oldest SparkyFitness that we work with. */
export const OLDEST_VERSION = "1.14.1";

export type ConnectResult =
  | { ok: true; version: string }
  | {
      ok: false;
      /**
       * https: the address is an http:// one. busy: try again later. silent: no answer within the
       * time limit. phone: the phone couldn't save it. stopped: a later connect or disconnect took
       * its place.
       */
      reason:
        | "address"
        | "busy"
        | "https"
        | "key"
        | "offline"
        | "phone"
        | "readOnly"
        | "silent"
        | "stopped"
        | "version";
    };

export interface ConnectionServices {
  /** Saves the server only with `ok: true`. */
  connect(address: string, apiKey: string): Promise<ConnectResult>;
  /**
   * Removes the address and the key, and nothing else. Throws when the phone can't delete the key,
   * and the person is then still connected.
   */
  disconnect(): Promise<void>;
  /** The saved address and never the key. Null when none is saved. */
  address(): Promise<string | null>;
  /** The user's id on the server, null when not connected. */
  account(): Promise<string | null>;
  /** Sends the time zone when connected, and otherwise does nothing. Never fails. */
  onStart(): Promise<void>;
}
