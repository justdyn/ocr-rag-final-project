import assert from 'node:assert/strict'
import { test } from 'node:test'

import { encryptLlmKey } from './settings-llm-crypto.ts'

function decode(value: string) {
  return Uint8Array.from(atob(value), char => char.charCodeAt(0))
}

test('encrypts key with fresh AES-GCM IV and nonce, bound to admin and provider', async () => {
  let rsa = await crypto.subtle.generateKey(
    { name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['encrypt', 'decrypt'],
  )
  let spki = await crypto.subtle.exportKey('spki', rsa.publicKey)
  let keyInfo = {
    kid: 'rsa-test-v1',
    userId: 'admin-1',
    publicKey: btoa(String.fromCharCode(...new Uint8Array(spki))),
  }
  let plaintext = 'sk-test-only-secret-4321'
  let first = await encryptLlmKey(plaintext, keyInfo.userId, keyInfo)
  let second = await encryptLlmKey(plaintext, keyInfo.userId, keyInfo)

  assert.equal(first.provider, 'openai-compatible')
  assert.notEqual(first.iv, second.iv)
  assert.notEqual(first.nonce, second.nonce)
  assert.equal(decode(first.iv).length, 12)
  assert.equal(first.nonce.length, 32)
  assert.equal(first.ciphertext.includes(plaintext), false)

  let aesKey = await crypto.subtle.decrypt(
    { name: 'RSA-OAEP' }, rsa.privateKey, decode(first.wrappedKey),
  )
  let aes = await crypto.subtle.importKey('raw', aesKey, 'AES-GCM', false, ['decrypt'])
  let decrypted = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: decode(first.iv),
      additionalData: new TextEncoder().encode('llm_config|openai-compatible|admin-1'),
      tagLength: 128,
    },
    aes,
    decode(first.ciphertext),
  )
  assert.equal(new TextDecoder().decode(decrypted), plaintext)
})
