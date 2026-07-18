/**
 * Cổng xác thực dùng chung — hỏi PIN / passphrase / xác nhận từ bất kỳ đâu.
 *
 * Viết dạng promise (`await requirePin(...)`) thay vì rải state hộp thoại khắp nơi:
 * mỗi thao tác nhạy cảm đọc thành một dòng thẳng, khó bỏ sót bước xác thực.
 *
 * File này KHÔNG chứa component — phần giao diện nằm ở GateHost.tsx. Trộn hàm
 * thường với component trong cùng một file làm Fast Refresh phải reload cả trang.
 */
import { getState } from './store'
import { contentVaultOf } from './drive/manifest'

export type GateRequest = { id: number } & (
  | { kind: 'pin'; reason: string; resolve: (pin: string | null) => void }
  | { kind: 'passphrase'; reason: string; vaultRootId: string; resolve: (ok: boolean) => void }
  | {
      kind: 'confirm'
      title: string
      body: string
      danger?: boolean
      confirmLabel?: string
      /** Bỏ nút Huỷ — dùng cho thông báo chỉ có một lối ra: đọc rồi đóng */
      hideCancel?: boolean
      /** Có nhãn = hiện ô tích; trạng thái trả về qua onCheck khi người dùng đóng */
      checkboxLabel?: string
      onCheck?: (checked: boolean) => void
      resolve: (ok: boolean) => void
    }
  | {
      kind: 'choice'
      title: string
      body: string
      options: { value: string; label: string; desc?: string }[]
      resolve: (value: string | null) => void
    }
)

/**
 * NGĂN XẾP, không phải một ô đơn.
 *
 * Một hộp thoại có thể mở hộp thoại khác: đang nhập passphrase thì bấm "Xem gợi ý"
 * → cần hỏi PIN. Nếu chỉ giữ một ô thì hộp thoại PIN ghi đè lên hộp passphrase, và
 * lúc đóng PIN xong thì mất luôn cả hai — người dùng thấy màn hình trống trơn.
 */
let stack: GateRequest[] = []
const listeners = new Set<() => void>()

export function subscribeGate(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Trả về CẢ ngăn xếp, không chỉ đỉnh.
 *
 * GateHost vẽ hết: hộp thoại nằm dưới phải tiếp tục tồn tại trong cây React, nếu
 * không React unmount nó và state cục bộ (passphrase đang gõ dở, hint vừa xem)
 * biến mất khi hộp thoại trên đóng lại.
 */
export const gateSnapshot = () => stack

function notify() {
  listeners.forEach((l) => l())
}

let nextId = 1

/** Omit thường sẽ làm sập union thành giao của các nhánh — bản này giữ từng nhánh */
type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never

function push(req: WithoutId<GateRequest>) {
  stack = [...stack, { ...req, id: nextId++ } as GateRequest]
  notify()
}

/** Đóng hộp thoại trên cùng, để lộ lại hộp thoại nằm dưới nếu có */
export function closeGate() {
  stack = stack.slice(0, -1)
  notify()
}

/** Đóng sạch mọi hộp thoại — dùng khi khoá màn hình hoặc ngắt kết nối */
export function closeAllGates() {
  for (const req of stack) {
    // Trả lời "huỷ" cho mọi promise đang chờ, nếu không chúng treo vĩnh viễn
    if (req.kind === 'pin') req.resolve(null)
    else if (req.kind === 'choice') req.resolve(null)
    else req.resolve(false)
  }
  stack = []
  notify()
}

/** Trả về PIN đã xác thực, hoặc null nếu người dùng huỷ */
export function requirePin(reason: string): Promise<string | null> {
  return new Promise((resolve) => push({ kind: 'pin', reason, resolve }))
}

/**
 * Đảm bảo khoá của Két sắt chứa `nodeId` có trong RAM. Két đã mở trong phiên thì
 * trả về ngay — bắt gõ lại passphrase cho từng file sẽ khiến người dùng chọn
 * passphrase ngắn.
 *
 * Trả về true khi node không nằm trong két nào: không có gì phải mở khoá.
 */
export function requireVaultKey(nodeId: string | null, reason: string): Promise<boolean> {
  const state = getState()
  const rootId = contentVaultOf(state.manifest, nodeId)
  if (!rootId) return Promise.resolve(true)
  if (state.vaultKeys[rootId]) return Promise.resolve(true)
  return new Promise((resolve) => push({ kind: 'passphrase', reason, vaultRootId: rootId, resolve }))
}

/**
 * Hỏi một lựa chọn trong nhiều phương án. Trả về null nếu người dùng huỷ.
 * Dùng khi câu hỏi không phải có/không — ép nó thành hai lần confirm liên tiếp
 * sẽ khiến người dùng phải đoán câu thứ hai hỏi gì.
 */
export function choiceDialog(
  title: string,
  body: string,
  options: { value: string; label: string; desc?: string }[],
): Promise<string | null> {
  return new Promise((resolve) => push({ kind: 'choice', title, body, options, resolve }))
}

export function confirmDialog(
  title: string,
  body: string,
  opts: {
    danger?: boolean
    confirmLabel?: string
    hideCancel?: boolean
    checkboxLabel?: string
    onCheck?: (checked: boolean) => void
  } = {},
): Promise<boolean> {
  return new Promise((resolve) => push({ kind: 'confirm', title, body, ...opts, resolve }))
}
