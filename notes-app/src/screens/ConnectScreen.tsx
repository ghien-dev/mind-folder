import { useState } from 'react'
import { requestToken } from '../drive/auth'
import { initFromDrive } from '../repo'
import { loadSettings } from '../crypto/settings'
import { setState } from '../store'
import { saveSession } from '../session'
import { VaultIcon } from '../explorer/VaultIcon'

/**
 * Màn hình đầu tiên, luôn luôn — không có đường tắt vào thẳng dữ liệu.
 * Toàn bộ đọc/ghi đi trực tiếp vào Google Drive nên không kết nối là không có gì để hiện.
 */
export function ConnectScreen() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const connect = async () => {
    setBusy(true)
    setError('')
    try {
      await requestToken()
      const hasData = await initFromDrive()
      const settings = hasData ? await loadSettings() : null

      saveSession({ connected: true, screenLocked: false })
      if (!hasData || !settings) {
        setState({ phase: 'setup' })
        return
      }
      setState({ settings, phase: 'pin' })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="screen screen-center">
      <div className="screen-card">
        <div className="screen-logo">
          <VaultIcon size={64} />
        </div>
        <h1>PolyNote</h1>
        <p className="screen-lead">
          Ghi chú của bạn được lưu trực tiếp vào Google Drive, trong vùng ứng dụng ẩn mà chỉ app này
          truy cập được.
        </p>
        <ul className="screen-points">
          <li>App chỉ xin quyền <code>drive.appdata</code> — không đọc được bất kỳ file nào khác trên Drive của bạn.</li>
          <li>Két sắt được mã hoá AES-GCM 256 ngay trên máy trước khi rời khỏi thiết bị.</li>
          <li>Passphrase không bao giờ được gửi đi đâu cả.</li>
        </ul>
        {error && <p className="modal-error">{error}</p>}
        <button className="btn btn-primary btn-lg" disabled={busy} onClick={() => void connect()}>
          {busy ? 'Đang kết nối…' : 'Kết nối Google Drive'}
        </button>
      </div>
    </div>
  )
}
