import { useEffect, useState, useSyncExternalStore } from 'react'
import { getState, setState } from './store'
import { verifyPin, MAX_PIN_ATTEMPTS, PIN_COOLDOWN_MS } from './crypto/settings'
import { unlockVaultSecret, revealVaultHint } from './crypto/keyring'
import { decryptAllMeta } from './repo'
import { VaultIcon } from './explorer/VaultIcon'
import { PinPad, PinField } from './screens/PinPad'
import {
  subscribeGate,
  gateSnapshot,
  closeGate,
  requirePin,
  type GateRequest,
} from './gate'

/** Nơi các hộp thoại của gate.ts được vẽ ra. Gắn một lần ở gốc cây React. */
export function GateHost() {
  const stack = useSyncExternalStore(subscribeGate, gateSnapshot, gateSnapshot)
  // Vẽ cả ngăn xếp: hộp thoại dưới phải còn trong cây React để giữ state của nó
  return (
    <>
      {stack.map((req) => (
        <GateDialog key={req.id} req={req} />
      ))}
    </>
  )
}

function GateDialog({ req }: { req: GateRequest }) {
  if (req.kind === 'pin') return <PinPrompt req={req} />
  if (req.kind === 'passphrase') return <PassphrasePrompt req={req} />
  if (req.kind === 'choice') return <ChoicePrompt req={req} />
  return <ConfirmPrompt req={req} />
}

function ChoicePrompt({ req }: { req: Extract<GateRequest, { kind: 'choice' }> }) {
  const finish = (value: string | null) => {
    req.resolve(value)
    closeGate()
  }
  return (
    <div className="modal-overlay" onClick={() => finish(null)}>
      <div className="modal modal-narrow" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">{req.title}</h2>
        <p className="modal-sub">{req.body}</p>
        <div className="choice-list">
          {req.options.map((opt) => (
            <button key={opt.value} className="choice-item" onClick={() => finish(opt.value)}>
              <span className="choice-label">{opt.label}</span>
              {opt.desc && <span className="choice-desc">{opt.desc}</span>}
            </button>
          ))}
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={() => finish(null)}>
            Huỷ
          </button>
        </div>
      </div>
    </div>
  )
}

function PinPrompt({ req }: { req: Extract<GateRequest, { kind: 'pin' }> }) {
  const [pin, setPin] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempts, setAttempts] = useState(0)
  const [cooldownUntil, setCooldownUntil] = useState(0)
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    if (!cooldownUntil) return
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [cooldownUntil])

  const cooling = cooldownUntil > now

  const submit = async () => {
    const settings = getState().settings
    if (!settings || busy || cooling) return
    setBusy(true)
    const ok = await verifyPin(settings, pin)
    setBusy(false)
    if (ok) {
      req.resolve(pin)
      closeGate()
      return
    }
    const next = attempts + 1
    setAttempts(next)
    setPin('')
    if (next >= MAX_PIN_ATTEMPTS) {
      setCooldownUntil(Date.now() + PIN_COOLDOWN_MS)
      setAttempts(0)
      setError(`Sai PIN ${MAX_PIN_ATTEMPTS} lần. Chờ một chút rồi thử lại.`)
    } else {
      setError(`PIN không đúng (còn ${MAX_PIN_ATTEMPTS - next} lần thử)`)
    }
  }

  const cancel = () => {
    req.resolve(null)
    closeGate()
  }

  return (
    <div className="modal-overlay" onClick={cancel}>
      <div className="modal modal-narrow" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">Nhập mã PIN toàn cục</h2>
        <p className="modal-sub">{req.reason}</p>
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
        {cooling && (
          <p className="modal-error">
            Thử lại sau {Math.ceil((cooldownUntil - now) / 1000)} giây
          </p>
        )}
        {!cooling && error && <p className="modal-error">{error}</p>}
        <PinPad
          onDigit={(d) => {
            setPin((p) => p + d)
            setError('')
          }}
          onBackspace={() => setPin((p) => p.slice(0, -1))}
          onClear={() => setPin('')}
          disabled={busy || cooling}
        />
        <div className="modal-actions">
          <button className="btn" onClick={cancel}>
            Huỷ
          </button>
          <span className="spacer" />
          <button
            className="btn btn-primary"
            disabled={!pin || busy || cooling}
            onClick={() => void submit()}
          >
            {busy ? 'Đang kiểm tra…' : 'Xác nhận'}
          </button>
        </div>
      </div>
    </div>
  )
}

function PassphrasePrompt({ req }: { req: Extract<GateRequest, { kind: 'passphrase' }> }) {
  const [pass, setPass] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [hint, setHint] = useState<string | null>(null)
  const [hintBusy, setHintBusy] = useState(false)

  const vaultNode = getState().manifest.nodes[req.vaultRootId]
  const secret = vaultNode?.vault
  const vaultName =
    vaultNode?.name || getState().metaCache[req.vaultRootId]?.name || 'Két sắt'

  const submit = async () => {
    if (busy || !pass || !secret) return
    setBusy(true)
    try {
      const key = await unlockVaultSecret(secret, pass)
      if (!key) {
        setError('Passphrase không đúng')
        setPass('')
        return
      }
      setState({ vaultKeys: { ...getState().vaultKeys, [req.vaultRootId]: key } })
      await decryptAllMeta()
      req.resolve(true)
      closeGate()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  /** Xem hint vẫn phải qua PIN — hint được mã hoá bằng chính PIN nên đây không phải rào giao diện */
  const showHint = async () => {
    if (!secret) return
    setHintBusy(true)
    try {
      const pin = await requirePin('Xác nhận để xem gợi ý passphrase của Két sắt này')
      if (!pin) return
      setHint((await revealVaultHint(secret, pin)) ?? '(không đọc được hint)')
    } finally {
      setHintBusy(false)
    }
  }

  const cancel = () => {
    req.resolve(false)
    closeGate()
  }

  return (
    <div className="modal-overlay" onClick={cancel}>
      <div className="modal modal-narrow" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">
          <VaultIcon size={22} />
          Mở khoá «{vaultName}»
        </h2>
        <p className="modal-sub">{req.reason} — mỗi Két sắt có passphrase riêng.</p>
        <div className="pin-field">
          <input
            className="modal-input"
            type={show ? 'text' : 'password'}
            autoFocus
            placeholder="Passphrase"
            value={pass}
            onChange={(e) => {
              setPass(e.target.value)
              setError('')
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submit()
              if (e.key === 'Escape') cancel()
            }}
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
        {hint !== null && (
          <div className="hint-box">
            <strong>Gợi ý của bạn:</strong>
            <p>{hint}</p>
          </div>
        )}
        <div className="modal-actions">
          <button className="btn btn-link" disabled={hintBusy} onClick={() => void showHint()}>
            Xem gợi ý
          </button>
          <span className="spacer" />
          <button className="btn" onClick={cancel}>
            Huỷ
          </button>
          <button className="btn btn-primary" disabled={!pass || busy} onClick={() => void submit()}>
            {busy ? 'Đang mở…' : 'Mở khoá'}
          </button>
        </div>
      </div>
    </div>
  )
}

function ConfirmPrompt({ req }: { req: Extract<GateRequest, { kind: 'confirm' }> }) {
  const [checked, setChecked] = useState(false)

  const finish = (ok: boolean) => {
    req.onCheck?.(checked)
    req.resolve(ok)
    closeGate()
  }

  // hideCancel = thông báo, không phải câu hỏi. Bấm ra ngoài cũng là "đã đọc" chứ
  // không phải "huỷ" — hộp thoại không có nhánh huỷ để đi vào.
  const dismiss = () => finish(!!req.hideCancel)

  return (
    <div className="modal-overlay" onClick={dismiss}>
      <div className="modal modal-narrow" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">{req.title}</h2>
        <p className="modal-sub modal-body">{req.body}</p>
        {req.checkboxLabel && (
          <label className="modal-check">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
            />
            <span>{req.checkboxLabel}</span>
          </label>
        )}
        <div className="modal-actions">
          {!req.hideCancel && (
            <button className="btn" onClick={() => finish(false)}>
              Huỷ
            </button>
          )}
          <span className="spacer" />
          <button
            className={`btn ${req.danger ? 'btn-danger' : 'btn-primary'}`}
            autoFocus
            onClick={() => finish(true)}
          >
            {req.confirmLabel ?? 'Đồng ý'}
          </button>
        </div>
      </div>
    </div>
  )
}
