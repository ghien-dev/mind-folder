/**
 * Logo TreeNotes — một cây phân nhánh, gợi đúng thứ app này quản lý.
 *
 * Tách ra file riêng vì có hai chỗ dùng: đầu sidebar, và đoạn gốc của breadcrumb khi
 * màn hình hẹp (lúc đó chữ "TreeNotes" bị giấu đi để nhường chỗ cho phần đuôi đường
 * dẫn, nhưng vẫn phải còn một thứ bấm được để về gốc).
 */
export function TreeLogo({ size = 22, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={`brand-logo ${className}`}
      aria-hidden="true"
    >
      <circle cx="12" cy="4.5" r="2.4" fill="currentColor" />
      <circle cx="5.5" cy="15" r="2.2" fill="currentColor" opacity="0.85" />
      <circle cx="18.5" cy="15" r="2.2" fill="currentColor" opacity="0.85" />
      <path
        d="M12 6.9v3.4M12 10.3C12 12 10 12 8 12.9M12 10.3C12 12 14 12 16 12.9"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  )
}
