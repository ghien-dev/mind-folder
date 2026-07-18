import { useRef, useState } from 'react'
import { setState } from '../store'
import { createSettings, saveSettings, validatePin, MIN_PIN_LEN } from '../crypto/settings'
import { initEmpty } from '../repo'
import { VaultIcon } from '../explorer/VaultIcon'
import { PinPad, PinField } from './PinPad'

/**
 * Thiết lập lần đầu — CHỈ đặt mã PIN.
 *
 * Không có passphrase ở đây: passphrase thuộc về từng Két sắt, hỏi lúc tạo két.
 * Người dùng chưa có két nào lúc này nên hỏi trước là hỏi một thứ chưa dùng tới.
 */
export function SetupScreen({ onDone }: { onDone: () => void }) {
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')
  const [show1, setShow1] = useState(false)
  const [show2, setShow2] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const ref1 = useRef<HTMLInputElement>(null)
  const ref2 = useRef<HTMLInputElement>(null)
  /** Bàn phím số gõ vào ô nào — ô cuối cùng người dùng chạm vào */
  const [active, setActive] = useState<1 | 2>(1)

  const target = active === 1 ? { value: pin, set: setPin } : { value: pin2, set: setPin2 }
  const pushDigit = (d: string) => target.set(target.value + d)
  const backspace = () => target.set(target.value.slice(0, -1))
  const clear = () => target.set('')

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
      const settings = await createSettings(pin)
      await initEmpty()
      await saveSettings(settings)
      setState({ settings, pinVerified: true, sessionPin: pin })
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
        <div className="screen-logo">
          <VaultIcon size={52} />
        </div>
        <h1 className="setup-heading">THIẾT LẬP MÃ PIN</h1>
        <p className="screen-lead">
          PIN là cổng vào app và là thứ xác nhận các thao tác nhạy cảm. Nó{' '}
          <strong>không mã hoá dữ liệu</strong> — hãy coi nó là khoá cửa phòng, không phải két sắt.
          Mỗi Két sắt bạn tạo sau này sẽ có passphrase mã hoá riêng của nó.
        </p>

        <PinField
          value={pin}
          onChange={setPin}
          placeholder={`Mã PIN (ít nhất ${MIN_PIN_LEN} chữ số)`}
          visible={show1}
          onToggleVisible={() => setShow1((v) => !v)}
          inputRef={ref1}
          autoFocus
          onFocus={() => setActive(1)}
        />
        <PinField
          value={pin2}
          onChange={setPin2}
          placeholder="Nhập lại mã PIN"
          visible={show2}
          onToggleVisible={() => setShow2((v) => !v)}
          inputRef={ref2}
          onFocus={() => setActive(2)}
        />

        <div className={`pin-status${bothFilled ? (matched ? ' ok' : ' bad') : ' idle'}`}>
          {!bothFilled
            ? 'Nhập mã PIN hai lần để xác nhận'
            : matched
              ? '✓ Đã khớp mã PIN'
              : '✕ Chưa khớp mã PIN'}
        </div>

        <PinPad onDigit={pushDigit} onBackspace={backspace} onClear={clear} disabled={busy} />

        {error && <p className="modal-error">{error}</p>}
        <button
          className="btn btn-primary btn-lg"
          disabled={busy || !matched}
          onClick={() => void submit()}
        >
          {busy ? 'Đang tạo…' : 'Đặt mã PIN'}
        </button>
      </div>
    </div>
  )
}
