import { useEffect, useState } from 'react'
import { setState, useAppState } from '../store'
import { verifyPin, MAX_PIN_ATTEMPTS, PIN_COOLDOWN_MS } from '../crypto/settings'
import { isConnected, requestToken } from '../drive/auth'
import { VaultIcon } from '../explorer/VaultIcon'
import { ResetPinPanel } from './ResetPinScreen'
import { PinPad, PinField } from './PinPad'

/** Cổng PIN — hiện mỗi lần mở app và mỗi lần khoá phiên */
export function PinScreen({ onUnlocked }: { onUnlocked: () => void }) {
  const { settings } = useAppState()
  const [pin, setPin] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempts, setAttempts] = useState(0)
  const [cooldownUntil, setCooldownUntil] = useState(0)
  const [now, setNow] = useState(Date.now())
  const [resetting, setResetting] = useState(false)

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [])

  const cooling = cooldownUntil > now

  const submit = async () => {
    if (!settings || busy || cooling || !pin) return
    setBusy(true)
    try {
      // Phiên bị khoá có thể đã bỏ token — xin lại trước khi vào explorer
      if (!isConnected()) await requestToken()

      if (await verifyPin(settings, pin)) {
        // Cờ con mắt lấy lại từ settings trên Drive — người dùng đã bật nó ở phiên
        // trước thì lần này không phải bật lại, kể cả trên thiết bị khác
        setState({
          pinVerified: true,
          sessionPin: pin,
          showEncrypted: settings.showEncrypted ?? false,
        })
        onUnlocked()
        return
      }
      const next = attempts + 1
      setAttempts(next)
      setPin('')
      if (next >= MAX_PIN_ATTEMPTS) {
        setCooldownUntil(Date.now() + PIN_COOLDOWN_MS)
        setAttempts(0)
        setError(`Sai PIN ${MAX_PIN_ATTEMPTS} lần. Chờ ${PIN_COOLDOWN_MS / 1000} giây rồi thử lại.`)
      } else {
        setError(`PIN không đúng (còn ${MAX_PIN_ATTEMPTS - next} lần thử)`)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  if (resetting) return <ResetPinPanel onCancel={() => setResetting(false)} onDone={onUnlocked} />

  return (
    <div className="screen screen-center">
      <div className="screen-card screen-card-setup">
        <div className="screen-logo">
          <VaultIcon size={52} />
        </div>
        <h1 className="setup-heading">NHẬP MÃ PIN</h1>
        <p className="screen-lead">Mã PIN toàn cục để mở PolyNote.</p>

        <PinField
          value={pin}
          onChange={(v) => {
            setPin(v)
            setError('')
          }}
          placeholder="Mã PIN"
          visible={show}
          onToggleVisible={() => setShow((v) => !v)}
          autoFocus
        />

        {cooling ? (
          <p className="modal-error">Thử lại sau {Math.ceil((cooldownUntil - now) / 1000)} giây</p>
        ) : (
          error && <p className="modal-error">{error}</p>
        )}

        <PinPad
          onDigit={(d) => {
            setPin((p) => p + d)
            setError('')
          }}
          onBackspace={() => setPin((p) => p.slice(0, -1))}
          onClear={() => setPin('')}
          disabled={busy || cooling}
        />

        <button
          className="btn btn-primary btn-lg"
          disabled={!pin || busy || cooling}
          onClick={() => void submit()}
        >
          {busy ? 'Đang mở…' : 'Mở khoá'}
        </button>
        <div className="screen-links">
          <button className="btn btn-link" onClick={() => setResetting(true)}>
            Quên PIN?
          </button>
        </div>
      </div>
    </div>
  )
}
