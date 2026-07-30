/**
 * Repository — API duy nhất mà giao diện chạm vào.
 *
 * Gộp bốn thứ lại sau một mặt tiền: manifest trong RAM, cache Dexie, hàng đợi ghi
 * Drive, và lớp mã hoá. Giao diện không cần biết node đang mã hoá hay không —
 * gọi readContent/writeContent như nhau.
 *
 * Quy ước khoá (xem chú thích dài ở drive/manifest.ts):
 * - NỘI DUNG của node dùng khoá của két gần nhất tính từ CHÍNH NÓ đi lên.
 * - TÊN của node dùng khoá của két gần nhất tính từ CHA đi lên.
 * Nhờ vậy một Két sắt con vẫn hiện tên khi két cha đã mở, và một file mã hoá lẻ
 * trong thư mục thường vẫn hiện tên đầy đủ — chỉ nội dung là cần passphrase.
 */
import { db, type CachedNode } from './db'
import { getState, setState } from './store'
import {
  ROOT_ID,
  TRASH_ID,
  childrenOf,
  orderedChildren,
  applyPosition,
  indexAfter,
  nextOrder,
  inTrash,
  trashRoots,
  visibleUnderVaults,
  descendantsOf,
  isInVault,
  contentVaultOf,
  metaVaultOf,
  isEncrypted,
  uniqueName,
  emptyManifest,
  loadManifest,
  saveManifest,
  type AnyNode,
  type FileNode,
  type FolderNode,
  type Manifest,
  type VaultSecret,
} from './drive/manifest'
import { ensureAppFolders, downloadBytes, getNodesFolderId, uploadBytes } from './drive/api'
import {
  scheduleManifestSave,
  scheduleContentSave,
  flushContent,
  deleteContent,
  setFileIdListener,
  setFileIdResolver,
} from './drive/sync'
import { sealContent, openContent, sealMeta, openMeta, type NodeMeta } from './crypto/node'
import { utf8, fromUtf8 } from './crypto/base'
import { getPlugin } from './plugins/registry'

// ====== Khởi động ======

/** Gọi sau khi kết nối Drive thành công. Trả về false nếu tài khoản chưa có dữ liệu. */
export async function initFromDrive(): Promise<boolean> {
  await ensureAppFolders()
  const manifest = await loadManifest()
  if (!manifest) return false
  setState({ manifest })
  await mirrorToCache(manifest)
  return true
}

/**
 * Tạo manifest rỗng cho tài khoản mới.
 *
 * Nếu trên Drive ĐÃ có manifest thì giữ nguyên. Trường hợp này xảy ra khi
 * settings.json mất/hỏng nhưng dữ liệu vẫn còn — ghi đè bằng manifest rỗng ở đây
 * sẽ làm mồ côi toàn bộ file nội dung trong nodes/ mà không có gì trỏ tới chúng nữa.
 */
export async function initEmpty(): Promise<void> {
  const existing = await loadManifest()
  if (existing) {
    setState({ manifest: existing })
    await mirrorToCache(existing)
    return
  }
  const manifest = emptyManifest()
  await saveManifest(manifest)
  setState({ manifest })
  await mirrorToCache(manifest)
}

setFileIdResolver((nodeId) => {
  const node = getState().manifest.nodes[nodeId]
  return node && node.type === 'file' ? node.driveFileId : null
})

setFileIdListener((nodeId, driveFileId) => {
  const m = getState().manifest
  const node = m.nodes[nodeId]
  if (node && node.type === 'file') {
    node.driveFileId = driveFileId
    setState({ manifest: { ...m } })
    scheduleManifestSave()
  }
})

async function mirrorToCache(m: Manifest) {
  const rows: CachedNode[] = Object.values(m.nodes).map((n) => ({
    id: n.id,
    parentId: n.parentId,
    type: n.type,
    name: n.name,
    noteType: n.type === 'file' ? n.noteType : undefined,
    encrypted: isEncrypted(m, n.id),
    driveFileId: n.type === 'file' ? n.driveFileId : undefined,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
    metaIv: n.meta?.iv,
    metaCt: n.meta?.ct,
  }))
  await db.transaction('rw', db.nodes, async () => {
    await db.nodes.clear()
    await db.nodes.bulkPut(rows)
  })
}

// ====== Trợ giúp nội bộ ======

function mutate(fn: (m: Manifest) => void) {
  const m = { ...getState().manifest, nodes: { ...getState().manifest.nodes } }
  fn(m)
  m.updatedAt = Date.now()
  setState({ manifest: m })
  scheduleManifestSave()
  void mirrorToCache(m)
}

/** Khoá bảo vệ NỘI DUNG của node */
function contentKey(nodeId: string | null): CryptoKey {
  const state = getState()
  const rootId = contentVaultOf(state.manifest, nodeId)
  if (!rootId) throw new Error('Node này không nằm trong Két sắt nào')
  const key = state.vaultKeys[rootId]
  if (!key) throw new Error('Két sắt chưa được mở khoá trong phiên này')
  return key
}

/** Khoá bảo vệ TÊN của node — null khi tên nằm ở dạng rõ */
function metaKey(nodeId: string | null): CryptoKey | null {
  const state = getState()
  const rootId = metaVaultOf(state.manifest, nodeId)
  if (!rootId) return null
  const key = state.vaultKeys[rootId]
  if (!key) throw new Error('Két sắt chứa mục này chưa được mở khoá')
  return key
}

/** Khoá tên dựa trên thư mục cha (dùng lúc tạo mới, khi node chưa có trong cây) */
function metaKeyForParent(parentId: string): CryptoKey | null {
  const state = getState()
  const rootId = contentVaultOf(state.manifest, parentId)
  if (!rootId) return null
  const key = state.vaultKeys[rootId]
  if (!key) throw new Error('Két sắt chứa mục này chưa được mở khoá')
  return key
}

const contentFileName = (nodeId: string, encrypted: boolean) =>
  `${nodeId}.${encrypted ? 'enc' : 'json'}`

// ====== Tạo ======

export interface CreateFolderOptions {
  parentId: string
  name: string
  /**
   * Bí mật của Két sắt mới (đã tạo sẵn ở tầng giao diện, kèm khoá để dùng ngay).
   * Bỏ trống = thư mục thường, hoặc thừa hưởng khoá của két cha nếu đang ở trong két.
   */
  vault?: { secret: VaultSecret; key: CryptoKey }
}

export async function createFolder(opts: CreateFolderOptions): Promise<string> {
  const m = getState().manifest
  const id = crypto.randomUUID()
  const now = Date.now()
  const name = uniqueName(m, opts.parentId, opts.name.trim() || 'Thư mục mới')
  const nameKey = metaKeyForParent(opts.parentId)

  const node: FolderNode = {
    id,
    type: 'folder',
    parentId: opts.parentId,
    name: nameKey ? '' : name,
    order: nextOrder(m, opts.parentId),
    createdAt: now,
    updatedAt: now,
  }
  if (nameKey) node.meta = await sealMeta({ name }, nameKey)
  if (opts.vault) node.vault = opts.vault.secret

  mutate((mm) => {
    mm.nodes[id] = node
  })
  if (opts.vault) {
    setState({ vaultKeys: { ...getState().vaultKeys, [id]: opts.vault.key } })
  }
  if (nameKey) {
    setState({ metaCache: { ...getState().metaCache, [id]: { name } } })
  }
  return id
}

export async function createFile(
  parentId: string,
  noteType: string,
  name?: string,
  content?: string,
  forcedId?: string,
): Promise<string> {
  const plugin = getPlugin(noteType)
  const m = getState().manifest
  const id = forcedId ?? crypto.randomUUID()
  const now = Date.now()
  const finalName = uniqueName(m, parentId, (name ?? plugin?.defaultTitle ?? 'Note mới').trim())
  const finalContent = content ?? plugin?.defaultContent ?? ''
  const nameKey = metaKeyForParent(parentId)

  const node: FileNode = {
    id,
    type: 'file',
    parentId,
    name: nameKey ? '' : finalName,
    noteType: nameKey ? '' : noteType,
    driveFileId: null,
    order: nextOrder(m, parentId),
    createdAt: now,
    updatedAt: now,
  }
  if (nameKey) node.meta = await sealMeta({ name: finalName, noteType }, nameKey)

  mutate((mm) => {
    mm.nodes[id] = node
  })
  if (nameKey) {
    setState({ metaCache: { ...getState().metaCache, [id]: { name: finalName, noteType } } })
  }
  await writeContent(id, finalContent)
  return id
}

// ====== Đọc / ghi nội dung ======

export async function readContent(nodeId: string): Promise<string | null> {
  const state = getState()
  const node = state.manifest.nodes[nodeId]
  if (!node || node.type !== 'file') return null
  const enc = isEncrypted(state.manifest, nodeId)

  const cached = await db.blobs.get(nodeId)
  if (cached) {
    if (!enc && cached.content !== undefined) return cached.content
    if (enc && cached.cipher) return openContent(cached.cipher, contentKey(nodeId))
  }

  if (!node.driveFileId) return ''
  const bytes = await downloadBytes(node.driveFileId)

  if (enc) {
    await db.blobs.put({ id: nodeId, encrypted: true, cipher: bytes, updatedAt: Date.now() })
    return openContent(bytes, contentKey(nodeId))
  }
  const text = fromUtf8(bytes)
  await db.blobs.put({ id: nodeId, encrypted: false, content: text, updatedAt: Date.now() })
  return text
}

export async function writeContent(nodeId: string, content: string): Promise<void> {
  const state = getState()
  const node = state.manifest.nodes[nodeId]
  if (!node || node.type !== 'file') return
  const enc = isEncrypted(state.manifest, nodeId)

  const bytes = enc ? await sealContent(content, contentKey(nodeId)) : utf8(content)

  await db.blobs.put(
    enc
      ? { id: nodeId, encrypted: true, cipher: bytes.buffer as ArrayBuffer, updatedAt: Date.now() }
      : { id: nodeId, encrypted: false, content, updatedAt: Date.now() },
  )

  mutate((mm) => {
    const n = mm.nodes[nodeId]
    if (n) n.updatedAt = Date.now()
  })
  scheduleContentSave(nodeId, bytes, node.driveFileId ?? null, contentFileName(nodeId, enc))
}

// ====== Đổi tên / di chuyển / xoá ======

export async function renameNode(nodeId: string, newName: string): Promise<void> {
  const node = getState().manifest.nodes[nodeId]
  if (!node) return
  const name = newName.trim()
  if (!name) return

  const nameKey = metaKey(nodeId)
  if (nameKey) {
    const meta = node.meta ? await openMeta(node.meta, nameKey) : null
    const sealed = await sealMeta({ name, noteType: meta?.noteType }, nameKey)
    mutate((mm) => {
      const n = mm.nodes[nodeId]
      if (!n) return
      n.meta = sealed
      n.updatedAt = Date.now()
    })
    setState({
      metaCache: {
        ...getState().metaCache,
        [nodeId]: { name, noteType: meta?.noteType },
      },
    })
    return
  }
  mutate((mm) => {
    const n = mm.nodes[nodeId]
    if (!n) return
    n.name = uniqueName(mm, n.parentId ?? ROOT_ID, name)
    n.updatedAt = Date.now()
  })
}

/** Chèn `nodeId` vào ngay dưới `afterId`, trong cùng nhóm anh em với `afterId` */
export function repositionAfter(nodeId: string, afterId: string): void {
  const m = getState().manifest
  const anchor = m.nodes[afterId]
  if (!anchor || nodeId === afterId) return
  const parentId = anchor.parentId ?? ROOT_ID
  const index = indexAfter(m, afterId)
  mutate((mm) => applyPosition(mm, nodeId, parentId, index))
}

/**
 * Đổi chỗ trong CÙNG một thư mục cha. Không đụng gì tới mã hoá: nội dung vẫn nằm
 * trong đúng cái két cũ, chỉ có thứ tự hiển thị đổi.
 */
export function reorderNode(nodeId: string, index: number): void {
  const m = getState().manifest
  const node = m.nodes[nodeId]
  if (!node) return
  mutate((mm) => applyPosition(mm, nodeId, node.parentId ?? ROOT_ID, index))
}

/**
 * Ghi toạ độ mindmap cho một loạt mục — một lần ghi manifest cho cả nhóm.
 *
 * Nhận cả danh sách thay vì gọi từng mục vì kéo nhiều node cùng lúc là chuyện
 * thường; gọi lẻ n lần sẽ tạo n bản manifest liên tiếp, mỗi bản lại hẹn giờ đẩy
 * lên Drive đè lên bản trước.
 *
 * CÓ cập nhật `updatedAt`, dù đây chỉ là chuyện hiển thị: `mergeManifests` chọn
 * bản mới hơn theo đúng trường này, không đụng vào thì vị trí vừa kéo sẽ bị bản
 * cũ trên Drive nuốt mất ở lần đồng bộ kế tiếp.
 */
export function setNodePositions(moves: { id: string; x: number; y: number }[]): void {
  if (moves.length === 0) return
  const now = Date.now()
  mutate((mm) => {
    for (const mv of moves) {
      const n = mm.nodes[mv.id]
      if (!n) continue
      n.mm = { x: Math.round(mv.x), y: Math.round(mv.y) }
      n.updatedAt = now
    }
  })
}

export async function moveNode(
  nodeId: string,
  newParentId: string,
  /** Vị trí trong danh sách con của cha mới; bỏ trống = nối vào cuối */
  index?: number,
): Promise<void> {
  const m = getState().manifest
  const node = m.nodes[nodeId]
  if (!node || nodeId === newParentId) return

  // Cùng cha thì đây chỉ là đổi chỗ — bỏ qua toàn bộ đường mã hoá bên dưới
  if (node.parentId === newParentId) {
    if (index !== undefined) reorderNode(nodeId, index)
    return
  }

  const sourceContentVault = contentVaultOf(m, nodeId)
  const targetContentVault = contentVaultOf(m, newParentId)

  // Node tự nó là két thì nội dung không đổi khoá dù chuyển đi đâu — chỉ TÊN đổi
  const isOwnVault = !!node.vault
  const contentMustChange = !isOwnVault && sourceContentVault !== targetContentVault

  // Bỏ trống vị trí = nối vào cuối; applyPosition tự kẹp về đúng độ dài danh sách
  const at = index ?? Number.MAX_SAFE_INTEGER

  if (contentMustChange && sourceContentVault && targetContentVault) {
    await reencryptAcrossVaults(nodeId, newParentId, at)
    return
  }

  // Tên luôn phải bọc lại theo két của thư mục ĐÍCH
  const plainMeta = await captureMeta(nodeId)

  mutate((mm) => {
    applyPosition(mm, nodeId, newParentId, at)
    const n = mm.nodes[nodeId]
    if (n) n.updatedAt = Date.now()
  })
  await applyMeta(nodeId, plainMeta)

  if (contentMustChange) {
    if (targetContentVault) await encryptSubtree(nodeId)
    else await decryptSubtree(nodeId)
  }
  await decryptAllMeta()
}

/** Đọc tên hiện tại ra dạng rõ, dù nó đang mã hoá hay không */
async function captureMeta(nodeId: string): Promise<NodeMeta> {
  const node = getState().manifest.nodes[nodeId]
  if (!node) return { name: 'Không tiêu đề' }
  if (node.name) {
    return { name: node.name, noteType: node.type === 'file' ? node.noteType : undefined }
  }
  const key = metaKey(nodeId)
  const meta = key && node.meta ? await openMeta(node.meta, key) : null
  return meta ?? { name: 'Không tiêu đề' }
}

/** Ghi tên vào node theo đúng trạng thái mã hoá mới của vị trí hiện tại */
async function applyMeta(nodeId: string, meta: NodeMeta): Promise<void> {
  const key = metaKey(nodeId)
  if (key) {
    const sealed = await sealMeta(meta, key)
    mutate((mm) => {
      const n = mm.nodes[nodeId]
      if (!n) return
      n.name = ''
      if (n.type === 'file') n.noteType = ''
      n.meta = sealed
      n.updatedAt = Date.now()
    })
    return
  }
  mutate((mm) => {
    const n = mm.nodes[nodeId]
    if (!n) return
    n.name = meta.name
    if (n.type === 'file') n.noteType = meta.noteType ?? n.noteType ?? 'markdown'
    delete n.meta
    n.updatedAt = Date.now()
  })
}

/**
 * Chuyển một nhánh từ Két sắt này sang Két sắt khác.
 *
 * Đọc hết bản rõ vào RAM TRƯỚC khi di chuyển, rồi mới ghi lại bằng khoá của két
 * đích. Cách làm ngây thơ — gỡ mã hoá rồi mã hoá lại — sẽ đẩy bản rõ lên Drive
 * trong khoảnh khắc giữa hai bước, và Drive còn giữ lịch sử phiên bản. Với nội
 * dung là mật khẩu database thì khoảnh khắc đó là quá đủ để thành rò rỉ.
 */
async function reencryptAcrossVaults(
  nodeId: string,
  newParentId: string,
  index: number,
): Promise<void> {
  const before = getState().manifest
  const branch = [before.nodes[nodeId], ...descendantsOf(before, nodeId)].filter(
    (n): n is AnyNode => !!n,
  )

  const plain = new Map<string, { meta: NodeMeta; content?: string }>()
  for (const n of branch) {
    const meta = await captureMeta(n.id)
    const content = n.type === 'file' ? ((await readContent(n.id)) ?? '') : undefined
    plain.set(n.id, { meta, content })
  }

  mutate((mm) => {
    applyPosition(mm, nodeId, newParentId, index)
    const n = mm.nodes[nodeId]
    if (n) n.updatedAt = Date.now()
  })

  for (const n of branch) {
    const captured = plain.get(n.id)
    if (!captured) continue
    await applyMeta(n.id, captured.meta)

    if (n.type === 'file' && captured.content !== undefined) {
      const bytes = await sealContent(captured.content, contentKey(n.id))
      await db.blobs.put({
        id: n.id,
        encrypted: true,
        cipher: bytes.buffer as ArrayBuffer,
        updatedAt: Date.now(),
      })
      scheduleContentSave(n.id, bytes, n.driveFileId ?? null, contentFileName(n.id, true))
    }
  }
  await decryptAllMeta()
}

/**
 * Bỏ vào Thùng rác. Chỉ đánh dấu — node vẫn nằm nguyên chỗ cũ, nên nội dung trong
 * Két sắt không bị giải mã ra chỉ vì người dùng bấm Xoá (xem chú thích `deletedAt`).
 */
export function trashNode(nodeId: string): void {
  if (nodeId === ROOT_ID || nodeId === TRASH_ID) return
  mutate((mm) => {
    const n = mm.nodes[nodeId]
    if (!n) return
    n.deletedAt = Date.now()
    n.updatedAt = Date.now()
  })
}

/**
 * Bỏ cả nhánh ra khỏi Thùng rác, trả về đúng chỗ cũ.
 *
 * Gỡ dấu trên TOÀN BỘ hậu duệ chứ không riêng gốc nhánh: xoá một mục con rồi xoá tiếp
 * cha nó thì cả hai đều mang dấu, và chỉ gỡ ở cha sẽ khiến mục con lập tức nhảy ra
 * làm một mục riêng trong Thùng rác — người dùng vừa bấm "khôi phục" mà thứ họ trỏ
 * vào vẫn nằm nguyên trong thùng.
 */
export function restoreNode(nodeId: string): void {
  const m = getState().manifest
  const branch = [m.nodes[nodeId], ...descendantsOf(m, nodeId)].filter((n): n is AnyNode => !!n)
  mutate((mm) => {
    for (const node of branch) {
      const n = mm.nodes[node.id]
      if (!n || n.deletedAt === undefined) continue
      delete n.deletedAt
      n.updatedAt = Date.now()
    }
  })
}

/**
 * Xoá vĩnh viễn một nhánh trong Thùng rác, nhưng CHỪA LẠI phần đang khuất.
 *
 * Về kỹ thuật thì xoá sạch được — deleteNode chỉ gỡ node khỏi manifest và xoá file
 * trên Drive, chẳng cần khoá nào cả. Nhưng quét luôn thứ người dùng không nhìn thấy
 * là biến một cú bấm dọn dẹp thành mất dữ liệu không ai kịp nhận ra. Muốn xoá thì
 * phải thấy đã.
 *
 * Phần giữ lại gồm mục đang khuất, mọi thứ bên trong nó, VÀ cả đường đi từ gốc nhánh
 * xuống tới nó: cắt mất đường đi thì thứ giữ lại thành mồ côi, không còn hiện ra ở
 * đâu để mà xoá nốt.
 *
 * Trả về true nếu có phần bị giữ lại.
 */
export async function purgeBranch(nodeId: string): Promise<boolean> {
  const { manifest, showEncrypted, vaultKeys } = getState()
  const root = manifest.nodes[nodeId]
  if (!root || nodeId === ROOT_ID || nodeId === TRASH_ID) return false

  const branch = [root, ...descendantsOf(manifest, nodeId)]

  // Node khuất thì mọi hậu duệ của nó cũng khuất (visibleUnderVaults soi cả tổ tiên),
  // nên chỉ cần leo NGƯỢC lên là đủ vẽ ra toàn bộ phần phải giữ
  const keep = new Set<string>()
  for (const node of branch) {
    if (visibleUnderVaults(manifest, node.id, showEncrypted, vaultKeys)) continue
    let cur: AnyNode | undefined = node
    while (cur && !keep.has(cur.id)) {
      keep.add(cur.id)
      if (cur.id === nodeId) break
      cur = cur.parentId ? manifest.nodes[cur.parentId] : undefined
    }
  }

  await removeNodes(branch.filter((n) => !keep.has(n.id)))
  return keep.size > 0
}

/** Xoá hẳn những gì ĐANG THẤY trong Thùng rác. Trả về true nếu còn sót phần khuất. */
export async function emptyTrash(): Promise<boolean> {
  let kept = false
  // Chốt danh sách TRƯỚC vòng lặp: mỗi lần purge là một lần ghi lại manifest, đọc lại
  // giữa chừng thì đang vừa duyệt vừa sửa đúng cái mình duyệt
  for (const node of listChildren(TRASH_ID)) {
    if (await purgeBranch(node.id)) kept = true
  }
  return kept
}

/**
 * Gỡ hẳn một danh sách node: khỏi manifest, khỏi cache, và khỏi Drive.
 *
 * Không nhận id gốc rồi tự quét xuống — người gọi phải tự đưa danh sách nạn nhân, vì
 * lối vào duy nhất là purgeBranch và nó có quyền chừa lại một phần cây.
 */
async function removeNodes(victims: AnyNode[]): Promise<void> {
  if (victims.length === 0) return
  mutate((mm) => {
    for (const v of victims) delete mm.nodes[v.id]
  })
  for (const v of victims) {
    await db.blobs.delete(v.id)
    if (v.type === 'file' && v.driveFileId) await deleteContent(v.driveFileId)
  }
}

// ====== Két sắt: chuyển đổi đệ quy ======

/**
 * Biến một mục thành Két sắt: mã hoá nội dung của nó và TOÀN BỘ hậu duệ.
 *
 * Hoạt động cho CẢ hai trường hợp, và cố tình không phân biệt chúng:
 *  - thư mục thường ngoài mọi két → két độc lập
 *  - thư mục thường đã nằm trong một két → KÉT CON, mã hoá lại bằng khoá riêng
 *
 * Chìa khoá để hai trường hợp dùng chung một đường: đọc hết bản rõ vào RAM bằng
 * khoá HIỆN TẠI trước, chỉ sau đó mới gắn két mới lên cây. Làm ngược lại thì với
 * két con, `contentVaultOf` đã trỏ sang khoá mới trong khi dữ liệu trên Drive vẫn
 * đang bọc bằng khoá của két cha — không giải mã nổi bằng khoá nào cả.
 *
 * Bản rõ chỉ tồn tại trong RAM: không có bước nào ghi nó lên Drive, kể cả tạm.
 *
 * Về thứ tự ghi: bản mã được đẩy lên TRƯỚC, file cũ bị xoá SAU. Ngược lại thì một
 * lần mất mạng giữa chừng sẽ để lại node không có nội dung nào cả.
 */
export async function encryptSubtree(
  rootId: string,
  /** Bí mật của két mới, khi biến một mục thường thành Két sắt độc lập */
  vault?: { secret: VaultSecret; key: CryptoKey },
): Promise<void> {
  const before = getState().manifest
  const branch = [before.nodes[rootId], ...descendantsOf(before, rootId)].filter(
    (n): n is AnyNode => !!n,
  )

  // 1. Bản rõ, đọc bằng khoá đang có hiệu lực (không có két = đọc thẳng)
  const plain = new Map<string, { meta: NodeMeta; content?: string }>()
  for (const n of branch) {
    const meta = await captureMeta(n.id)
    const content = n.type === 'file' ? ((await readContent(n.id)) ?? '') : undefined
    plain.set(n.id, { meta, content })
  }

  // 2. Gắn két mới — từ đây contentVaultOf(nhánh này) trỏ sang khoá mới
  if (vault) {
    setState({ vaultKeys: { ...getState().vaultKeys, [rootId]: vault.key } })
    mutate((mm) => {
      const n = mm.nodes[rootId]
      if (n) n.vault = vault.secret
    })
  }

  // 3. Ghi lại toàn nhánh bằng khoá mới
  for (const node of branch) {
    const captured = plain.get(node.id)
    if (!captured) continue

    // Tên của chính gốc két KHÔNG mã hoá lại: nó thuộc ngữ cảnh thư mục cha, mà
    // cha thì không đổi. Ép nó theo khoá mới sẽ khiến chính cái két biến mất tên.
    if (node.id !== rootId) await applyMeta(node.id, captured.meta)

    if (node.type !== 'file' || captured.content === undefined) continue
    const bytes = await sealContent(captured.content, contentKey(node.id))
    const oldDriveId = node.driveFileId

    const file = await uploadBytes(contentFileName(node.id, true), bytes, getNodesFolderId(), null)
    await db.blobs.put({
      id: node.id,
      encrypted: true,
      cipher: bytes.buffer as ArrayBuffer,
      updatedAt: Date.now(),
    })
    mutate((mm) => {
      const n = mm.nodes[node.id]
      if (!n || n.type !== 'file') return
      n.driveFileId = file.id
      n.updatedAt = Date.now()
    })
    if (oldDriveId) await deleteContent(oldDriveId)
  }
  await decryptAllMeta()
}

/**
 * Thay bí mật của một Két sắt đã tồn tại (đổi passphrase).
 *
 * Chỉ ghi lại phần BỌC khoá — khoá AES bên trong không đổi, nên nội dung đã mã hoá
 * vẫn đọc được y nguyên và không phải mã hoá lại một byte nào. Người gọi phải tự
 * chứng minh biết passphrase cũ (rewrapVaultSecret sẽ trả null nếu không).
 */
export function setVaultSecret(rootId: string, secret: VaultSecret): void {
  mutate((mm) => {
    const n = mm.nodes[rootId]
    if (n) n.vault = secret
  })
}

/**
 * Gỡ két: bỏ passphrase riêng của nhánh này.
 *
 * Đích đến phụ thuộc vào chỗ nhánh đang đứng, và đây là điểm dễ làm sai nhất:
 *  - két độc lập → nội dung về plaintext trên Drive
 *  - KÉT CON → nội dung KHÔNG về plaintext, nó rơi trở lại khoá của két cha
 *
 * Gỡ két con mà ghi plaintext là tự tay lôi dữ liệu ra khỏi lớp bảo vệ mà người
 * dùng chưa hề đụng tới — họ chỉ bỏ một lớp trong hai.
 */
export async function decryptSubtree(rootId: string): Promise<void> {
  const m = getState().manifest
  const branch = [m.nodes[rootId], ...descendantsOf(m, rootId)].filter(
    (n): n is AnyNode => !!n,
  )

  // Đọc hết bản rõ TRƯỚC khi bỏ két, vì bỏ két là mất đường tra khoá
  const plain = new Map<string, { meta: NodeMeta; content?: string }>()
  for (const n of branch) {
    const meta = await captureMeta(n.id)
    const content = n.type === 'file' ? ((await readContent(n.id)) ?? '') : undefined
    plain.set(n.id, { meta, content })
  }

  // Két không còn nội dung mã hoá thì bí mật của nó cũng phải biến mất, nếu không
  // manifest vẫn mang một passphrase bọc khoá của một két không còn tồn tại
  mutate((mm) => {
    const n = mm.nodes[rootId]
    if (n) delete n.vault
  })
  const keys = { ...getState().vaultKeys }
  delete keys[rootId]
  setState({ vaultKeys: keys })

  // Sau khi bỏ két, nhánh này còn nằm trong két nào nữa không?
  const outerVault = contentVaultOf(getState().manifest, rootId)

  for (const n of branch) {
    const captured = plain.get(n.id)
    if (!captured) continue
    await applyMeta(n.id, captured.meta)

    if (n.type !== 'file' || captured.content === undefined) continue
    const stillEncrypted = !!outerVault
    const bytes = stillEncrypted
      ? await sealContent(captured.content, contentKey(n.id))
      : utf8(captured.content)
    const oldDriveId = n.driveFileId
    const file = await uploadBytes(
      contentFileName(n.id, stillEncrypted),
      bytes,
      getNodesFolderId(),
      null,
    )
    await db.blobs.put(
      stillEncrypted
        ? { id: n.id, encrypted: true, cipher: bytes.buffer as ArrayBuffer, updatedAt: Date.now() }
        : { id: n.id, encrypted: false, content: captured.content, updatedAt: Date.now() },
    )
    mutate((mm) => {
      const target = mm.nodes[n.id]
      if (!target || target.type !== 'file') return
      target.driveFileId = file.id
      target.updatedAt = Date.now()
    })
    if (oldDriveId) await deleteContent(oldDriveId)
  }
  await decryptAllMeta()
}

/**
 * Giải mã tên của mọi node mà ta có khoá, một lượt sau khi mở khoá.
 * Giải mã lẻ tẻ lúc render sẽ khiến danh sách nhấp nháy vì mỗi tên là một Promise.
 */
export async function decryptAllMeta(): Promise<void> {
  const { manifest, vaultKeys } = getState()
  const cache: Record<string, NodeMeta> = {}
  for (const node of Object.values(manifest.nodes)) {
    if (!node.meta) continue
    const rootId = metaVaultOf(manifest, node.id)
    const key = rootId ? vaultKeys[rootId] : undefined
    if (!key) continue
    const meta = await openMeta(node.meta, key)
    if (meta) cache[node.id] = meta
  }
  setState({ metaCache: cache })
}

// ====== Truy vấn cho giao diện ======

/**
 * Con của một thư mục, theo đúng thứ tự người dùng đã kéo-thả.
 *
 * Khung nhìn trung tâm có thể sắp xếp lại theo cột (Tên/Loại/Tạo lúc/Sửa lúc) ngay
 * tại chỗ; đó là cách NHÌN, còn thứ tự trả về ở đây mới là thứ tự thật đã lưu.
 */
export function listChildren(folderId: string): AnyNode[] {
  const { manifest, showEncrypted, vaultKeys } = getState()

  // Thùng rác gom mục từ KHẮP cây, nên phải soi từng mục một: một ghi chú bị xoá
  // khỏi Két sắt chưa mở tuyệt đối không được lòi ra ở đây. Thư mục thường thì
  // không cần — muốn xem con của một két thì đã phải mở được nó rồi.
  if (folderId === TRASH_ID) {
    return trashRoots(manifest).filter((n) =>
      visibleUnderVaults(manifest, n.id, showEncrypted, vaultKeys),
    )
  }

  // Bên trong Thùng rác, nhánh phải hiện ĐÚNG như lúc chưa xoá. Xoá một mục con rồi
  // xoá tiếp cha nó: mục con không còn là gốc nhánh trong thùng, nên nếu ở đây cũng
  // lọc nó đi thì nó bốc hơi khỏi giao diện — không ở ngoài cây, cũng không trong thùng.
  const keepTrashed = inTrash(manifest, folderId)

  return orderedChildren(manifest, folderId)
    .filter((n) => keepTrashed || n.deletedAt === undefined)
    .filter((n) => showEncrypted || !n.vault)
}

/** Có Két sắt nào đang bị ẩn ở thư mục này không — để nhắc người dùng về con mắt */
export function hiddenVaultCount(folderId: string): number {
  const { manifest, showEncrypted } = getState()
  if (showEncrypted) return 0
  return childrenOf(manifest, folderId).filter((n) => !!n.vault).length
}

export { isEncrypted, isInVault }

// ====== Migrate dữ liệu local cũ ======

export async function migrateLegacyNotes(
  notes: { id: string; type: string; title: string; content: string }[],
) {
  const folderId = await createFolder({ parentId: ROOT_ID, name: 'Đã nhập' })
  for (const n of notes) {
    // Giữ nguyên id cũ: plugin `document` nhúng note khác bằng ![[id]], đổi id là gãy hết
    await createFile(folderId, n.type, n.title, n.content, n.id)
  }
  await Promise.all(notes.map((n) => flushContent(n.id)))
  return folderId
}
