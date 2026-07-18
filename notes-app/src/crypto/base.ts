/**
 * Nguyên liệu mật mã dùng chung. Port từ index.html (§3 MẬT MÃ):
 * PBKDF2-SHA256 310 000 vòng, AES-GCM 256.
 */

export const PBKDF2_ITERATIONS = 310_000

export const b64 = (buf: ArrayBuffer | Uint8Array): string =>
  btoa(String.fromCharCode(...new Uint8Array(buf as ArrayBuffer)))

export const unb64 = (str: string): Uint8Array =>
  Uint8Array.from(atob(str), (c) => c.charCodeAt(0))

export const randomBytes = (n: number): Uint8Array => crypto.getRandomValues(new Uint8Array(n))

export const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s)
export const fromUtf8 = (b: ArrayBuffer): string => new TextDecoder().decode(b)

/** Gói AES-GCM: iv ngẫu nhiên đi kèm ciphertext */
export interface Box {
  iv: string
  ct: string
}

async function importPbkdf2(material: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', material as BufferSource, 'PBKDF2', false, ['deriveKey', 'deriveBits'])
}

/** Dẫn xuất khoá AES-GCM. extractable = false: khoá không bao giờ rời khỏi WebCrypto */
export async function deriveAesKey(
  material: Uint8Array,
  salt: Uint8Array,
  iterations = PBKDF2_ITERATIONS,
): Promise<CryptoKey> {
  const km = await importPbkdf2(material)
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    km,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

/** Dẫn xuất bit thô — dùng để hash PIN đem so khớp */
export async function deriveBits(
  material: Uint8Array,
  salt: Uint8Array,
  iterations = PBKDF2_ITERATIONS,
): Promise<string> {
  const km = await importPbkdf2(material)
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    km,
    256,
  )
  return b64(bits)
}

export async function sealBytes(data: BufferSource, key: CryptoKey): Promise<Box> {
  const iv = randomBytes(12)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, data)
  return { iv: b64(iv), ct: b64(ct) }
}

/** Sai khoá thì AES-GCM ném lỗi ngay tại đây — không cần blob kiểm tra riêng */
export async function openBytes(box: Box, key: CryptoKey): Promise<ArrayBuffer> {
  return crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: unb64(box.iv) as BufferSource },
    key,
    unb64(box.ct) as BufferSource,
  )
}

export const sealText = (text: string, key: CryptoKey) => sealBytes(utf8(text) as BufferSource, key)

export async function openText(box: Box, key: CryptoKey): Promise<string> {
  return fromUtf8(await openBytes(box, key))
}

/** So sánh chuỗi theo thời gian hằng định — tránh rò rỉ qua thời gian phản hồi */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}
