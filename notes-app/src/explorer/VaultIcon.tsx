/**
 * Icon Két sắt — vẽ tay bằng SVG chứ không dùng emoji.
 *
 * Emoji 🔐/🔒 render rất khác nhau giữa Windows, Android và iOS, mà đây là dấu
 * hiệu người dùng phải nhận ra tức thì để biết nội dung có được mã hoá hay không.
 * Một hình duy nhất, do ta kiểm soát, đáng giá hơn vài dòng code tiết kiệm được.
 */

export function VaultIcon({
  open = false,
  size = 20,
  className = '',
}: {
  /** true = két đã mở khoá trong phiên (MasterKey đang trong RAM) */
  open?: boolean
  size?: number
  className?: string
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={`vault-icon${open ? ' vault-icon-open' : ''} ${className}`}
      aria-hidden="true"
    >
      {/* thân két */}
      <rect
        x="2.5"
        y="3.5"
        width="19"
        height="17"
        rx="2.5"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      {/* cánh cửa */}
      <rect
        x="5.5"
        y="6.5"
        width="13"
        height="11"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.2"
        opacity="0.7"
      />
      {/* mặt số */}
      <circle cx="12" cy="12" r="3.1" stroke="currentColor" strokeWidth="1.4" />
      {/* tay quay: dựng đứng khi khoá, xoay chéo khi đã mở */}
      <g
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        style={{
          transformOrigin: '12px 12px',
          transform: open ? 'rotate(45deg)' : 'none',
          transition: 'transform 220ms ease',
        }}
      >
        <line x1="12" y1="8.2" x2="12" y2="15.8" />
        <line x1="8.2" y1="12" x2="15.8" y2="12" />
      </g>
      {/* chân két */}
      <line x1="6" y1="20.5" x2="6" y2="22" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="18" y1="20.5" x2="18" y2="22" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

/**
 * Thư mục rỗng kèm dấu ＋ — vừa là minh hoạ vừa là nút bấm.
 *
 * Ở màn hình trống, một icon vô hồn không nói cho người dùng biết phải làm gì.
 * Dấu cộng nằm giữa biến nó thành lối vào rõ ràng nhất trên màn hình.
 */
export function EmptyFolderIcon({ size = 84 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className="empty-folder-icon"
      aria-hidden="true"
    >
      <path
        d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.2c.5 0 .97.25 1.25.67l.9 1.33H19.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
        opacity="0.55"
      />
      <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <line x1="12" y1="9.6" x2="12" y2="16.4" />
        <line x1="8.6" y1="13" x2="15.4" y2="13" />
      </g>
    </svg>
  )
}

/** Icon thư mục thường, để hai loại đứng cạnh nhau trong cùng một ngôn ngữ hình ảnh */
export function FolderIcon({ size = 20, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={`folder-icon ${className}`}
      aria-hidden="true"
    >
      <path
        d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.2c.5 0 .97.25 1.25.67l.9 1.33H19.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  )
}
