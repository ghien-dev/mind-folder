import { useState } from 'react'
import { validatePassphrase, validateHint, MIN_PASSPHRASE_LEN } from '../crypto/keyring'
import { VaultIcon } from './VaultIcon'

export interface VaultCredentials {
  passphrase: string
  hint: string
}

/**
 * Đặt passphrase + hint cho một Két sắt.
 *
 * Dùng chung cho cả hai đường tạo két (tạo thư mục mới kiểu Két sắt, và biến thư
 * mục thường có sẵn thành Két sắt) — cảnh báo về việc không khôi phục được phải
 * giống hệt nhau ở cả hai chỗ, nên nó chỉ được viết một lần.
 */
export function VaultSecretDialog({
  vaultName,
  onCancel,
  onSubmit,
  embedded = false,
}: {
  vaultName: string
  onCancel: () => void
  onSubmit: (creds: VaultCredentials) => void
  /** true = đang nằm trong một modal khác, không tự vẽ lớp phủ */
  embedded?: boolean
}) {
  const [pass, setPass] = useState('')
  const [pass2, setPass2] = useState('')
  const [hint, setHint] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')

  const submit = () => {
    setError('')
    const problem =
      validatePassphrase(pass) ??
      (pass !== pass2 ? 'Hai lần nhập passphrase không khớp' : null) ??
      validateHint(hint, pass)
    if (problem) {
      setError(problem)
      return
    }
    onSubmit({ passphrase: pass, hint: hint.trim() })
  }

  const body = (
    <>
      <h2 className="modal-title">
        <VaultIcon size={22} />
        Passphrase cho «{vaultName}»
      </h2>
      <p className="modal-sub">
        Két sắt này có passphrase riêng. Mở được két khác không giúp mở được két này.
      </p>

      <div className="pin-field">
        <input
          className="modal-input"
          type={show ? 'text' : 'password'}
          autoFocus
          placeholder={`Passphrase (ít nhất ${MIN_PASSPHRASE_LEN} ký tự)`}
          value={pass}
          onChange={(e) => setPass(e.target.value)}
        />
        <button
          type="button"
          className="pin-eye"
          title={show ? 'Ẩn' : 'Xem'}
          onPointerDown={(e) => {
            e.preventDefault() // đừng cướp focus khỏi ô đang nhập
            setShow((v) => !v)
          }}
        >
          {show ? '🙈' : '👁'}
        </button>
      </div>
      <input
        className="modal-input"
        type={show ? 'text' : 'password'}
        placeholder="Nhập lại passphrase"
        value={pass2}
        onChange={(e) => setPass2(e.target.value)}
      />
      {pass && pass2 && (
        <div className={`pin-status${pass === pass2 ? ' ok' : ' bad'}`}>
          {pass === pass2 ? '✓ Đã khớp passphrase' : '✕ Chưa khớp passphrase'}
        </div>
      )}

      <label className="field-label">Gợi ý passphrase (bắt buộc)</label>
      <textarea
        className="modal-input modal-textarea"
        rows={3}
        placeholder="Ví dụ: tên quán cà phê hồi sinh viên, không dấu, viết liền, có số nhà ở cuối"
        value={hint}
        onChange={(e) => setHint(e.target.value)}
      />
      <div className="hint-warning">
        <p>
          ⚠️ <strong>Bạn sẽ KHÔNG thể khôi phục Két sắt này nếu quên passphrase.</strong> Không có
          cách nào lấy lại — không có mã khôi phục, không có cửa sau.
        </p>
        <p>Hãy viết hint thật đầy đủ và dễ nhớ với bạn. Nên ghi rõ cả những chi tiết dễ quên:</p>
        <ul>
          <li>
            có <strong>dấu</strong> hay <strong>không dấu</strong> (ví dụ: «cà phê» hay «ca phe»)
          </li>
          <li>
            có <strong>khoảng trắng</strong> hay không
          </li>
          <li>
            có <strong>viết hoa</strong> chữ nào không, có <strong>chữ số</strong> hay{' '}
            <strong>ký tự đặc biệt</strong> ở đâu
          </li>
        </ul>
        <p>
          Hint chỉ hiện ra sau khi nhập đúng mã PIN toàn cục, và bản thân hint cũng được mã hoá trên
          Drive — nên bạn có thể viết chi tiết một cách an toàn.
        </p>
      </div>

      {error && <p className="modal-error">{error}</p>}
      <div className="modal-actions">
        <button className="btn" onClick={onCancel}>
          Huỷ
        </button>
        <span className="spacer" />
        <button className="btn btn-primary" onClick={submit}>
          Tạo Két sắt
        </button>
      </div>
    </>
  )

  if (embedded) return body

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        {body}
      </div>
    </div>
  )
}
