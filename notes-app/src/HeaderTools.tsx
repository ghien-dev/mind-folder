import { useState } from 'react'
import { useAppState, setState, lockScreen } from './store'
import { requirePin, confirmDialog, closeAllGates } from './gate'
import { saveSettings } from './crypto/settings'
import { decryptAllMeta } from './repo'
import { flushAll } from './drive/sync'
import { forgetToken } from './drive/auth'
import { saveSession, clearSession } from './session'
import { CloseVaultButton } from './explorer/CloseVaultButton'
import { VaultIcon } from './explorer/VaultIcon'

/** Bánh răng — lối vào các tuỳ chọn nâng cao */
function GearIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M12 2.5v2.6M12 18.9v2.6M21.5 12h-2.6M5.1 12H2.5M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8M18.7 18.7l-1.8-1.8M7.1 7.1L5.3 5.3"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  )
}

/**
 * Dãy công cụ ở góc phải header — Đóng Két đứng cạnh nút tuỳ chọn, để sau này
 * thêm công cụ khác vào cùng một hàng thay vì rải rác quanh màn hình.
 */
export function HeaderTools() {
  const state = useAppState()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  /**
   * Bật/tắt hiện Két sắt. PIN chỉ hỏi khi HIỆN, không hỏi khi ẩn.
   *
   * Hiện là thao tác tiết lộ — nó cho biết những két nào tồn tại. Ẩn thì ngược lại,
   * nó chỉ làm màn hình kín đáo hơn; bắt gõ PIN để được an toàn hơn là đặt một cái
   * giá lên đúng hành vi mình muốn khuyến khích.
   */
  const toggleEye = async () => {
    if (busy) return
    setBusy(true)
    try {
      if (!state.showEncrypted && !(await requirePin('Xác nhận để hiện các Két sắt'))) return

      // Không đòi passphrase ở đây: hiện Két sắt chỉ để BIẾT nó tồn tại. Két nào
      // chưa mở vẫn là ••• cho tới khi người dùng bấm vào và nhập passphrase của nó.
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
      setOpen(false)
    }
  }

  /**
   * Khoá màn hình: chỉ che màn hình lại. Két đang mở vẫn mở, file đang xem vẫn
   * nguyên chỗ — nhập PIN là trở lại đúng như cũ. Muốn thực sự đóng thì dùng
   * "Ngắt kết nối".
   */
  const handleLockScreen = async () => {
    setOpen(false)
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
    setOpen(false)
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

  const syncLabel = {
    idle: 'Đã đồng bộ',
    saving: 'Đang lưu…',
    offline: 'Ngoại tuyến — sẽ lưu khi có mạng',
    error: 'Lỗi đồng bộ',
  }[state.syncState]

  return (
    <div className="header-tools">
      <CloseVaultButton />

      <button
        className={`tool-btn sync-${state.syncState}`}
        title="Tuỳ chọn"
        onClick={() => setOpen((v) => !v)}
      >
        <GearIcon />
        {/* Chấm trạng thái đồng bộ tách khỏi icon: bánh răng nói "đây là tuỳ chọn",
            màu sắc nói "đang lưu / lỗi" — gộp hai nghĩa vào một hình thì mất cả hai */}
        <span className="tool-badge" />
      </button>

      {open && (
        <>
          <div className="menu-overlay" onClick={() => setOpen(false)} />
          <div className="floating-menu">
            <button className="floating-item" disabled={busy} onClick={() => void toggleEye()}>
              <span className="floating-icon">{state.showEncrypted ? '👁' : '🙈'}</span>
              <span>
                <span className="floating-name">
                  {state.showEncrypted ? 'Ẩn các Két sắt' : 'Hiện các Két sắt'}
                </span>
                <span className="floating-desc">Cần mã PIN toàn cục</span>
              </span>
            </button>

            <div className="floating-sep" />

            <div className="floating-status">
              <span className={`status-dot status-${state.syncState}`} />
              {syncLabel}
              {state.lastError && <div className="status-error">{state.lastError}</div>}
            </div>

            <div className="floating-sep" />

            <button className="floating-item" onClick={() => void handleLockScreen()}>
              <span className="floating-icon">
                <VaultIcon size={18} />
              </span>
              <span>
                <span className="floating-name">Khoá màn hình</span>
                <span className="floating-desc">Che màn hình tạm thời, két vẫn mở</span>
              </span>
            </button>

            <button className="floating-item danger" onClick={() => void disconnect()}>
              <span className="floating-icon">⏻</span>
              <span>
                <span className="floating-name">Ngắt kết nối</span>
                <span className="floating-desc">Xoá phiên, lần sau phải cấp quyền lại</span>
              </span>
            </button>
          </div>
        </>
      )}
    </div>
  )
}
