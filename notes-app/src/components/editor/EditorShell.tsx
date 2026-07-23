import type { ReactNode } from 'react'
import { EdBar, EdSpacer } from './Toolbar'
import { ExportMenu } from './ExportMenu'

interface EditorShellProps {
  noteId: string
  /** Markdown hiện tại — chỉ để xuất ra, không bao giờ là thứ để gõ vào */
  markdown: string
  /** Nhóm nút riêng của loại note này, xếp từ mép trái */
  tools?: ReactNode
  children: ReactNode
  /** Lớp phụ cho thân editor (vd canvas cần tự quản việc cuộn) */
  bodyClassName?: string
}

/**
 * Khung chung cho trình soạn thảo của MỌI loại note: một thanh công cụ duy nhất
 * trên cùng, thân bên dưới.
 *
 * Quy ước bố cục — bên trái là những nút TÁC ĐỘNG LÊN NỘI DUNG (khác nhau theo
 * loại note), bên phải là lối ra markdown (giống nhau ở mọi loại note). Nhờ vậy
 * đổi từ note văn bản sang sơ đồ hay bảng kanban thì nửa thanh công cụ vẫn đứng
 * yên đúng chỗ cũ, chỉ nửa trái đổi theo việc đang làm.
 *
 * Cố ý KHÔNG có nút chuyển sang chế độ sửa markdown: nội dung chỉ sửa được bằng
 * giao diện, còn markdown là định dạng lưu trữ.
 */
export function EditorShell({ noteId, markdown, tools, children, bodyClassName }: EditorShellProps) {
  return (
    <div className="ed-shell">
      <EdBar>
        {tools}
        <EdSpacer />
        <ExportMenu noteId={noteId} markdown={markdown} />
      </EdBar>
      <div className={`ed-body${bodyClassName ? ` ${bodyClassName}` : ''}`}>{children}</div>
    </div>
  )
}
