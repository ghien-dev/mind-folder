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
/** Thùng rác — thư mục ảo, đứng ngang hàng với gốc trong cây */
export const TRASH_ID = 'trash'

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
   * Vị trí trong danh sách anh em, do người dùng quyết định (kéo-thả, chèn ngay dưới).
   *
   * Luôn là số nguyên liên tiếp 0..n-1 trong mỗi nhóm anh em: mỗi lần chèn/di chuyển
   * là đánh số lại cả nhóm. Cách kia — lấy trung điểm giữa hai số thực — tránh được
   * việc đánh số lại nhưng sau vài chục lần chèn cùng một chỗ thì hết cả độ chính
   * xác của double, mà nhóm anh em thì bé nên đánh lại chẳng tốn gì.
   *
   * Optional vì manifest cũ chưa có trường này — normalize() điền vào lúc nạp.
   */
  order?: number
  /**
   * Toạ độ của mục trong khung nhìn Mindmap của thư mục (explorer/FolderMindmap).
   *
   * MỘT không gian toạ độ duy nhất cho cả cây, không phải mỗi thư mục một hệ trục:
   * khung nhìn mindmap mở từ thư mục nào cũng chỉ là lọc bớt cây rồi canh lại
   * khung, nên một mục kéo đi đâu là nằm yên ở đó dù nhìn từ cấp nào. Chia theo
   * từng thư mục gốc sẽ khiến cùng một mục có mấy vị trí khác nhau, và người dùng
   * sắp lại bố cục ở cấp này thì cấp kia vẫn nguyên như cũ.
   *
   * Vắng mặt = chưa từng được kéo; lúc đó bố cục tự động điền vào chỗ trống.
   */
  mm?: { x: number; y: number }
  /**
   * Thời điểm bị bỏ vào Thùng rác. Có mặt = đang nằm trong Thùng rác.
   *
   * Cố tình chỉ ĐÁNH DẤU chứ không chuyển node sang một thư mục Thùng rác thật: một
   * mục nằm trong Két sắt mà bị đổi cha ra ngoài két sẽ khiến tầng đồng bộ giải mã
   * nó và ghi bản rõ lên Drive — nghĩa là "xoá" một ghi chú bí mật lại chính là làm
   * lộ nó. Đánh dấu tại chỗ giữ nguyên ngữ cảnh mã hoá, và bỏ ra khỏi thùng rác
   * cũng không phải mã hoá lại một byte nào.
   */
  deletedAt?: number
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
      [TRASH_ID]: trashNode(now),
    },
  }
}

/** Node neo cho Thùng rác. Con của nó được tính ra, không nằm thật dưới nó. */
function trashNode(now: number): FolderNode {
  return {
    id: TRASH_ID,
    type: 'folder',
    name: 'Thùng rác',
    parentId: null,
    createdAt: now,
    updatedAt: now,
  }
}

// ====== Thao tác cây (thuần, không đụng mạng) ======

export function childrenOf(m: Manifest, parentId: string): AnyNode[] {
  return Object.values(m.nodes).filter((n) => n.parentId === parentId)
}

/** So sánh theo thứ tự người dùng đặt; hoà thì theo id cho ổn định giữa các lần render */
export function compareOrder(a: AnyNode, b: AnyNode): number {
  const ao = a.order ?? 0
  const bo = b.order ?? 0
  return ao !== bo ? ao - bo : a.id.localeCompare(b.id)
}

/** Danh sách con đã xếp theo thứ tự người dùng đặt */
export function orderedChildren(m: Manifest, parentId: string): AnyNode[] {
  return childrenOf(m, parentId).sort(compareOrder)
}

/**
 * Thứ tự "tự nhiên" dùng cho manifest cũ chưa có `order`: thư mục trước, rồi theo
 * tên. Chỉ chạy một lần lúc nạp, để cây không nhảy lung tung so với lần mở trước.
 */
function legacyCompare(a: AnyNode, b: AnyNode): number {
  if (a.type !== b.type) return a.type === 'folder' ? -1 : 1
  return (a.name || '').localeCompare(b.name || '', 'vi')
}

/**
 * Đặt node vào vị trí `index` trong danh sách con của `parentId` rồi đánh số lại cả
 * nhóm. Dùng cho mọi thao tác đổi chỗ — chèn, kéo-thả cùng cấp, kéo sang cấp khác.
 */
export function applyPosition(
  m: Manifest,
  nodeId: string,
  parentId: string,
  index: number,
): void {
  const node = m.nodes[nodeId]
  if (!node) return
  node.parentId = parentId

  const sibs = orderedChildren(m, parentId).filter((n) => n.id !== nodeId)
  sibs.splice(Math.max(0, Math.min(index, sibs.length)), 0, node)
  sibs.forEach((n, i) => {
    const target = m.nodes[n.id]
    if (target) target.order = i
  })
}

/** Số thứ tự cho mục thêm vào CUỐI danh sách con của `parentId` */
export function nextOrder(m: Manifest, parentId: string): number {
  return childrenOf(m, parentId).reduce((max, n) => Math.max(max, n.order ?? 0), -1) + 1
}

/** Vị trí ngay sau `afterId` trong nhóm anh em của nó */
export function indexAfter(m: Manifest, afterId: string): number {
  const node = m.nodes[afterId]
  if (!node) return 0
  const sibs = orderedChildren(m, node.parentId ?? ROOT_ID)
  return sibs.findIndex((n) => n.id === afterId) + 1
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
    // Chạm tới mục đã bị bỏ vào Thùng rác thì đường dẫn nối thẳng vào Thùng rác,
    // không đi tiếp lên chỗ cũ. Node vẫn nằm nguyên chỗ cũ trong dữ liệu, nhưng với
    // người dùng thì nó đang ở trong thùng rác — đường dẫn phải nói theo cái họ thấy.
    if (cur.deletedAt !== undefined) {
      const trash = m.nodes[TRASH_ID]
      if (trash) out.unshift(trash)
      return out
    }
    cur = cur.parentId ? m.nodes[cur.parentId] : undefined!
  }
  return out
}

/** Node này, hoặc một tổ tiên của nó, đã bị bỏ vào Thùng rác chưa */
export function inTrash(m: Manifest, id: string | null): boolean {
  let cur = id ? m.nodes[id] : undefined
  const seen = new Set<string>()
  while (cur && !seen.has(cur.id)) {
    if (cur.deletedAt !== undefined) return true
    seen.add(cur.id)
    cur = cur.parentId ? m.nodes[cur.parentId] : undefined
  }
  return false
}

/**
 * Các mục nằm NGAY trong Thùng rác: tự nó bị đánh dấu, còn cha thì chưa. Xoá một
 * thư mục rồi xoá tiếp một mục bên trong nó không được làm mục đó hiện ra hai lần.
 * Mới xoá lên trước — thứ vừa lỡ tay xoá là thứ hay cần tìm lại nhất.
 */
export function trashRoots(m: Manifest): AnyNode[] {
  return Object.values(m.nodes)
    .filter((n) => n.deletedAt !== undefined && !inTrash(m, n.parentId))
    .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0))
}

/**
 * Mục ĐẠI DIỆN cho cả nhánh chứa `id` trong Thùng rác — chính là thứ người dùng đã
 * bấm Xoá. Trả null nếu `id` không nằm trong Thùng rác.
 *
 * Lấy tổ tiên bị đánh dấu XA NHẤT chứ không phải gần nhất: xoá một mục con rồi xoá
 * tiếp cha nó thì cả hai đều có `deletedAt`, nhưng thứ đang hiện trong Thùng rác là
 * cái cha. Mọi thao tác khôi phục/xoá hẳn đều quy về mục này, để không bao giờ có
 * chuyện gỡ một mảnh ra giữa nhánh và để lại phần còn lại treo lơ lửng.
 */
export function trashRootOf(m: Manifest, id: string): AnyNode | null {
  let cur: AnyNode | undefined = m.nodes[id]
  let found: AnyNode | null = null
  const seen = new Set<string>()
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id)
    if (cur.deletedAt !== undefined) found = cur
    cur = cur.parentId ? m.nodes[cur.parentId] : undefined
  }
  return found
}

/**
 * Node này có được phép hiện trên giao diện không, xét theo các Két sắt bao quanh.
 *
 * Két bị ẩn (con mắt tắt) và mọi thứ nằm trong một két chưa mở đều phải nằm ngoài
 * tầm nhìn — kể cả khi đã bị bỏ vào Thùng rác, vì Thùng rác không phải là cửa sau.
 */
export function visibleUnderVaults(
  m: Manifest,
  id: string,
  showEncrypted: boolean,
  vaultKeys: Record<string, CryptoKey>,
): boolean {
  let cur: AnyNode | undefined = m.nodes[id]
  let self = true
  const seen = new Set<string>()
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id)
    if (cur.vault) {
      if (!showEncrypted) return false
      if (!self && !vaultKeys[cur.id]) return false
    }
    self = false
    cur = cur.parentId ? m.nodes[cur.parentId] : undefined
  }
  return true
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
  // Manifest tạo trước khi có Thùng rác thì bổ sung node neo cho nó
  if (!m.nodes[TRASH_ID]) m.nodes[TRASH_ID] = trashNode(Date.now())

  // Node mồ côi (cha đã bị xoá) được đưa về gốc thay vì biến mất khỏi giao diện.
  // Gốc và Thùng rác cố tình không có cha nên phải chừa chúng ra.
  for (const node of Object.values(m.nodes)) {
    if (node.id === ROOT_ID || node.id === TRASH_ID) continue
    if (!node.parentId || !m.nodes[node.parentId]) node.parentId = ROOT_ID
  }

  // Manifest cũ chưa có `order`: điền vào theo đúng thứ tự người dùng đang thấy
  // (thư mục trước, rồi theo tên) để lần mở này cây không tự nhiên xáo tung lên.
  const byParent = new Map<string, AnyNode[]>()
  for (const node of Object.values(m.nodes)) {
    if (node.id === ROOT_ID || node.id === TRASH_ID) continue
    const p = node.parentId ?? ROOT_ID
    const list = byParent.get(p)
    if (list) list.push(node)
    else byParent.set(p, [node])
  }
  for (const list of byParent.values()) {
    const missing = list.filter((n) => typeof n.order !== 'number')
    if (missing.length === 0) continue
    // Nhóm nào đã có sẵn số thì giữ; những mục thiếu xếp xuống cuối theo thứ tự cũ
    let next = list.reduce((max, n) => (typeof n.order === 'number' ? Math.max(max, n.order) : max), -1) + 1
    for (const node of missing.sort(legacyCompare)) node.order = next++
  }
  return m
}
