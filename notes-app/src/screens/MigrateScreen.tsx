import { useEffect, useState } from 'react'
import { legacyNotes, db, type LegacyNote } from '../db'
import { migrateLegacyNotes } from '../repo'

/**
 * Note còn lại từ thời app chỉ lưu trong Chrome. Hỏi trước khi đụng vào — và dù
 * chọn gì cũng KHÔNG xoá bản local, để người dùng còn đường quay lại nếu có sự cố.
 */
export function MigrateScreen({ onDone }: { onDone: () => void }) {
  const [notes, setNotes] = useState<LegacyNote[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    void legacyNotes().then(setNotes)
  }, [])

  if (!notes) return null

  const doImport = async () => {
    setBusy(true)
    try {
      await migrateLegacyNotes(notes)
      // Đánh dấu đã import thay vì xoá — bản local vẫn còn nguyên phòng khi cần
      localStorage.setItem('polynote:migrated', String(Date.now()))
      onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  const skip = async () => {
    localStorage.setItem('polynote:migrated', 'skipped')
    await db.notes.count() // giữ nguyên dữ liệu, chỉ ghi nhận lựa chọn
    onDone()
  }

  return (
    <div className="screen screen-center">
      <div className="screen-card">
        <h1>Tìm thấy {notes.length} ghi chú trên máy</h1>
        <p className="screen-lead">
          Đây là ghi chú từ phiên bản cũ, lưu trong trình duyệt. Bạn có muốn tải chúng lên Google
          Drive không?
        </p>
        <ul className="migrate-list">
          {notes.slice(0, 8).map((n) => (
            <li key={n.id}>{n.title || 'Không tiêu đề'}</li>
          ))}
          {notes.length > 8 && <li className="muted">…và {notes.length - 8} ghi chú khác</li>}
        </ul>
        <p className="setup-note">
          Chúng sẽ nằm trong thư mục «Đã nhập» ở dạng thư mục thường (không mã hoá). Bản trên máy
          vẫn được giữ nguyên.
        </p>
        {error && <p className="modal-error">{error}</p>}
        <button className="btn btn-primary btn-lg" disabled={busy} onClick={() => void doImport()}>
          {busy ? 'Đang tải lên…' : 'Tải lên Drive'}
        </button>
        <div className="screen-links">
          <button className="btn btn-link" disabled={busy} onClick={() => void skip()}>
            Bỏ qua, bắt đầu sạch
          </button>
        </div>
      </div>
    </div>
  )
}
