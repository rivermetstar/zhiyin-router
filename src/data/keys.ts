const enc = new TextEncoder()

export async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  const raw = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
    raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  return { key, salt }
}
