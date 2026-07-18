/**
 * Cây thư mục logic.
 *
 * Toàn bộ cấu trúc nằm trong MỘT file manifest.json trên Drive, không phải thư mục
 * Drive lồng nhau: appDataFolder truy vấn chậm khi lồng sâu, còn manifest cho phép
 * render cây tức thì và đổi tên/di chuyển chỉ tốn một lần ghi.
 *
 * Quan hệ cha–con chỉ lưu bằng `parentId`; danh sách con được suy ra khi cần. Giữ
 * thêm mảng `children` song song sẽ tạo ra hai nguồn sự thật có thể lệch nhau.
 */
import { MANIFEST_FILE, readJsonFile, writeJsonFile, type DriveFile } from './api'

export const ROOT_ID = 'root'

export interface EncryptedMeta {
  iv: string
  ct: string
}

interface NodeBase {
  id: string
  parentId: string | null
  /**
   * Tên rõ. Chỉ rỗng khi CHA của node nằm trong một Két sắt — khi đó tên thật nằm
   * trong `meta`, mã hoá bằng khoá của két cha.
   */
  name: string
  createdAt: number
  updatedAt: number
  /** name + noteType đã mã hoá bằng khoá của két CHA (xem metaVaultOf) */
  meta?: EncryptedMeta
  /**
   * Có mặt = node này là gốc của một Két sắt độc lập, có passphrase riêng.
   * Đặt được trên cả thư mục lẫn file: một file lẻ cũng có thể tự là két.
   */
  vault?: VaultSecret
}

/**
 * Bí mật của một Két sắt. CHỈ có trên thư mục mà người dùng đánh dấu là Két sắt
 * (gốc két); thư mục con bên trong dùng chung khoá của gốc, không có trường này.
 *
 * `key` là khoá két (32 byte ngẫu nhiên) đã bọc bằng passphrase RIÊNG của két này.
 * `hint` được bọc bằng khoá dẫn xuất từ PIN toàn cục — nên xem hint phải nhập PIN.
 */
export interface VaultSecret {
  key: {
    salt: string
    iterations: number
    iv: string
    ct: string
  }
  hint: {
    salt: string
    iterations: number
    iv: string
    ct: string
  }
}

export interface FolderNode extends NodeBase {
  type: 'folder'
}

export interface FileNode extends NodeBase {
  type: 'file'
  /** plugin id: 'markdown' | 'kanban' | ... Rỗng khi tên bị mã hoá (nằm trong meta) */
  noteType: string
  /** id file nội dung trên Drive trong .polynote/nodes/ */
  driveFileId: string | null
}

export type AnyNode = FolderNode | FileNode

export interface Manifest {
  version: number
  updatedAt: number
  nodes: Record<string, AnyNode>
}

export const MANIFEST_VERSION = 1

export function emptyManifest(): Manifest {
  const now = Date.now()
  return {
    version: MANIFEST_VERSION,
    updatedAt: now,
    nodes: {
      [ROOT_ID]: {
        id: ROOT_ID,
        type: 'folder',
        name: '/',
        parentId: null,
        createdAt: now,
        updatedAt: now,
      },
    },
  }
}

// ====== Thao tác cây (thuần, không đụng mạng) ======

export function childrenOf(m: Manifest, parentId: string): AnyNode[] {
  return Object.values(m.nodes).filter((n) => n.parentId === parentId)
}

export function getNode(m: Manifest, id: string): AnyNode | undefined {
  return m.nodes[id]
}

/** Đường dẫn từ gốc tới node (gồm cả chính nó) — dùng cho breadcrumb */
export function pathOf(m: Manifest, id: string): AnyNode[] {
  const out: AnyNode[] = []
  let cur = m.nodes[id]
  const seen = new Set<string>()
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id)
    out.unshift(cur)
    cur = cur.parentId ? m.nodes[cur.parentId] : undefined!
  }
  return out
}

/** Mọi hậu duệ của node (không gồm chính nó) */
export function descendantsOf(m: Manifest, id: string): AnyNode[] {
  const out: AnyNode[] = []
  const stack = [id]
  while (stack.length) {
    for (const child of childrenOf(m, stack.pop()!)) {
      out.push(child)
      if (child.type === 'folder') stack.push(child.id)
    }
  }
  return out
}

/**
 * Hai khái niệm khoá KHÁC NHAU, và việc nhập nhằng chúng là nguồn của cả một lớp lỗi:
 *
 * - `contentVaultOf` — két bảo vệ NỘI DUNG của node (và mọi thứ bên trong nó).
 *   Tính từ chính node đi lên, dừng ở két gần nhất.
 * - `metaVaultOf`    — két bảo vệ TÊN của node. Tính từ CHA đi lên.
 *
 * Vì sao tên lại theo cha: tên của một mục là thông tin thuộc về thư mục chứa nó.
 * Mở được két cha nghĩa là thấy được danh sách bên trong, kể cả tên của một Két sắt
 * con — chỉ nội dung của két con mới cần passphrase riêng. Tương tự, một file lẻ
 * được mã hoá trong thư mục thường vẫn hiện tên đầy đủ; chỉ nội dung là khoá.
 */
export function contentVaultOf(m: Manifest, id: string | null): string | null {
  let cur = id ? m.nodes[id] : undefined
  const seen = new Set<string>()
  while (cur && !seen.has(cur.id)) {
    if (cur.vault) return cur.id
    seen.add(cur.id)
    cur = cur.parentId ? m.nodes[cur.parentId] : undefined
  }
  return null
}

export function metaVaultOf(m: Manifest, id: string | null): string | null {
  const node = id ? m.nodes[id] : undefined
  if (!node) return null
  return contentVaultOf(m, node.parentId)
}

/** Nội dung node này có bị mã hoá không */
export function isEncrypted(m: Manifest, id: string | null): boolean {
  return contentVaultOf(m, id) !== null
}

/** Tên node này có bị mã hoá không */
export function hasEncryptedMeta(m: Manifest, id: string | null): boolean {
  return metaVaultOf(m, id) !== null
}

/** Node này (hoặc tổ tiên) nằm trong Két sắt? — dùng để kế thừa khi tạo mục mới */
export function isInVault(m: Manifest, id: string | null): boolean {
  return contentVaultOf(m, id) !== null
}

/** Bí mật của một két theo id gốc của nó */
export function vaultSecretAt(m: Manifest, rootId: string | null): VaultSecret | null {
  if (!rootId) return null
  return m.nodes[rootId]?.vault ?? null
}

/** Danh sách gốc của mọi Két sắt trong cây */
export function allVaultRoots(m: Manifest): AnyNode[] {
  return Object.values(m.nodes).filter((n) => !!n.vault)
}

/** Chặn kéo một thư mục vào chính hậu duệ của nó */
export function isDescendant(m: Manifest, maybeChild: string, ancestor: string): boolean {
  let cur = m.nodes[maybeChild]
  const seen = new Set<string>()
  while (cur && !seen.has(cur.id)) {
    if (cur.id === ancestor) return true
    seen.add(cur.id)
    cur = cur.parentId ? m.nodes[cur.parentId] : undefined!
  }
  return false
}

/** Tên chưa dùng trong thư mục đích — «Ghi chú» → «Ghi chú (2)» */
export function uniqueName(m: Manifest, parentId: string, desired: string): string {
  // Chỉ so được với những tên đang ở dạng rõ; tên trong két đã mã hoá thì chịu
  const taken = new Set(
    childrenOf(m, parentId)
      .filter((n) => !!n.name)
      .map((n) => n.name.toLowerCase()),
  )
  if (!taken.has(desired.toLowerCase())) return desired
  for (let i = 2; i < 1000; i++) {
    const candidate = `${desired} (${i})`
    if (!taken.has(candidate.toLowerCase())) return candidate
  }
  return `${desired} (${Date.now()})`
}

// ====== Đọc / ghi trên Drive ======

let manifestFileId: string | null = null
/** `version` của bản manifest lần cuối ta đọc/ghi — lệch nghĩa là thiết bị khác vừa ghi */
let manifestVersion: string | null = null

export function getManifestFileId() {
  return manifestFileId
}

export function getKnownVersion() {
  return manifestVersion
}

export function setKnownVersion(v: string | null) {
  manifestVersion = v
}

/** Trả về null nếu chưa có manifest trên Drive (tài khoản mới) */
export async function loadManifest(): Promise<Manifest | null> {
  const found = await readJsonFile<Manifest>(MANIFEST_FILE)
  if (!found) return null
  manifestFileId = found.file.id
  manifestVersion = found.file.version ?? null
  return normalize(found.data)
}

export async function saveManifest(m: Manifest): Promise<DriveFile> {
  m.updatedAt = Date.now()
  const file = await writeJsonFile(MANIFEST_FILE, m, manifestFileId)
  manifestFileId = file.id
  manifestVersion = file.version ?? null
  return file
}

/** Manifest cũ/hỏng vẫn phải mở được — luôn đảm bảo có node gốc */
function normalize(m: Manifest): Manifest {
  if (!m.nodes) m.nodes = {}
  if (!m.nodes[ROOT_ID]) {
    Object.assign(m.nodes, emptyManifest().nodes)
  }
  // Node mồ côi (cha đã bị xoá) được đưa về gốc thay vì biến mất khỏi giao diện
  for (const node of Object.values(m.nodes)) {
    if (node.id === ROOT_ID) continue
    if (!node.parentId || !m.nodes[node.parentId]) node.parentId = ROOT_ID
  }
  return m
}
