/**
 * Khoá của từng Két sắt.
 *
 * MỖI Két sắt có passphrase RIÊNG. Không có "MasterKey toàn cục": mở được két này
 * không đọc được két kia. Bí mật của két nằm ngay trên node thư mục gốc của nó
 * trong manifest (`FolderNode.vault`), không phải trong một file keyring chung.
 *
 * KHÁC index.html một cách CÓ CHỦ ĐÍCH: khoá két chỉ được bọc MỘT LẦN, bằng
 * passphrase của chính két đó. Không có mã khôi phục, không có wrap thứ hai.
 *
 * Lý do (quyết định của chủ sở hữu app, xem PLAN §3): mã khôi phục là một wrap thứ
 * hai của cùng khoá — nó mở được két mà không cần passphrase, tức là một cửa sau.
 * Với nội dung là mật khẩu database và token API, cất mảnh giấy đó ở đâu cũng là
 * mở rộng bề mặt tấn công ra ngoài tầm kiểm soát; nó còn làm giảm áp lực phải nhớ
 * passphrase, khiến nguy cơ quên thực tế CAO HƠN.
 *
 * Hệ quả: quên passphrase của một két = mất vĩnh viễn nội dung két đó. Hint là thứ
 * duy nhất đứng giữa người dùng và mất dữ liệu — nên hint là bắt buộc khi tạo két.
 *
 * ĐỪNG thêm lại nhánh recovery nếu không có yêu cầu rõ ràng từ chủ sở hữu.
 */
import type { VaultSecret } from '../drive/manifest'
import {
  PBKDF2_ITERATIONS,
  b64,
  unb64,
  randomBytes,
  utf8,
  deriveAesKey,
  sealBytes,
  sealText,
  openBytes,
  openText,
} from './base'

export const MIN_PASSPHRASE_LEN = 8

const deriveFromPassphrase = (passphrase: string, salt: Uint8Array, iterations: number) =>
  deriveAesKey(utf8(passphrase.normalize('NFKC')), salt, iterations)

/** Khoá bọc hint dẫn xuất từ PIN — nên xem hint bắt buộc phải nhập đúng PIN */
const deriveFromPin = (pin: string, salt: Uint8Array, iterations: number) =>
  deriveAesKey(utf8(pin.trim()), salt, iterations)

const importVaultKey = (raw: ArrayBuffer): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])

/**
 * Tạo Két sắt mới: sinh khoá ngẫu nhiên, bọc bằng passphrase, bọc hint bằng PIN.
 * Trả về cả khoá đã import để dùng ngay trong phiên, khỏi bắt gõ lại passphrase.
 */
export async function createVaultSecret(
  passphrase: string,
  hint: string,
  pin: string,
): Promise<{ secret: VaultSecret; key: CryptoKey }> {
  const raw = randomBytes(32)
  const keySalt = randomBytes(16)
  const hintSalt = randomBytes(16)

  const wrapKey = await deriveFromPassphrase(passphrase, keySalt, PBKDF2_ITERATIONS)
  const keyBox = await sealBytes(raw as BufferSource, wrapKey)

  const hintKey = await deriveFromPin(pin, hintSalt, PBKDF2_ITERATIONS)
  const hintBox = await sealText(hint, hintKey)

  const secret: VaultSecret = {
    key: { salt: b64(keySalt), iterations: PBKDF2_ITERATIONS, ...keyBox },
    hint: { salt: b64(hintSalt), iterations: PBKDF2_ITERATIONS, ...hintBox },
  }
  const key = await importVaultKey(raw.buffer as ArrayBuffer)
  raw.fill(0) // bản thô không cần nữa
  return { secret, key }
}

/** Sai passphrase → AES-GCM ném lỗi khi mở gói. Trả về null thay vì ném ra ngoài. */
export async function unlockVaultSecret(
  secret: VaultSecret,
  passphrase: string,
): Promise<CryptoKey | null> {
  try {
    const wrapKey = await deriveFromPassphrase(
      passphrase,
      unb64(secret.key.salt),
      secret.key.iterations,
    )
    return await importVaultKey(await openBytes(secret.key, wrapKey))
  } catch {
    return null
  }
}

/** Chỉ gọi sau khi PIN đã được xác thực */
export async function revealVaultHint(secret: VaultSecret, pin: string): Promise<string | null> {
  try {
    const hintKey = await deriveFromPin(pin, unb64(secret.hint.salt), secret.hint.iterations)
    return await openText(secret.hint, hintKey)
  } catch {
    return null
  }
}

/** Đổi passphrase của một két: bắt buộc biết passphrase cũ — không có đường vòng */
export async function rewrapVaultSecret(
  secret: VaultSecret,
  oldPassphrase: string,
  newPassphrase: string,
): Promise<VaultSecret | null> {
  let raw: ArrayBuffer
  try {
    const oldKey = await deriveFromPassphrase(
      oldPassphrase,
      unb64(secret.key.salt),
      secret.key.iterations,
    )
    raw = await openBytes(secret.key, oldKey)
  } catch {
    return null
  }
  const salt = randomBytes(16)
  const newKey = await deriveFromPassphrase(newPassphrase, salt, PBKDF2_ITERATIONS)
  const box = await sealBytes(raw, newKey)
  return { key: { salt: b64(salt), iterations: PBKDF2_ITERATIONS, ...box }, hint: secret.hint }
}

/**
 * Ghi hint MỚI cho một két, bọc bằng PIN hiện tại.
 *
 * Đi kèm với đổi passphrase: hint cũ mô tả passphrase cũ, để nguyên nó là để lại
 * một chỉ dẫn sai — thứ còn tệ hơn không có chỉ dẫn nào.
 */
export async function setVaultHint(
  secret: VaultSecret,
  hint: string,
  pin: string,
): Promise<VaultSecret> {
  const salt = randomBytes(16)
  const hintKey = await deriveFromPin(pin, salt, PBKDF2_ITERATIONS)
  const box = await sealText(hint, hintKey)
  return { key: secret.key, hint: { salt: b64(salt), iterations: PBKDF2_ITERATIONS, ...box } }
}

/**
 * Đổi PIN thì mọi hint phải được bọc lại bằng PIN mới, nếu không chúng thành rác
 * không bao giờ đọc được nữa.
 */
export async function rewrapHint(
  secret: VaultSecret,
  oldPin: string,
  newPin: string,
): Promise<VaultSecret | null> {
  const hint = await revealVaultHint(secret, oldPin)
  if (hint === null) return null
  const salt = randomBytes(16)
  const hintKey = await deriveFromPin(newPin, salt, PBKDF2_ITERATIONS)
  const box = await sealText(hint, hintKey)
  return { key: secret.key, hint: { salt: b64(salt), iterations: PBKDF2_ITERATIONS, ...box } }
}

// ====== Kiểm tra đầu vào ======

export function validatePassphrase(pass: string): string | null {
  if (pass.length < MIN_PASSPHRASE_LEN) {
    return `Passphrase phải có ít nhất ${MIN_PASSPHRASE_LEN} ký tự`
  }
  return null
}

const MIN_HINT_LEN = 10

/**
 * Hint là BẮT BUỘC — nó là lưới an toàn duy nhất khi không có mã khôi phục.
 * Cũng từ chối hint trùng hoặc chứa passphrase: như vậy là chép thẳng mật khẩu ra
 * chỗ dễ đọc hơn.
 */
export function validateHint(hint: string, passphrase: string): string | null {
  const h = hint.trim()
  if (!h) return 'Hint là bắt buộc — đây là thứ duy nhất giúp bạn nhớ lại passphrase'
  if (h.length < MIN_HINT_LEN) return `Hint quá ngắn, cần ít nhất ${MIN_HINT_LEN} ký tự`
  const squash = (s: string) => s.toLowerCase().replace(/\s+/g, '')
  if (passphrase && squash(h) === squash(passphrase)) {
    return 'Hint không được trùng passphrase — như vậy là ghi thẳng mật khẩu ra chỗ dễ đọc hơn'
  }
  if (passphrase && squash(h).includes(squash(passphrase))) {
    return 'Hint không được chứa nguyên passphrase bên trong'
  }
  return null
}
