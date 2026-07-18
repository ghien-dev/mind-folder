import { useState } from 'react'
import { VaultIcon, FolderIcon } from './VaultIcon'
import { VaultSecretDialog, type VaultCredentials } from './VaultSecretDialog'

/**
 * Hỏi loại thư mục TRƯỚC cả tên.
 *
 * Quyết định nằm đúng lúc người dùng đang nghĩ về mục đích của thư mục. Quan trọng
 * hơn: secret không bao giờ đi qua giai đoạn nằm plaintext trên Drive rồi mới được
 * mã hoá sau — đường "tạo thư mục thường rồi bấm khoá" để lại bản rõ trên Drive một
 * lúc, và có thể còn dấu vết trong lịch sử phiên bản của Google.
 */
export type FolderKind = 'normal' | 'vault'
export type { VaultCredentials }

type Step = 'kind' | 'name' | 'secret'

export function NewFolderDialog({
  /** Cha đã là Két sắt → thư mục thường bên trong sẽ thừa hưởng khoá của két cha */
  inheritedVault,
  /** Loại đã chọn sẵn từ menu Tạo mới — khi đó bỏ qua bước hỏi loại */
  initialKind,
  onCancel,
  onCreate,
}: {
  inheritedVault: boolean
  initialKind?: FolderKind
  onCancel: () => void
  onCreate: (name: string, kind: FolderKind, creds?: VaultCredentials) => void
}) {
  const [kind, setKind] = useState<FolderKind>(initialKind ?? 'normal')
  const [step, setStep] = useState<Step>(initialKind ? 'name' : 'kind')
  const [name, setName] = useState('')

  const pick = (k: FolderKind) => {
    setKind(k)
    setStep('name')
  }

  const afterName = () => {
    if (!name.trim()) return
    // Chỉ Két sắt độc lập mới cần passphrase riêng
    if (kind === 'vault') setStep('secret')
    else onCreate(name.trim(), kind)
  }

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        {step === 'kind' && (
          <>
            <h2 className="modal-title">Thư mục mới</h2>
            <p className="modal-sub">
              {inheritedVault
                ? 'Bạn đang ở trong một Két sắt. Thư mục thường ở đây vẫn được mã hoá theo két bao ngoài — mở két một lần là vào được. Chọn Két sắt nếu muốn nó có passphrase riêng, khoá độc lập với két hiện tại.'
                : 'Chọn loại thư mục — sau này đổi được, nhưng chọn đúng từ đầu an toàn hơn.'}
            </p>
            <div className="kind-cards">
              <button className="kind-card" onClick={() => pick('normal')}>
                <FolderIcon size={40} />
                <span className="kind-name">Thư mục thường</span>
                <span className="kind-desc">
                  {inheritedVault
                    ? 'Dùng chung passphrase với két hiện tại. Mở được két là xem được ngay, không hỏi thêm.'
                    : 'Nội dung lưu bình thường, xem được ngay, đọc offline được.'}
                </span>
              </button>
              <button className="kind-card kind-card-vault" onClick={() => pick('vault')}>
                <VaultIcon size={40} />
                <span className="kind-name">Két sắt</span>
                <span className="kind-desc">
                  {inheritedVault
                    ? 'Passphrase riêng, tách khỏi két hiện tại. Vẫn thấy tên, nhưng phải nhập passphrase mới mở được.'
                    : 'Nội dung được mã hoá bằng passphrase riêng của két này. Mặc định ẩn khỏi giao diện.'}
                </span>
              </button>
            </div>
            <div className="modal-actions">
              <button className="btn" onClick={onCancel}>
                Huỷ
              </button>
            </div>
          </>
        )}

        {step === 'name' && (
          <>
            <h2 className="modal-title">
              {kind === 'vault' ? <VaultIcon size={22} /> : <FolderIcon size={22} />}
              {kind === 'vault' ? 'Két sắt mới' : 'Thư mục mới'}
            </h2>
            {inheritedVault && kind === 'normal' && (
              <p className="modal-sub">
                Thư mục này dùng chung passphrase với Két sắt bao ngoài.
              </p>
            )}
            <input
              className="modal-input"
              autoFocus
              placeholder="Tên thư mục"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') afterName()
                if (e.key === 'Escape') onCancel()
              }}
            />
            <div className="modal-actions">
              {!initialKind && (
                <button className="btn" onClick={() => setStep('kind')}>
                  ‹ Quay lại
                </button>
              )}
              <span className="spacer" />
              <button className="btn" onClick={onCancel}>
                Huỷ
              </button>
              <button className="btn btn-primary" disabled={!name.trim()} onClick={afterName}>
                {kind === 'vault' ? 'Tiếp tục' : 'Tạo'}
              </button>
            </div>
          </>
        )}

        {step === 'secret' && (
          <VaultSecretDialog
            embedded
            vaultName={name.trim()}
            onCancel={() => setStep('name')}
            onSubmit={(creds) => onCreate(name.trim(), 'vault', creds)}
          />
        )}
      </div>
    </div>
  )
}
