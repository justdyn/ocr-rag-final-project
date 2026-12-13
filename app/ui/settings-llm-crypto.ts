export type LlmKeyEnvelope = {
  kid: string
  provider: 'openai-compatible'
  wrappedKey: string
  iv: string
  ciphertext: string
  ts: number
  nonce: string
}

export type LlmPublicKey = { kid: string; publicKey: string; userId: string }

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary)
}

export async function encryptLlmKey(
  apiKey: string,
  userId: string,
  keyInfo: LlmPublicKey,
): Promise<LlmKeyEnvelope> {
  let keyBytes = new TextEncoder().encode(apiKey)
  try {
    let publicKey = await crypto.subtle.importKey(
      'spki',
      Uint8Array.from(atob(keyInfo.publicKey), char => char.charCodeAt(0)),
      { name: 'RSA-OAEP', hash: 'SHA-256' },
      false,
      ['encrypt', 'wrapKey'],
    )
    let aesKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt'])
    let iv = crypto.getRandomValues(new Uint8Array(12))
    let nonce = crypto.getRandomValues(new Uint8Array(16))
    let provider = 'openai-compatible' as const
    let additionalData = new TextEncoder().encode(`llm_config|${provider}|${userId}`)
    let [wrappedKey, ciphertext] = await Promise.all([
      crypto.subtle.wrapKey('raw', aesKey, publicKey, { name: 'RSA-OAEP' }),
      crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData, tagLength: 128 },
        aesKey,
        keyBytes,
      ),
    ])
    return {
      kid: keyInfo.kid,
      provider,
      wrappedKey: toBase64(new Uint8Array(wrappedKey)),
      iv: toBase64(iv),
      ciphertext: toBase64(new Uint8Array(ciphertext)),
      ts: Date.now(),
      nonce: [...nonce].map(byte => byte.toString(16).padStart(2, '0')).join(''),
    }
  } finally {
    keyBytes.fill(0)
  }
}
