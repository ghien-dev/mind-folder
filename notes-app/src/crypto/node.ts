/**
 * Mã hoá nội dung và metadata của một node bằng MasterKey.
 *
 * Node đã mã hoá giấu cả `name` và `noteType` trong trường `meta`; cây chỉ lộ ra
 * là có một node, nó nằm ở đâu, và thời điểm sửa.
 */
import { sealBytes, sealText, openText, utf8, unb64, b64, type Box } from './base'
import type { AnyNode, EncryptedMeta } from '../drive/manifest'

export interface NodeMeta {
  name: string
  noteType?: string
}

export async function sealMeta(meta: NodeMeta, masterKey: CryptoKey): Promise<EncryptedMeta> {
  return sealText(JSON.stringify(meta), masterKey)
}

export async function openMeta(meta: EncryptedMeta, masterKey: CryptoKey): Promise<NodeMeta | null> {
  try {
    return JSON.parse(await openText(meta, masterKey)) as NodeMeta
  } catch {
    return null
  }
}

/** Nội dung file mã hoá lưu thành một blob nhị phân: iv (12 byte) ‖ ciphertext */
export async function sealContent(content: string, masterKey: CryptoKey): Promise<Uint8Array> {
  const box = await sealBytes(utf8(content) as BufferSource, masterKey)
  const iv = unb64(box.iv)
  const ct = unb64(box.ct)
  const out = new Uint8Array(iv.length + ct.length)
  out.set(iv, 0)
  out.set(ct, iv.length)
  return out
}

export async function openContent(blob: ArrayBuffer, masterKey: CryptoKey): Promise<string | null> {
  try {
    const bytes = new Uint8Array(blob)
    const box: Box = { iv: b64(bytes.slice(0, 12)), ct: b64(bytes.slice(12)) }
    return await openText(box, masterKey)
  } catch {
    return null
  }
}

/**
 * Tên hiển thị của node.
 *
 * Chỉ hiện `••••` khi TÊN thực sự bị mã hoá — tức là node nằm trong một két chưa
 * mở. Node tự nó là két (file mã hoá lẻ, hoặc két con trong két cha đã mở) vẫn
 * hiện tên đầy đủ: nội dung mới là thứ cần passphrase, không phải cái tên.
 */
export const LOCKED_LABEL = '••••••••'

export function displayName(node: AnyNode, decrypted?: NodeMeta | null): string {
  if (node.name) return node.name
  return decrypted?.name || LOCKED_LABEL
}

export function displayNoteType(node: AnyNode, decrypted?: NodeMeta | null): string {
  if (node.type !== 'file') return ''
  return node.noteType || (decrypted?.noteType ?? '')
}
