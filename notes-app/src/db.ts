import Dexie, { type EntityTable } from 'dexie'

/**
 * Dexie giờ chỉ là CACHE, không còn là nguồn sự thật — Google Drive mới là.
 *
 * - File thường  → cache plaintext, đọc offline được.
 * - File mã hoá  → cache CHỈ ciphertext. Bản giải mã sống trong RAM và biến mất
 *   khi khoá phiên. Mức an toàn của cache do đó bằng đúng mức an toàn của bản trên Drive.
 */

/** Bảng cũ (v1) — giữ nguyên để migrate note local lên Drive lần đầu kết nối */
export interface LegacyNote {
  id: string
  type: string
  title: string
  content: string
  createdAt: number
  updatedAt: number
}

/** Bản sao cây thư mục để mở app tức thì khi chưa kịp tải manifest */
export interface CachedNode {
  id: string
  parentId: string | null
  type: 'folder' | 'file'
  name: string
  noteType?: string
  encrypted: boolean
  driveFileId?: string | null
  createdAt: number
  updatedAt: number
  metaIv?: string
  metaCt?: string
}

export interface CachedBlob {
  id: string
  encrypted: boolean
  /** nội dung rõ — CHỈ với node không mã hoá */
  content?: string
  /** ciphertext nguyên khối — với node đã mã hoá */
  cipher?: ArrayBuffer
  updatedAt: number
}

/** Thao tác chưa đẩy được lên Drive (mất mạng) */
export interface PendingOp {
  seq?: number
  kind: 'manifest' | 'content' | 'delete'
  nodeId?: string
  driveFileId?: string
  at: number
}

export const db = new Dexie('polynote') as Dexie & {
  notes: EntityTable<LegacyNote, 'id'>
  nodes: EntityTable<CachedNode, 'id'>
  blobs: EntityTable<CachedBlob, 'id'>
  pending: EntityTable<PendingOp, 'seq'>
}

db.version(1).stores({
  notes: 'id, type, updatedAt',
})

db.version(2).stores({
  notes: 'id, type, updatedAt',
  nodes: 'id, parentId, updatedAt',
  blobs: 'id',
  pending: '++seq, kind, at',
})

/** Note còn sót lại từ bản chỉ-lưu-local, để hỏi người dùng có muốn import không */
export async function legacyNotes(): Promise<LegacyNote[]> {
  try {
    return await db.notes.toArray()
  } catch {
    return []
  }
}

/**
 * Còn note cũ chưa hỏi import không.
 *
 * Đặt ở đây chứ không cạnh MigrateScreen: file chứa component React chỉ nên export
 * component, nếu không Fast Refresh phải reload cả trang mỗi lần sửa.
 */
export async function needsMigration(): Promise<boolean> {
  if (localStorage.getItem('polynote:migrated')) return false
  return (await legacyNotes()).length > 0
}

export async function clearCache() {
  await Promise.all([db.nodes.clear(), db.blobs.clear()])
}
