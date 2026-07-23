import { useSyncExternalStore } from 'react'
import type { Manifest } from './drive/manifest'
import { emptyManifest } from './drive/manifest'
import type { Settings } from './crypto/settings'

/**
 * State của phiên. Cố tình KHÔNG dùng thư viện ngoài: state ở đây nhỏ, và những
 * thứ nhạy cảm (MasterKey) phải nằm gọn một chỗ để khoá phiên xoá được dứt điểm.
 */

export type Phase =
  | 'boot' // đang khởi động, chưa biết đi đâu
  | 'connect' // màn hình kết nối Google Drive
  | 'setup' // lần đầu: đặt PIN + passphrase + hint
  | 'pin' // nhập PIN toàn cục
  | 'migrate' // hỏi import note local cũ
  | 'ready' // vào explorer

export type SyncState = 'idle' | 'saving' | 'offline' | 'error'

export interface AppState {
  phase: Phase
  manifest: Manifest
  settings: Settings | null
  /** Đã nhập đúng PIN trong phiên này */
  pinVerified: boolean
  /**
   * PIN của phiên, giữ trong RAM để bọc/mở hint mà không phải hỏi lại liên tục.
   *
   * Chấp nhận được vì PIN không bảo vệ dữ liệu — nó là cổng giao diện. Giữ nó ở
   * đây loại bỏ chuỗi hộp thoại chồng nhau mỗi lần tạo Két sắt. Việc XEM hint vẫn
   * bắt nhập lại PIN, vì đó là hành động tiết lộ chứ không phải hành động thường.
   */
  sessionPin: string | null
  /**
   * Khoá của các Két sắt đã mở trong phiên, theo id thư mục gốc của từng két.
   *
   * Mỗi Két sắt có passphrase riêng nên không có "MasterKey toàn cục": mở được két
   * này không có nghĩa là đọc được két kia.
   */
  vaultKeys: Record<string, CryptoKey>
  /** Cờ con mắt: có hiện Két sắt trong giao diện không */
  showEncrypted: boolean
  /** Tên/loại đã giải mã của node trong Két sắt — chỉ có khi masterKey đang mở */
  metaCache: Record<string, { name: string; noteType?: string }>
  /** Thư mục đang mở ở khung trung tâm */
  currentFolderId: string
  /**
   * Các thư mục đang bung trong cây sidebar.
   *
   * Nằm ở store chứ không phải state cục bộ của FolderTree: sau khi tạo thư mục
   * mới, App phải bung cây tới đúng chỗ vừa tạo — cây tự giữ state thì không ai
   * ngoài nó chạm vào được.
   */
  expandedFolders: string[]
  /** File đang mở, null = đang xem thư mục */
  openFileId: string | null
  /**
   * Dòng đang nhận phím trong cây sidebar.
   *
   * Nằm ở store chứ không phải state cục bộ của FolderTree vì sau khi tạo mục mới,
   * App phải đưa con trỏ tới đúng mục vừa tạo — cây tự giữ state thì không ai ngoài
   * nó chạm vào được. Cố tình TÁCH khỏi `currentFolderId`/`openFileId`: đi bằng mũi
   * tên qua một file không được phép mở file đó ra.
   */
  focusedNodeId: string | null
  /**
   * Bộ đếm "hãy trả con trỏ bàn phím về cây". Tăng lên là một yêu cầu, không phải
   * một trạng thái — đóng hộp thoại xong phải focus lại DOM thì mũi tên mới chạy,
   * mà cùng một nodeId thì không có gì để React nhận ra là có thay đổi.
   */
  treeFocusNonce: number
  syncState: SyncState
  lastError: string | null
}

let state: AppState = {
  phase: 'boot',
  manifest: emptyManifest(),
  settings: null,
  pinVerified: false,
  sessionPin: null,
  vaultKeys: {},
  showEncrypted: false,
  metaCache: {},
  currentFolderId: 'root',
  expandedFolders: ['root'],
  openFileId: null,
  focusedNodeId: null,
  treeFocusNonce: 0,
  syncState: 'idle',
  lastError: null,
}

const listeners = new Set<() => void>()

export function getState(): AppState {
  return state
}

export function setState(patch: Partial<AppState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useAppState(): AppState {
  return useSyncExternalStore(subscribe, getState, getState)
}

/**
 * Khoá màn hình — CHỈ che màn hình làm việc lại, không đụng vào gì khác.
 *
 * Két đang mở vẫn mở, tên đã giải mã vẫn còn, file đang xem vẫn nguyên chỗ. Nhập
 * PIN xong là trở lại đúng như trước, không phải gõ lại passphrase của từng két.
 *
 * Đây CÓ CHỦ ĐÍCH không phải một ranh giới bảo mật: dữ liệu đã giải mã vẫn nằm
 * trong RAM của tab. Ai muốn thực sự đóng lại thì dùng "Ngắt kết nối" — nó bỏ
 * token và xoá phiên. Làm khoá màn hình mạnh hơn thế chỉ khiến người dùng phải gõ
 * lại passphrase mỗi lần rời bàn năm phút, và họ sẽ ngừng dùng nó.
 */
export function lockScreen() {
  setState({ phase: 'pin', pinVerified: false })
}

/**
 * Đưa con trỏ bàn phím của cây tới một node và trả DOM focus về cây.
 *
 * Bỏ trống `id` = giữ nguyên chỗ đang đứng, chỉ đòi lại focus (dùng khi đóng hộp
 * thoại: người dùng muốn tiếp tục đi bằng mũi tên từ đúng chỗ họ vừa rời đi).
 */
export function focusTreeNode(id?: string) {
  const { focusedNodeId, treeFocusNonce } = getState()
  setState({
    focusedNodeId: id ?? focusedNodeId,
    treeFocusNonce: treeFocusNonce + 1,
  })
}

/** Bung cây tới một node — gồm chính nó và toàn bộ tổ tiên */
export function expandTo(nodeId: string) {
  const { manifest, expandedFolders } = getState()
  const next = new Set(expandedFolders)
  next.add(nodeId)
  let cur = manifest.nodes[nodeId]
  const seen = new Set<string>()
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id)
    if (cur.parentId) next.add(cur.parentId)
    cur = cur.parentId ? manifest.nodes[cur.parentId] : undefined!
  }
  setState({ expandedFolders: [...next] })
}

/** Đóng mọi Két sắt đang mở — quên hết khoá và tên đã giải mã */
export function closeAllVaults() {
  setState({ vaultKeys: {}, metaCache: {}, openFileId: null })
}

/** Đóng lại một Két sắt cụ thể mà không khoá cả phiên */
export function lockVault(vaultRootId: string) {
  const { vaultKeys, metaCache, manifest } = getState()
  const nextKeys = { ...vaultKeys }
  delete nextKeys[vaultRootId]

  // Quên luôn tên đã giải mã của két đó, nếu không nó vẫn hiện trên màn hình
  const nextMeta = { ...metaCache }
  for (const node of Object.values(manifest.nodes)) {
    if (node.meta && vaultRootIdOf(manifest.nodes, node.parentId ?? node.id) === vaultRootId) {
      delete nextMeta[node.id]
    }
  }
  // File đang mở có thể thuộc két vừa đóng — đóng nó lại thay vì để editor hiện
  // nội dung đã giải mã của một két mà người dùng vừa bảo là hãy khoá
  setState({ vaultKeys: nextKeys, metaCache: nextMeta, openFileId: null })
}

/**
 * Két sắt gốc chứa node này (hoặc chính nó). Khai báo ở đây thay vì manifest.ts
 * để store không phải import ngược lại manifest.
 */
function vaultRootIdOf(
  nodes: Record<string, { id: string; parentId: string | null; vault?: unknown }>,
  id: string,
): string | null {
  let cur = nodes[id]
  const seen = new Set<string>()
  while (cur && !seen.has(cur.id)) {
    if (cur.vault) return cur.id
    seen.add(cur.id)
    cur = cur.parentId ? nodes[cur.parentId] : undefined!
  }
  return null
}
