/**
 * Hàng đợi ghi lên Drive.
 *
 * Nguyên tắc: cache (Dexie) và state trong RAM được cập nhật NGAY để giao diện
 * phản hồi tức thì; Drive được ghi sau, có gộp nhịp. Mất mạng thì việc ghi nằm lại
 * trong hàng đợi chứ không làm hỏng thao tác của người dùng.
 */
import { setState, getState } from '../store'
import { getManifestFileId, getKnownVersion, saveManifest, loadManifest, type Manifest } from './manifest'
import { getVersion, uploadBytes, getNodesFolderId, deleteFile } from './api'

const MANIFEST_DEBOUNCE_MS = 1500
const CONTENT_DEBOUNCE_MS = 1200

let manifestTimer: ReturnType<typeof setTimeout> | null = null
let manifestPending = false
const contentTimers = new Map<string, ReturnType<typeof setTimeout>>()
const contentPending = new Map<string, { bytes: Uint8Array; driveFileId: string | null; name: string }>()

/** Ai đó cần biết node vừa được cấp driveFileId mới */
type FileIdListener = (nodeId: string, driveFileId: string) => void
let onFileId: FileIdListener = () => {}
export function setFileIdListener(fn: FileIdListener) {
  onFileId = fn
}

/**
 * driveFileId hiện tại của node, đọc ngay lúc sắp upload.
 *
 * Không dùng giá trị chụp lại lúc lên lịch: node vừa tạo có driveFileId = null, và
 * nếu người dùng gõ tiếp trước khi lần upload đầu xong thì lần thứ hai cũng thấy
 * null → tạo ra file thứ hai trên Drive, để lại file mồ côi mà manifest không trỏ tới.
 */
type FileIdResolver = (nodeId: string) => string | null
let resolveFileId: FileIdResolver = () => null
export function setFileIdResolver(fn: FileIdResolver) {
  resolveFileId = fn
}

/** Node đang có upload dở dang — chờ nó xong rồi mới upload tiếp, để không tạo trùng */
const inFlight = new Map<string, Promise<void>>()

function markSyncing() {
  setState({ syncState: 'saving' })
}

function markIdle() {
  if (contentTimers.size === 0 && !manifestPending) {
    setState({ syncState: navigator.onLine ? 'idle' : 'offline', lastError: null })
  }
}

function markError(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e)
  setState({ syncState: navigator.onLine ? 'error' : 'offline', lastError: msg })
}

// ====== Manifest ======

export function scheduleManifestSave() {
  manifestPending = true
  markSyncing()
  if (manifestTimer) clearTimeout(manifestTimer)
  manifestTimer = setTimeout(() => void flushManifest(), MANIFEST_DEBOUNCE_MS)
}

export async function flushManifest(): Promise<void> {
  if (manifestTimer) {
    clearTimeout(manifestTimer)
    manifestTimer = null
  }
  if (!manifestPending) return
  manifestPending = false
  markSyncing()
  try {
    /*
     * KHÔNG chụp manifest vào biến rồi dùng lại sau `await`.
     *
     * Đây từng là một lỗi mất dữ liệu thật: bản chụp được lấy trước lời gọi mạng
     * `getVersion`, và nếu người dùng tạo mục mới trong lúc chờ mạng thì
     * `setState({ manifest: <bản chụp> })` sau đó xoá luôn mục vừa tạo khỏi cây.
     * Mục nào đã kịp lên Drive từ lần lưu trước thì vài giây sau hiện lại (lần
     * gộp kế tiếp kéo nó về), mục hoàn toàn mới thì mất hẳn — nên lỗi trông
     * "chập chờn" tuỳ vào việc gõ nhanh hay chậm.
     *
     * Luật: mọi thứ chạm vào manifest đều phải đọc getState() SAU await.
     */
    const remote = await fetchRemoteIfStale()
    if (remote) setState({ manifest: mergeManifests(getState().manifest, remote) })
    await saveManifest(getState().manifest)
    markIdle()
  } catch (e) {
    manifestPending = true // giữ lại để thử lần sau
    markError(e)
  }
}

/**
 * Bản manifest của thiết bị khác, chỉ khi `version` trên Drive lệch với bản ta biết.
 * null = không ai ghi đè, khỏi tải về.
 */
async function fetchRemoteIfStale(): Promise<Manifest | null> {
  const fileId = getManifestFileId()
  if (!fileId) return null
  const remoteVersion = await getVersion(fileId)
  if (!remoteVersion || remoteVersion === getKnownVersion()) return null
  return await loadManifest()
}

/**
 * Gộp theo từng node, node nào `updatedAt` mới hơn thì thắng. Ghi đè thẳng sẽ nuốt
 * mất thư mục mà thiết bị kia vừa tạo.
 */
function mergeManifests(local: Manifest, remote: Manifest): Manifest {
  const merged: Manifest = { ...local, nodes: { ...remote.nodes } }
  for (const [id, localNode] of Object.entries(local.nodes)) {
    const remoteNode = remote.nodes[id]
    if (!remoteNode || localNode.updatedAt >= remoteNode.updatedAt) {
      merged.nodes[id] = localNode
    }
  }
  // Node ta đã xoá cục bộ: chỉ thực sự bỏ nếu bản remote không mới hơn
  for (const [id, remoteNode] of Object.entries(remote.nodes)) {
    if (!local.nodes[id] && remoteNode.updatedAt <= local.updatedAt) {
      delete merged.nodes[id]
    }
  }
  return merged
}

// ====== Nội dung node ======

export function scheduleContentSave(
  nodeId: string,
  bytes: Uint8Array,
  driveFileId: string | null,
  name: string,
) {
  contentPending.set(nodeId, { bytes, driveFileId, name })
  markSyncing()
  const existing = contentTimers.get(nodeId)
  if (existing) clearTimeout(existing)
  contentTimers.set(
    nodeId,
    setTimeout(() => void flushContent(nodeId), CONTENT_DEBOUNCE_MS),
  )
}

export async function flushContent(nodeId: string): Promise<void> {
  const timer = contentTimers.get(nodeId)
  if (timer) clearTimeout(timer)
  contentTimers.delete(nodeId)

  // Nối đuôi lần upload đang chạy thay vì chạy song song với nó
  const running = inFlight.get(nodeId)
  if (running) {
    await running
  }

  const job = contentPending.get(nodeId)
  if (!job) return
  contentPending.delete(nodeId)

  const task = (async () => {
    try {
      const currentId = resolveFileId(nodeId) ?? job.driveFileId
      const file = await uploadBytes(job.name, job.bytes, getNodesFolderId(), currentId)
      if (!currentId) onFileId(nodeId, file.id)
      markIdle()
    } catch (e) {
      contentPending.set(nodeId, job) // giữ lại để thử lần sau
      markError(e)
    }
  })()

  inFlight.set(nodeId, task)
  try {
    await task
  } finally {
    inFlight.delete(nodeId)
  }
}

export async function deleteContent(driveFileId: string): Promise<void> {
  try {
    await deleteFile(driveFileId)
  } catch {
    // File đã bị xoá từ thiết bị khác — không có gì phải làm
  }
}

/** Đẩy hết mọi thứ đang chờ. Gọi trước khi khoá phiên hoặc đóng tab. */
export async function flushAll(): Promise<void> {
  await Promise.all([...contentTimers.keys()].map((id) => flushContent(id)))
  await flushManifest()
}

export function hasPendingWrites(): boolean {
  return manifestPending || contentPending.size > 0
}

// Mạng trở lại → thử đẩy nốt phần còn đọng
window.addEventListener('online', () => {
  setState({ syncState: 'idle' })
  void flushAll()
})
window.addEventListener('offline', () => setState({ syncState: 'offline' }))

/**
 * Cảnh báo trước khi rời trang (F5, nút reload, đóng tab) trong hai trường hợp:
 *
 * 1. Còn thay đổi chưa đẩy lên Drive — mất là mất hẳn.
 * 2. Đang có Két sắt mở — khoá AES nằm trong RAM, tải lại là mất, phải gõ lại
 *    passphrase từng két. Không phải mất dữ liệu nhưng đủ phiền để đáng hỏi.
 *
 * Trình duyệt KHÔNG cho tuỳ biến nội dung hộp thoại này (bỏ từ Chrome 51 để chặn
 * lừa đảo) — mọi trang đều hiện đúng một câu chung. Vì vậy đừng cố đặt thông điệp
 * riêng ở đây; nếu cần giải thích thì phải nói trước đó trong giao diện.
 */
window.addEventListener('beforeunload', (e) => {
  const openVaults = Object.keys(getState().vaultKeys).length > 0
  if (hasPendingWrites() || openVaults) {
    e.preventDefault()
    e.returnValue = ''
  }
})
