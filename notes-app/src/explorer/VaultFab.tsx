import { useState } from 'react'
import { ROOT_ID, isInVault, contentVaultOf } from '../drive/manifest'
import { useAppState, getState } from '../store'
import { requirePin, confirmDialog } from '../gate'
import { encryptSubtree, decryptSubtree, setVaultSecret } from '../repo'
import {
  createVaultSecret,
  unlockVaultSecret,
  rewrapVaultSecret,
  setVaultHint,
  validatePassphrase,
  validateHint,
  MIN_PASSPHRASE_LEN,
} from '../crypto/keyring'
import { displayName } from '../crypto/node'
import { announceNewVault } from '../actions'
import { VaultIcon } from './VaultIcon'
import { VaultSecretDialog, type VaultCredentials } from './VaultSecretDialog'

/**
 * Nút lớn ở góc dưới bên phải vùng nội dung — chỗ duy nhất để đặt/gỡ/đổi mật khẩu.
 *
 * Trước đây mỗi hàng thư mục và file đều mang một icon "biến thành Két sắt". Nó
 * biến một thao tác hiếm và không đảo ngược dễ dàng thành thứ nằm ngay dưới con
 * trỏ ở mọi hàng, và làm rối phần nhìn của danh sách. Giờ nó thuộc về THƯ MỤC ĐANG
 * MỞ: mật khẩu là thuộc tính của két, không phải của từng mục bên trong.
 */
export function VaultFab({ folderId }: { folderId: string }) {
  const { manifest, metaCache, vaultKeys } = useAppState()
  const folder = manifest.nodes[folderId]
  const [manage, setManage] = useState(false)
  const [askSecret, setAskSecret] = useState(false)
  const [changing, setChanging] = useState(false)
  const [busy, setBusy] = useState(false)

  if (!folder || folderId === ROOT_ID) return null

  const isVault = !!folder.vault
  const name = displayName(folder, metaCache[folderId])
  /** Sắp thành két CON: nhánh này đang nằm trong một két khác */
  const nested = !isVault && isInVault(manifest, folderId)

  /** Thư mục thường → đặt mật khẩu, biến thành Két sắt */
  const startCreate = async () => {
    const ok = await confirmDialog(
      `Đặt mật khẩu cho «${name}»?`,
      nested
        ? 'Thư mục này đang nằm trong một Két sắt khác. Đặt mật khẩu ở đây sẽ biến nó thành KÉT CON: nội dung bên trong được mã hoá lại bằng passphrase riêng, và mở được két cha sẽ không còn đủ để đọc nó.'
        : 'Thư mục này sẽ thành Két sắt: toàn bộ nội dung bên trong được mã hoá, và mặc định nó bị ẩn khỏi màn hình cho tới khi bạn bật hiện Két sắt.',
      { confirmLabel: 'Đặt mật khẩu' },
    )
    if (!ok) return
    // PIN ở đây là cổng cho thao tác nâng cao, hỏi TRƯỚC khi cho gõ passphrase
    if (!(await requirePin(`Xác nhận để biến «${name}» thành Két sắt`))) return
    setAskSecret(true)
  }

  const createVault = async (creds: VaultCredentials) => {
    setAskSecret(false)
    const pin = getState().sessionPin
    if (!pin) return
    setBusy(true)
    try {
      const { secret, key } = await createVaultSecret(creds.passphrase, creds.hint, pin)
      await encryptSubtree(folderId, { secret, key })
    } finally {
      setBusy(false)
    }
    await announceNewVault()
  }

  /**
   * Xoá mật khẩu — chỉ cần passphrase HIỆN TẠI, không hỏi PIN.
   *
   * PIN là cổng giao diện, passphrase mới là thứ thực sự chứng minh quyền sở hữu
   * két. Ai đã gõ đúng passphrase thì thêm một lớp PIN không tăng thêm gì.
   */
  const removePassword = async (current: string): Promise<string | null> => {
    if (!folder.vault) return 'Thư mục này không phải Két sắt'
    if (!(await unlockVaultSecret(folder.vault, current))) return 'Passphrase không đúng'

    setManage(false)
    // Két con thì gỡ xong nội dung KHÔNG lộ ra ngoài — nó rơi về khoá của két cha.
    // Nói đúng chuyện đó, đừng doạ người dùng bằng cảnh báo không đúng tình huống.
    const outer = contentVaultOf(manifest, folder.parentId)
    const ok = await confirmDialog(
      `Xoá mật khẩu của «${name}»?`,
      outer
        ? 'Đây là két con. Passphrase riêng và gợi ý của nó sẽ bị xoá, nội dung được mã hoá lại bằng khoá của Két sắt cha — vẫn được bảo vệ, chỉ là không còn lớp riêng nữa.'
        : 'Toàn bộ nội dung sẽ được giải mã và nằm dạng thường trên Google Drive — ai truy cập được Drive của bạn đều đọc được. Passphrase và gợi ý của két cũng bị xoá.',
      { danger: true, confirmLabel: 'Xoá mật khẩu' },
    )
    if (!ok) return null

    setBusy(true)
    try {
      await decryptSubtree(folderId)
    } finally {
      setBusy(false)
    }
    return null
  }

  const changePassword = async (
    current: string,
    next: string,
    hint: string,
  ): Promise<string | null> => {
    if (!folder.vault) return 'Thư mục này không phải Két sắt'
    const pin = getState().sessionPin
    if (!pin) return 'Phiên đã hết hạn, hãy mở lại app'

    // rewrap trả null khi passphrase cũ sai — không cần kiểm tra riêng trước đó
    const rewrapped = await rewrapVaultSecret(folder.vault, current, next)
    if (!rewrapped) return 'Passphrase hiện tại không đúng'

    const withHint = await setVaultHint(rewrapped, hint, pin)
    setVaultSecret(folderId, withHint)
    setChanging(false)
    setManage(false)
    return null
  }

  const unlocked = isVault && !!vaultKeys[folderId]

  return (
    <>
      <button
        className={`vault-fab${isVault ? ' is-vault' : ''}`}
        title={isVault ? 'Quản lý mật khẩu Két sắt' : 'Đặt mật khẩu cho thư mục này'}
        disabled={busy}
        onClick={() => (isVault ? setManage(true) : void startCreate())}
      >
        <VaultIcon size={30} open={!isVault || unlocked} />
      </button>

      {manage && folder.vault && (
        <ManageDialog
          vaultName={name}
          onClose={() => setManage(false)}
          onChange={() => setChanging(true)}
          onRemove={removePassword}
        />
      )}

      {changing && folder.vault && (
        <ChangePassphraseDialog
          vaultName={name}
          onCancel={() => setChanging(false)}
          onSubmit={changePassword}
        />
      )}

      {askSecret && (
        <VaultSecretDialog
          vaultName={name}
          onCancel={() => setAskSecret(false)}
          onSubmit={(creds) => void createVault(creds)}
        />
      )}
    </>
  )
}

/** Hai lối ra cho một két đang mở: đổi mật khẩu, hoặc bỏ mật khẩu hẳn */
function ManageDialog({
  vaultName,
  onClose,
  onChange,
  onRemove,
}: {
  vaultName: string
  onClose: () => void
  onChange: () => void
  onRemove: (current: string) => Promise<string | null>
}) {
  const [asking, setAsking] = useState(false)

  if (asking) {
    return (
      <CurrentPassphraseDialog
        title={`Xoá mật khẩu «${vaultName}»`}
        sub="Nhập passphrase hiện tại của két này để xác nhận."
        confirmLabel="Tiếp tục"
        danger
        onCancel={() => setAsking(false)}
        onSubmit={onRemove}
      />
    )
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">
          <VaultIcon size={22} open />
          Két sắt «{vaultName}»
        </h2>
        <p className="modal-sub">Cả hai thao tác đều cần passphrase hiện tại của két.</p>

        <button className="create-card vault-action" onClick={onChange}>
          <span className="create-icon">🔑</span>
          <span>
            <span className="create-name">Đổi mật khẩu</span>
            <span className="create-desc">
              Đặt passphrase mới cho két. Nội dung không phải mã hoá lại, nhưng gợi ý cũ sẽ bị thay
              vì nó mô tả passphrase cũ.
            </span>
          </span>
        </button>

        <button className="create-card vault-action danger" onClick={() => setAsking(true)}>
          <span className="create-icon">🔓</span>
          <span>
            <span className="create-name">Xoá mật khẩu</span>
            <span className="create-desc">
              Giải mã toàn bộ nội dung và biến két về thư mục thường. Sau đó dữ liệu nằm dạng thường
              trên Google Drive.
            </span>
          </span>
        </button>

        <div className="modal-actions">
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            Đóng
          </button>
        </div>
      </div>
    </div>
  )
}

/** Ô nhập passphrase hiện tại, dùng khi thao tác chỉ cần chứng minh quyền sở hữu */
function CurrentPassphraseDialog({
  title,
  sub,
  confirmLabel,
  danger,
  onCancel,
  onSubmit,
}: {
  title: string
  sub: string
  confirmLabel: string
  danger?: boolean
  onCancel: () => void
  onSubmit: (current: string) => Promise<string | null>
}) {
  const [pass, setPass] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true)
    setError('')
    try {
      const problem = await onSubmit(pass)
      if (problem) setError(problem)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">
          <VaultIcon size={22} />
          {title}
        </h2>
        <p className="modal-sub">{sub}</p>
        <div className="pin-field">
          <input
            className="modal-input"
            type={show ? 'text' : 'password'}
            autoFocus
            placeholder="Passphrase hiện tại"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void submit()}
          />
          <button
            type="button"
            className="pin-eye"
            title={show ? 'Ẩn' : 'Xem'}
            onPointerDown={(e) => {
              e.preventDefault()
              setShow((v) => !v)
            }}
          >
            {show ? '🙈' : '👁'}
          </button>
        </div>
        {error && <p className="modal-error">{error}</p>}
        <div className="modal-actions">
          <button className="btn" onClick={onCancel}>
            Huỷ
          </button>
          <span className="spacer" />
          <button
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            disabled={busy || !pass}
            onClick={() => void submit()}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Đổi passphrase: hỏi cả passphrase cũ, passphrase mới, VÀ gợi ý mới.
 *
 * Gợi ý là bắt buộc phải viết lại. Giữ nguyên gợi ý cũ nghĩa là để lại một chỉ dẫn
 * trỏ về passphrase không còn dùng nữa — với một két không có mã khôi phục, một
 * gợi ý sai còn nguy hiểm hơn không có gợi ý.
 */
function ChangePassphraseDialog({
  vaultName,
  onCancel,
  onSubmit,
}: {
  vaultName: string
  onCancel: () => void
  onSubmit: (current: string, next: string, hint: string) => Promise<string | null>
}) {
  const [current, setCurrent] = useState('')
  const [pass, setPass] = useState('')
  const [pass2, setPass2] = useState('')
  const [hint, setHint] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setError('')
    const problem =
      validatePassphrase(pass) ??
      (pass !== pass2 ? 'Hai lần nhập passphrase mới không khớp' : null) ??
      (pass === current ? 'Passphrase mới trùng passphrase cũ' : null) ??
      validateHint(hint, pass)
    if (problem) {
      setError(problem)
      return
    }
    setBusy(true)
    try {
      const failed = await onSubmit(current, pass, hint.trim())
      if (failed) setError(failed)
    } finally {
      setBusy(false)
    }
  }

  const type = show ? 'text' : 'password'

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">
          <VaultIcon size={22} open />
          Đổi mật khẩu «{vaultName}»
        </h2>

        <div className="pin-field">
          <input
            className="modal-input"
            type={type}
            autoFocus
            placeholder="Passphrase hiện tại"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
          <button
            type="button"
            className="pin-eye"
            title={show ? 'Ẩn' : 'Xem'}
            onPointerDown={(e) => {
              e.preventDefault()
              setShow((v) => !v)
            }}
          >
            {show ? '🙈' : '👁'}
          </button>
        </div>

        <input
          className="modal-input"
          type={type}
          placeholder={`Passphrase mới (ít nhất ${MIN_PASSPHRASE_LEN} ký tự)`}
          value={pass}
          onChange={(e) => setPass(e.target.value)}
        />
        <input
          className="modal-input"
          type={type}
          placeholder="Nhập lại passphrase mới"
          value={pass2}
          onChange={(e) => setPass2(e.target.value)}
        />
        {pass && pass2 && (
          <div className={`pin-status${pass === pass2 ? ' ok' : ' bad'}`}>
            {pass === pass2 ? '✓ Đã khớp passphrase' : '✕ Chưa khớp passphrase'}
          </div>
        )}

        <label className="field-label">Gợi ý mới (bắt buộc)</label>
        <textarea
          className="modal-input modal-textarea"
          rows={3}
          placeholder="Mô tả passphrase MỚI: có dấu hay không, có khoảng trắng không, viết hoa ở đâu"
          value={hint}
          onChange={(e) => setHint(e.target.value)}
        />
        <div className="hint-warning">
          <p>
            Gợi ý cũ sẽ bị thay hẳn. Nó mô tả passphrase cũ, giữ lại là để lại một chỉ dẫn sai —
            nguy hiểm hơn cả không có gợi ý.
          </p>
        </div>

        {error && <p className="modal-error">{error}</p>}
        <div className="modal-actions">
          <button className="btn" onClick={onCancel}>
            Huỷ
          </button>
          <span className="spacer" />
          <button className="btn btn-primary" disabled={busy} onClick={() => void submit()}>
            Đổi mật khẩu
          </button>
        </div>
      </div>
    </div>
  )
}
