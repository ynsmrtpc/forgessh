export interface HostKeyChange {
  expected: string;
  observed: string;
}

/** Arka uçtaki parmak izi uyuşmazlığı iletisi (ssh/russh_client.rs, vault/store.rs). */
const HOST_KEY_CHANGE_RE =
  /Beklenen: (SHA256:[A-Za-z0-9+/=]+), Gözlenen: (SHA256:[A-Za-z0-9+/=]+)/;

export function parseHostKeyChange(message: string): HostKeyChange | null {
  const match = HOST_KEY_CHANGE_RE.exec(message);
  return match ? { expected: match[1], observed: match[2] } : null;
}
