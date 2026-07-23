import { useAppState } from '../store'

/**
 * Trạng thái đồng bộ — icon có hình dạng riêng cho từng trạng thái, kèm chữ.
 *
 * Trước đây đây là một chấm tròn đổi màu. Chấm màu bắt người dùng học bảng mã màu
 * trước khi hiểu được nó đang nói gì, và người mù màu thì không đọc được gì cả.
 * Vòng quay khi đang lưu / khối liền có dấu ✓ khi đã lưu xong nói thẳng ra sự việc,
 * không cần chú giải.
 */
export function SyncStatus() {
  const { syncState, lastError } = useAppState()

  const view = {
    saving: { label: 'Đang lưu…', title: 'Đang đẩy thay đổi lên Google Drive' },
    idle: { label: 'Đã lưu', title: 'Mọi thay đổi đã đồng bộ lên Google Drive' },
    offline: {
      label: 'Ngoại tuyến',
      title: 'Mất mạng — thay đổi được giữ lại và sẽ tự đẩy lên khi có mạng trở lại',
    },
    error: {
      label: 'Lỗi lưu',
      title: lastError ? `Lỗi đồng bộ: ${lastError}` : 'Lỗi đồng bộ',
    },
  }[syncState]

  return (
    <span className={`sync-status sync-${syncState}`} title={view.title}>
      <SyncGlyph state={syncState} />
      <span className="sync-status-label">{view.label}</span>
    </span>
  )
}

function SyncGlyph({ state }: { state: 'idle' | 'saving' | 'offline' | 'error' }) {
  const size = 18

  if (state === 'saving') {
    // Vòng hở quay tròn — chuyển động là thứ duy nhất nói được "đang diễn ra"
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="sync-spinner">
        <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2.2" opacity="0.25" />
        <path
          d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    )
  }

  if (state === 'idle') {
    // Khối liền có dấu ✓ — trạng thái "xong" phải trông đặc và dứt khoát
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="9" fill="currentColor" />
        <path
          d="M8 12.2l2.7 2.7L16 9.6"
          stroke="var(--bg-content)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }

  if (state === 'offline') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <path
          d="M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.5 8.6 3.7 3.7 0 0 0 7 18Z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <line
          x1="4"
          y1="4"
          x2="20"
          y2="20"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    )
  }

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="9" fill="currentColor" />
      <line
        x1="12"
        y1="7.5"
        x2="12"
        y2="13"
        stroke="var(--bg-content)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="12" cy="16.3" r="1.25" fill="var(--bg-content)" />
    </svg>
  )
}
