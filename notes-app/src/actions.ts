/**
 * Thao tác ở tầng giao diện — ghép repo (thuần dữ liệu) với gate (hỏi PIN/passphrase).
 *
 * Tách riêng khỏi repo.ts để repo không phải import gate: gate đã import repo rồi,
 * đặt chiều ngược lại vào đó sẽ tạo vòng phụ thuộc.
 */
import { getState, setState } from './store'
import { saveSettings } from './crypto/settings'
import { isInVault, isDescendant, isEncrypted } from './drive/manifest'
import { moveNode } from './repo'
import { requireVaultKey, confirmDialog } from './gate'

/**
 * Báo cho người dùng biết luật chơi ngay sau khi tạo Két sắt đầu tiên trong phiên.
 *
 * Két vừa tạo đang MỞ, nên rất dễ tưởng nhầm rằng nó sẽ mở như vậy mãi. Nói rõ ở
 * đúng lúc này — lúc họ vừa đặt passphrase và còn nhớ — thay vì để họ tự phát hiện
 * ở lần đăng nhập sau khi két đã biến mất khỏi màn hình.
 */
const HIDE_VAULT_NOTICE = 'hideVaultNotice'

export async function announceNewVault(): Promise<void> {
  const settings = getState().settings
  if (settings?.advanced?.[HIDE_VAULT_NOTICE]) return

  let dontShow = false
  await confirmDialog(
    'Đã tạo và mở Két sắt',
    'Mặc định khi đăng nhập, TẤT CẢ các Két sắt đều đóng và không hiện ra. Muốn thấy lại chúng, hãy bật ở menu ⚙ góc trên bên phải màn hình.',
    {
      confirmLabel: 'Đã hiểu',
      hideCancel: true,
      checkboxLabel: 'Không hiển thị lần sau',
      onCheck: (checked) => {
        dontShow = checked
      },
    },
  )
  if (!dontShow || !settings) return

  // Lưu lên Drive chứ không localStorage: đây là tuỳ chọn của tài khoản, đổi máy
  // mà thông báo hiện lại thì coi như ô tích không có tác dụng
  const updated = { ...settings, advanced: { ...settings.advanced, [HIDE_VAULT_NOTICE]: true } }
  setState({ settings: updated })
  await saveSettings(updated)
}

/**
 * Di chuyển node, xử lý cả trường hợp vượt ranh giới Két sắt.
 *
 * Kéo ra khỏi Két sắt là thao tác làm YẾU bảo mật đi — nội dung sẽ nằm dạng thường
 * trên Drive — nên phải hỏi rõ, không im lặng làm theo. Kéo vào trong thì chỉ báo,
 * vì nó chỉ làm chặt hơn.
 */
export async function moveNodeWithGate(
  draggedId: string,
  targetFolderId: string,
  /**
   * Vị trí trong danh sách con của cha mới. Bỏ trống = nối vào cuối (thả thẳng lên
   * một node = "cho vào trong node đó"); có giá trị = thả vào khe giữa hai node.
   */
  index?: number,
): Promise<void> {
  const m = getState().manifest
  const node = m.nodes[draggedId]
  const target = m.nodes[targetFolderId]
  if (!node || !target || draggedId === targetFolderId) return
  // Cùng cha: chỉ là đổi chỗ, không có ranh giới két nào bị vượt qua
  if (node.parentId === targetFolderId) {
    if (index !== undefined) await moveNode(draggedId, targetFolderId, index)
    return
  }
  // Kéo thư mục vào chính hậu duệ của nó sẽ cắt lìa cả nhánh khỏi cây
  if (isDescendant(m, targetFolderId, draggedId)) return

  // Node tự nó là Két sắt thì nội dung giữ nguyên khoá dù chuyển đi đâu
  const wasEncrypted = isEncrypted(m, draggedId) && !node.vault
  const willBeEncrypted = isInVault(m, targetFolderId) && !node.vault

  if (wasEncrypted !== willBeEncrypted) {
    // Cần khoá của CẢ HAI két liên quan: két nguồn để đọc, két đích để ghi
    if (wasEncrypted && !(await requireVaultKey(draggedId, 'Cần passphrase của két nguồn'))) return
    if (
      willBeEncrypted &&
      !(await requireVaultKey(targetFolderId, 'Cần passphrase của két đích'))
    ) {
      return
    }

    if (wasEncrypted && !willBeEncrypted) {
      const ok = await confirmDialog(
        'Chuyển ra khỏi Két sắt?',
        'Nội dung sẽ được giải mã và nằm dạng thường trên Google Drive — ai truy cập được Drive của bạn đều đọc được.',
        { danger: true, confirmLabel: 'Chuyển ra' },
      )
      if (!ok) return
    }
  }

  await moveNode(draggedId, targetFolderId, index)
}
