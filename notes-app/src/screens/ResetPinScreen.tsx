import { useState } from 'react'
import { getState, setState } from '../store'
import { createSettings, saveSettings, validatePin } from '../crypto/settings'
import { unlockVaultSecret, createVaultSecret } from '../crypto/keyring'
import { allVaultRoots } from '../drive/manifest'
import { saveManifest } from '../drive/manifest'
import { decryptAllMeta } from '../repo'
import { PinPad, PinField } from './PinPad'

const LOST_HINT = 'Gợi ý cũ đã mất khi đặt lại mã PIN. Hãy đặt gợi ý mới cho két này.'

/**
 * Quên PIN → đặt lại.
 *
 * Đường này tồn tại được vì PIN chỉ là gate giao diện, không giữ dữ liệu nào cả.
 * Chiều ngược lại KHÔNG tồn tại: quên passphrase của một Két sắt thì không có gì
 * cứu được, vì khoá két chỉ được bọc bằng đúng passphrase đó.
 *
 * Chứng minh quyền sở hữu: mở được passphrase của MỘT Két sắt bất kỳ. Nếu chưa có
 * két nào thì không có gì để chứng minh — mà cũng không có gì để mất, vì PIN không
 * bảo vệ dữ liệu; khi đó cho đặt lại thẳng.
 *
 * Cái giá: hint của MỌI két được bọc bằng PIN cũ, mà ta không có PIN cũ để mở. Nên
 * sau khi đặt lại, toàn bộ hint bị thay bằng một ghi chú báo là đã mất.
 */
export function ResetPinPanel({ onCancel, onDone }: { onCancel: () => void; onDone: () => void }) {
  const manifest = getState().manifest
  const vaults = allVaultRoots(manifest)
  const hasVaults = vaults.length > 0

  const [pass, setPass] = useState('')
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')
  const [show1, setShow1] = useState(false)
  const [show2, setShow2] = useState(false)
  const [active, setActive] = useState<1 | 2>(1)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const target = active === 1 ? { value: pin, set: setPin } : { value: pin2, set: setPin2 }
  const bothFilled = pin.length > 0 && pin2.length > 0
  const matched = bothFilled && pin === pin2

  const submit = async () => {
    setError('')
    const problem = validatePin(pin) ?? (pin !== pin2 ? 'Hai lần nhập PIN không khớp' : null)
    if (problem) {
      setError(problem)
      return
    }

    setBusy(true)
    try {
      // Chứng minh quyền sở hữu bằng passphrase của bất kỳ két nào
      if (hasVaults) {
        let proved = false
        for (const v of vaults) {
          if (v.vault && (await unlockVaultSecret(v.vault, pass))) {
            proved = true
            break
          }
        }
        if (!proved) {
          setError('Passphrase không khớp với Két sắt nào')
          return
        }
      }

      const old = getState().settings
      const settings = await createSettings(pin)
      if (old) {
        settings.advanced = old.advanced
        settings.showEncrypted = old.showEncrypted
      }

      // Bọc lại hint của mọi két bằng PIN mới. Nội dung hint cũ không đọc được nữa
      // nên phải thay bằng ghi chú, chứ để nguyên thì nó thành rác vĩnh viễn.
      const m = { ...getState().manifest, nodes: { ...getState().manifest.nodes } }
      for (const v of vaults) {
        const node = m.nodes[v.id]
        if (!node || node.type !== 'folder' || !node.vault) continue
        const placeholder = await createVaultSecret('x'.repeat(16), LOST_HINT, pin)
        node.vault = { key: node.vault.key, hint: placeholder.secret.hint }
      }
      setState({ manifest: m })
      await saveManifest(m)
      await saveSettings(settings)

      setState({
        settings,
        pinVerified: true,
        sessionPin: pin,
        showEncrypted: settings.showEncrypted,
      })
      await decryptAllMeta()
      onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="screen screen-scroll">
      <div className="screen-card screen-card-setup">
        <h1 className="setup-heading">ĐẶT LẠI MÃ PIN</h1>

        {hasVaults ? (
          <>
            <p className="screen-lead">
              Nhập passphrase của <strong>bất kỳ Két sắt nào</strong> của bạn để chứng minh đây là dữ
              liệu của mình, rồi đặt PIN mới.
            </p>
            <input
              className="modal-input"
              type="password"
              autoFocus
              placeholder="Passphrase của một Két sắt bất kỳ"
              value={pass}
              onChange={(e) => setPass(e.target.value)}
            />
          </>
        ) : (
          <p className="screen-lead">
            Bạn chưa có Két sắt nào. PIN chỉ là cổng giao diện chứ không mã hoá dữ liệu, nên không có
            gì để chứng minh — bạn có thể đặt PIN mới ngay.
          </p>
        )}

        <PinField
          value={pin}
          onChange={setPin}
          placeholder="Mã PIN mới"
          visible={show1}
          onToggleVisible={() => setShow1((v) => !v)}
          onFocus={() => setActive(1)}
        />
        <PinField
          value={pin2}
          onChange={setPin2}
          placeholder="Nhập lại mã PIN mới"
          visible={show2}
          onToggleVisible={() => setShow2((v) => !v)}
          onFocus={() => setActive(2)}
        />
        <div className={`pin-status${bothFilled ? (matched ? ' ok' : ' bad') : ' idle'}`}>
          {!bothFilled
            ? 'Nhập mã PIN hai lần để xác nhận'
            : matched
              ? '✓ Đã khớp mã PIN'
              : '✕ Chưa khớp mã PIN'}
        </div>

        <PinPad
          onDigit={(d) => target.set(target.value + d)}
          onBackspace={() => target.set(target.value.slice(0, -1))}
          onClear={() => target.set('')}
          disabled={busy}
        />

        {hasVaults && (
          <div className="hint-warning">
            <p>
              ⚠️ Gợi ý passphrase của <strong>tất cả Két sắt</strong> sẽ mất khi đổi PIN — chúng được
              mã hoá bằng PIN cũ mà bạn không còn.
            </p>
            <p>
              Dữ liệu trong két <strong>không bị ảnh hưởng</strong>: passphrase vẫn mở được như
              thường. Chỉ phần gợi ý là phải viết lại.
            </p>
          </div>
        )}

        {error && <p className="modal-error">{error}</p>}
        <button
          className="btn btn-primary btn-lg"
          disabled={busy || !matched || (hasVaults && !pass)}
          onClick={() => void submit()}
        >
          {busy ? 'Đang đặt lại…' : 'Đặt lại PIN'}
        </button>
        <div className="screen-links">
          <button className="btn btn-link" onClick={onCancel}>
            ‹ Quay lại
          </button>
        </div>
      </div>
    </div>
  )
}
