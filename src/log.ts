const METHODS = { INFO: 'log', WARNING: 'warn', ERROR: 'error' } as const;

/** Writes to the console, which `adb logcat` shows. It keeps nothing. */
export function addLog(
  text: string,
  status: 'INFO' | 'WARNING' | 'ERROR'
): void {
  console[METHODS[status]](text);
}
