/**
 * Bảng nhắc phím ở chân sidebar.
 *
 * Cố tình làm nổi hơn một dòng chữ mờ: đi cả cây, mở mục, tạo mục con hay mục cùng
 * cấp mà không rời bàn phím là thứ hiếm ứng dụng ghi chú nào làm tới nơi. Giấu nó
 * dưới dạng chú thích xám thì gần như không ai phát hiện ra, và một tính năng không
 * ai biết thì coi như không có.
 */
export function KeyboardHints() {
  return (
    <div className="sidebar-hints">
      <div className="hints-title">
        <KeyboardIcon />
        Tương tác nhanh bằng bàn phím
      </div>

      <div className="hint-row">
        <span className="hint-keys">
          <kbd className="kbd-arrow">↑</kbd>
          <kbd className="kbd-arrow">↓</kbd>
          <kbd className="kbd-arrow">←</kbd>
          <kbd className="kbd-arrow">→</kbd>
        </span>
        <span className="hint-what">Duyệt/mở File/Thư mục</span>
      </div>

      <div className="hint-row">
        <span className="hint-keys">
          <kbd>Tab</kbd>
        </span>
        <span className="hint-what">Tạo mục con</span>
      </div>

      <div className="hint-row">
        <span className="hint-keys">
          <kbd>Enter</kbd>
        </span>
        <span className="hint-what">Tạo mục cùng cấp</span>
      </div>
    </div>
  )
}

function KeyboardIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2" y="6" width="20" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M8 14h8"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  )
}
