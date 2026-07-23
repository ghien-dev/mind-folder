/**
 * Icon dùng chung cho thanh công cụ soạn thảo. Cùng một khuôn với icon ở
 * MainToolbar: viewBox 24, nét 1.6, không tô — để hai thanh công cụ trông như
 * cùng một bộ.
 *
 * Riêng B / I / S dùng chữ chứ không dùng hình: mọi trình soạn thảo đều vẽ chúng
 * bằng chữ, nên vẽ thành icon lạ chỉ làm người dùng phải đoán.
 */

interface IconProps {
  size?: number
}

function Svg({ size = 18, children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

export function UndoIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 9h10.5a4.5 4.5 0 0 1 0 9H8" />
      <path d="M7.5 5.5 4 9l3.5 3.5" />
    </Svg>
  )
}

export function RedoIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M20 9H9.5a4.5 4.5 0 0 0 0 9H16" />
      <path d="M16.5 5.5 20 9l-3.5 3.5" />
    </Svg>
  )
}

export function LinkIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M10 13.5a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1.4 1.4" />
      <path d="M14 10.5a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1.4-1.4" />
    </Svg>
  )
}

export function BulletListIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="5" cy="7" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="5" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="5" cy="17" r="1.2" fill="currentColor" stroke="none" />
      <path d="M9.5 7h10M9.5 12h10M9.5 17h10" />
    </Svg>
  )
}

export function OrderedListIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M10 7h9.5M10 12h9.5M10 17h9.5" />
      <path d="M4 5.6 5.4 5v3.6M3.7 8.6h2.6" />
      <path d="M3.6 11.4a1.3 1.3 0 0 1 2.3.8c0 .9-2.3 1.9-2.3 2.6h2.6" />
      <path d="M3.8 16.1h2.1l-1.3 1.5a1.2 1.2 0 1 1-.85 2" />
    </Svg>
  )
}

export function TaskListIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="3.2" y="4.6" width="5" height="5" rx="1.2" />
      <rect x="3.2" y="14.4" width="5" height="5" rx="1.2" />
      <path d="M4.4 7.1 5.5 8.2 7 6.3" />
      <path d="M11 7.1h9.5M11 16.9h9.5" />
    </Svg>
  )
}

export function QuoteIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M5 5.5v13" strokeWidth="2.2" />
      <path d="M9.5 8.5h10M9.5 12h10M9.5 15.5h6.5" />
    </Svg>
  )
}

export function CodeBlockIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
      <path d="M9.5 10 7.5 12l2 2M14.5 10l2 2-2 2" />
    </Svg>
  )
}

export function RuleIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M3.5 12h17" strokeWidth="2" />
      <path d="M6 6.5h12M6 17.5h12" strokeWidth="1.2" opacity="0.45" />
    </Svg>
  )
}

export function TableIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="3.5" y="5" width="17" height="14" rx="2" />
      <path d="M3.5 9.8h17M9.8 9.8V19M3.5 14.4h17" />
    </Svg>
  )
}

export function ClearFormatIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M7 6h11" />
      <path d="M13.5 6 10 18.5" />
      <path d="M6.5 18.5h6" />
      <path d="M15 14l5 5M20 14l-5 5" strokeWidth="1.4" />
    </Svg>
  )
}

export function EmbedIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M7.5 9.5h9M7.5 13h6" />
    </Svg>
  )
}

export function ImageIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="3.5" y="5" width="17" height="14" rx="2.5" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="m4.5 17 4.5-4.5 3.5 3.5 3-2.5 4 3.5" />
    </Svg>
  )
}

export function ExportIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 3.5v10.5" />
      <path d="M8.2 10.3 12 14l3.8-3.7" />
      <path d="M4.5 15.5v2.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2.5" />
    </Svg>
  )
}

export function DownloadIcon(p: IconProps) {
  return <ExportIcon {...p} />
}

export function CopyIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.2" />
      <path d="M15.5 8.5v-2a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2" />
    </Svg>
  )
}

export function EyeIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </Svg>
  )
}

export function ChevronIcon({ size = 12 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}

export function CheckIcon({ size = 14 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m5 12.5 4.5 4.5L19 7" />
    </svg>
  )
}
