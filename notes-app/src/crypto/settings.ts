/**
 * settings.json — PIN toàn cục và cờ con mắt.
 *
 * PIN KHÔNG bảo vệ dữ liệu: ai lấy được token Drive vẫn đọc được mọi file không
 * mã hoá, bất kể PIN. PIN là khoá cửa phòng, không phải két sắt.
 *
 * Hint KHÔNG nằm ở đây — mỗi Két sắt có passphrase và hint riêng, lưu ngay trên
 * node thư mục gốc của két đó (xem crypto/keyring.ts). PIN chỉ tham gia ở chỗ nó
 * là khoá bọc các hint ấy.
 */
import { SETTINGS_FILE, readJsonFile, writeJsonFile } from '../drive/api'
import { PBKDF2_ITERATIONS, b64, unb64, randomBytes, utf8, deriveBits, timingSafeEqual } from './base'

export const MIN_PIN_LEN = 4
export const MAX_PIN_ATTEMPTS = 5
export const PIN_COOLDOWN_MS = 30_000

export interface Settings {
  version: number
  pin: {
    salt: string
    iterations: number
    hash: string
  }
  showEncrypted: boolean
  /** chỗ để dành cho các tuỳ chọn nâng cao sau này */
  advanced: Record<string, unknown>
}

const SETTINGS_VERSION = 2

let settingsFileId: string | null = null

const normalizePin = (pin: string) => utf8(pin.trim())

export async function createSettings(pin: string): Promise<Settings> {
  const salt = randomBytes(16)
  const hash = await deriveBits(normalizePin(pin), salt, PBKDF2_ITERATIONS)
  return {
    version: SETTINGS_VERSION,
    pin: { salt: b64(salt), iterations: PBKDF2_ITERATIONS, hash },
    showEncrypted: false,
    advanced: {},
  }
}

export async function verifyPin(settings: Settings, pin: string): Promise<boolean> {
  const hash = await deriveBits(normalizePin(pin), unb64(settings.pin.salt), settings.pin.iterations)
  return timingSafeEqual(hash, settings.pin.hash)
}

export function validatePin(pin: string): string | null {
  const p = pin.trim()
  if (p.length < MIN_PIN_LEN) return `PIN phải có ít nhất ${MIN_PIN_LEN} chữ số`
  if (!/^\d+$/.test(p)) return 'PIN chỉ gồm chữ số'
  return null
}

// ====== Đọc / ghi trên Drive ======

export async function loadSettings(): Promise<Settings | null> {
  const found = await readJsonFile<Settings>(SETTINGS_FILE)
  if (!found) return null
  settingsFileId = found.file.id
  return found.data
}

export async function saveSettings(settings: Settings): Promise<void> {
  const file = await writeJsonFile(SETTINGS_FILE, settings, settingsFileId)
  settingsFileId = file.id
}
