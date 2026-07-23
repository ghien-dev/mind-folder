import { useState } from 'react'
import { useAppState, setState, lockScreen, lockVault, closeAllVaults } from '../store'
import { contentVaultOf } from '../drive/manifest'
import { requirePin, confirmDialog, choiceDialog, closeAllGates } from '../gate'
import { saveSettings } from '../crypto/settings'
import { decryptAllMeta } from '../repo'
import { flushAll } from '../drive/sync'
import { forgetToken } from '../drive/auth'
import { saveSession, clearSession } from '../session'
import { displayName } from '../crypto/node'
import { VaultIcon } from './VaultIcon'
import { LockButton } from './LockButton'
import { SyncStatus } from './SyncStatus'

/**
 * Thanh công cụ cố định, nằm NGAY TRÊN breadcrumb. Gom mọi thao tác cấp phiên vào
 * một hàng icon-có-nhãn thay vì rải rác quanh màn hình (nút nổi góc dưới, menu bánh
 * răng góc trên). Năm việc, theo đúng thứ tự người dùng nghĩ tới:
 *
 *  Nhóm 1 (theo mục đang chọn) — Đặt/Đổi mật khẩu; Đóng két khi đang ở trong một
 *  két đang mở.
 *  Nhóm 2 (toàn cục) — Đóng két (đóng tất cả) khi đứng ngoài; Hiện/Ẩn két; Khoá màn
 *  hình; Ngắt kết nối.
 *
 * Mở một két KHÔNG nằm ở đây: nó xảy ra khi bấm vào chính cái két trong cây, rồi
 * bấm biểu tượng giữa màn hình khoá. Một nút "mở két" trên thanh công cụ sẽ là lối
 * thứ hai làm cùng một việc, đặt xa chỗ người dùng đang nhìn.
 */
export function MainToolbar({ onOpenSidebar }: { onOpenSidebar: () => void }) {
  const state = useAppState()
  const [busy, setBusy] = useState(false)

  // File và thư mục cư xử như nhau: mục "đang chọn" là file đang mở, nếu không thì
  // thư mục đang đứng. Cả nút Khoá lẫn nút Mở/Đóng két đều thao tác trên mục này.
  const activeId = state.openFileId ?? state.currentFolderId

  const currentVault = contentVaultOf(state.manifest, activeId)
  const vaultOpen = !!currentVault && !!state.vaultKeys[currentVault]
  const openIds = Object.keys(state.vaultKeys)
  const currentNode = currentVault ? state.manifest.nodes[currentVault] : null
  const currentName = currentNode ? displayName(currentNode, state.metaCache[currentVault!]) : ''

  /**
   * Nút Đóng Két đứng ở nhóm nào — hoặc không đứng đâu cả.
   *
   * Không có két nào đang mở thì nút này không đóng được gì: một nút luôn hiện mà
   * đa số thời gian bấm vào chẳng xảy ra chuyện gì sẽ dạy người dùng bỏ qua nó.
   * Đang đứng TRONG một két đang mở thì nó là thao tác lên mục hiện tại (nhóm 1);
   * đứng ở thư mục thường thì việc duy nhất còn nghĩa là đóng hết (nhóm 2).
   */
  const closeSlot: 'group1' | 'group2' | null =
    openIds.length === 0 ? null : vaultOpen ? 'group1' : 'group2'

  /** Đóng két đang đứng trong, hoặc đóng tất cả */
  const handleCloseVault = async () => {
    if (vaultOpen && currentVault) {
      if (openIds.length > 1) {
        const pick = await choiceDialog(
          'Đóng Két sắt',
          `Bạn đang ở trong «${currentName}». Có ${openIds.length} két đang mở.`,
          [
            { value: 'current', label: `Chỉ đóng «${currentName}»`, desc: 'Các két khác vẫn mở' },
            {
              value: 'all',
              label: `Đóng tất cả ${openIds.length} két`,
              desc: 'Mọi két sẽ cần nhập lại passphrase',
            },
          ],
        )
        if (pick === 'current') lockVault(currentVault)
        else if (pick === 'all') closeAllVaults()
      } else {
        const ok = await confirmDialog(
          `Đóng «${currentName}»?`,
          'Két sẽ cần nhập lại passphrase để mở. Thay đổi chưa lưu vẫn được đẩy lên Drive.',
          { confirmLabel: 'Đóng két' },
        )
        if (ok) lockVault(currentVault)
      }
      return
    }

    const ok = await confirmDialog(
      'Đóng tất cả Két sắt đang mở?',
      `Có ${openIds.length} két đang mở. Sau khi đóng, mỗi két sẽ cần nhập lại passphrase riêng của nó.`,
      { confirmLabel: 'Đóng tất cả' },
    )
    if (ok) closeAllVaults()
  }

  const closeVaultButton = (
    <button
      className="tool-item is-vault"
      title={
        vaultOpen
          ? `Đóng Két sắt «${currentName}»`
          : `Đóng tất cả ${openIds.length} Két sắt đang mở`
      }
      onClick={() => void handleCloseVault()}
    >
      <VaultIcon size={20} open />
      <span className="tool-item-label">Đóng két</span>
      {openIds.length > 1 && <span className="tool-item-count">{openIds.length}</span>}
    </button>
  )

  /**
   * Con mắt: PIN chỉ hỏi khi HIỆN, không hỏi khi ẩn. Hiện là thao tác tiết lộ —
   * cho biết những két nào tồn tại; ẩn thì chỉ làm màn hình kín đáo hơn.
   */
  const toggleEye = async () => {
    if (busy) return
    setBusy(true)
    try {
      if (!state.showEncrypted && !(await requirePin('Xác nhận để hiện toàn bộ Két sắt'))) return
      const next = !state.showEncrypted
      setState({ showEncrypted: next })
      if (next) await decryptAllMeta()
      if (state.settings) {
        const updated = { ...state.settings, showEncrypted: next }
        setState({ settings: updated })
        await saveSettings(updated)
      }
    } finally {
      setBusy(false)
    }
  }

  /** Khoá màn hình: chỉ che lại. Két đang mở vẫn mở — nhập PIN là trở lại như cũ. */
  const handleLockScreen = async () => {
    await flushAll()
    closeAllGates()
    saveSession({
      connected: true,
      currentFolderId: state.currentFolderId,
      openFileId: state.openFileId,
      screenLocked: true,
    })
    lockScreen()
  }

  /** Ngắt kết nối: bỏ token và quên phiên — lần vào sau phải cấp quyền lại từ đầu */
  const disconnect = async () => {
    const ok = await confirmDialog(
      'Ngắt kết nối Google Drive?',
      'Phiên sẽ bị xoá hẳn. Lần vào sau bạn phải kết nối và cấp quyền lại từ đầu. Dữ liệu trên Drive không bị ảnh hưởng.',
      { danger: true, confirmLabel: 'Ngắt kết nối' },
    )
    if (!ok) return
    await flushAll()
    closeAllGates()
    forgetToken()
    clearSession()
    setState({
      phase: 'connect',
      pinVerified: false,
      sessionPin: null,
      vaultKeys: {},
      metaCache: {},
      settings: null,
      openFileId: null,
      currentFolderId: 'root',
    })
  }

  return (
    <div className="main-toolbar">
      {/* Sidebar bị thu lại (màn hẹp) thì nút mở nó nằm đúng góc trên bên trái */}
      <button
        className="toolbar-btn sidebar-toggle"
        title="Hiện danh sách thư mục"
        onClick={onOpenSidebar}
      >
        ☰
      </button>

      <span className="spacer" />

      {/* Nhóm 1 — thao tác lên MỤC ĐANG CHỌN */}
      <div className="tool-group">
        <LockButton nodeId={activeId} />
        {closeSlot === 'group1' && closeVaultButton}
      </div>

      {/*
       * Vạch ngăn hai nhóm. Bên trái đổi theo chỗ đang đứng, bên phải thì không —
       * trộn chung một hàng sẽ khiến "Ngắt kết nối" trông như cũng chỉ tác động lên
       * thư mục hiện tại.
       */}
      <span className="tool-divider" aria-hidden="true" />

      {/* Nhóm 2 — thao tác TOÀN CỤC, không phụ thuộc đang đứng ở đâu */}
      <div className="tool-group">
        {closeSlot === 'group2' && closeVaultButton}

        <button
          className="tool-item"
          title={
            state.showEncrypted
              ? 'Ẩn toàn bộ Két sắt khỏi màn hình'
              : 'Hiện toàn bộ Két sắt (cần mã PIN; vẫn phải có passphrase mới mở được nội dung)'
          }
          disabled={busy}
          onClick={() => void toggleEye()}
        >
          {state.showEncrypted ? <EyeOffIcon /> : <EyeIcon />}
          <span className="tool-item-label">{state.showEncrypted ? 'Ẩn két' : 'Hiện két'}</span>
        </button>

        <button
          className="tool-item"
          title="Che tạm màn hình, két vẫn mở — nhập PIN là trở lại đúng chỗ cũ"
          onClick={() => void handleLockScreen()}
        >
          <LockScreenIcon />
          <span className="tool-item-label">Khoá Màn Hình</span>
        </button>

        <button
          className="tool-item danger"
          title="Xoá phiên hẳn — lần vào sau phải kết nối và cấp quyền lại từ đầu"
          onClick={() => void disconnect()}
        >
          <PowerIcon />
          <span className="tool-item-label">Ngắt Kết Nối</span>
        </button>
      </div>

      {/* Trạng thái đồng bộ ở sát mép phải. Tách bằng khoảng trắng chứ KHÔNG bằng
          một vạch nữa: chỉ có đúng một vạch trên thanh này, và nó có nhiệm vụ đánh
          dấu ranh giới hai nhóm nút — thêm vạch thứ hai là làm loãng mất nghĩa đó. */}
      <SyncStatus />
    </div>
  )
}

function EyeIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  )
}

function EyeOffIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 5.5C2.9 6.9 2.5 8.5 2.5 12S6 18.5 12 18.5c1.6 0 3-.3 4.2-.8M8.5 6.1C9.6 5.7 10.7 5.5 12 5.5c6 0 9.5 6.5 9.5 6.5s-.9 1.6-2.5 3.2"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="3.5" y1="3.5" x2="20.5" y2="20.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

function LockScreenIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="5" y="10.5" width="14" height="9.5" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="12" cy="15" r="1.4" fill="currentColor" />
    </svg>
  )
}

function PowerIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3.5v7.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path
        d="M7.3 6.6a7 7 0 1 0 9.4 0"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  )
}
