/**
 * Ghi nhớ phiên qua các lần tải lại trang.
 *
 * Chỉ lưu những thứ KHÔNG nhạy cảm: đã từng kết nối Drive chưa, đang đứng ở thư
 * mục nào, đang mở file nào. Không lưu token, không lưu PIN, không lưu khoá két —
 * những thứ đó chỉ sống trong RAM và mất khi đóng tab, đúng như mong muốn.
 */
const KEY = 'polynote:session'

export interface SavedSession {
  /** Đã kết nối Drive và thiết lập xong — dùng để bỏ qua màn hình kết nối khi F5 */
  connected: boolean
  currentFolderId: string
  openFileId: string | null
  /** Người dùng đã bấm "Khoá màn hình" — lần vào sau phải nhập PIN trước khi thấy gì */
  screenLocked: boolean
}

export function loadSession(): SavedSession | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const data = JSON.parse(raw) as SavedSession
    if (typeof data.connected !== 'boolean') return null
    return data
  } catch {
    return null
  }
}

export function saveSession(patch: Partial<SavedSession>) {
  const current = loadSession() ?? {
    connected: false,
    currentFolderId: 'root',
    openFileId: null,
    screenLocked: false,
  }
  localStorage.setItem(KEY, JSON.stringify({ ...current, ...patch }))
}

/** Ngắt kết nối hẳn — lần vào sau phải bấm kết nối và cấp quyền lại */
export function clearSession() {
  localStorage.removeItem(KEY)
}
