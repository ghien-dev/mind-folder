/**
 * Kiểm tra markdown đi qua trình soạn thảo rồi quay ra có còn nguyên không.
 * Chạy bằng: npm run test:roundtrip
 *
 * Danh sách extension dưới đây phải luôn khớp với RichTextEditor.tsx — lệch một
 * cái là bài kiểm tra đang kiểm tra một trình soạn thảo không tồn tại.
 */
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true })
const g = globalThis as unknown as Record<string, unknown>
g.window = dom.window
g.document = dom.window.document
// Node 22 đã có navigator sẵn và nó chỉ đọc được — ghi đè bằng defineProperty
Object.defineProperty(globalThis, 'navigator', {
  value: dom.window.navigator,
  configurable: true,
})
g.HTMLElement = dom.window.HTMLElement
g.Element = dom.window.Element
g.Node = dom.window.Node
g.DOMParser = dom.window.DOMParser
g.getComputedStyle = dom.window.getComputedStyle

const { Editor } = await import('@tiptap/core')
const StarterKit = (await import('@tiptap/starter-kit')).default
const Link = (await import('@tiptap/extension-link')).default
const TaskList = (await import('@tiptap/extension-task-list')).default
const TaskItem = (await import('@tiptap/extension-task-item')).default
const Table = (await import('@tiptap/extension-table')).default
const TableRow = (await import('@tiptap/extension-table-row')).default
const TableCell = (await import('@tiptap/extension-table-cell')).default
const TableHeader = (await import('@tiptap/extension-table-header')).default
const CodeBlock = (await import('@tiptap/extension-code-block')).default
const Image = (await import('@tiptap/extension-image')).default
const { Markdown } = await import('tiptap-markdown')
const { NoteEmbedNode } = await import('../src/components/editor/extensions/NoteEmbedNode')
const { PlainText } = await import('../src/components/editor/extensions/PlainText')

// Node view dùng React nên không dựng được ngoài React — bỏ đi, phần đang kiểm
// tra là addStorage (parse/serialize markdown), không phải cách nó hiển thị.
const EmbedForTest = NoteEmbedNode.extend({ addNodeView: undefined })

function makeEditor(content: string) {
  return new Editor({
    element: dom.window.document.body.appendChild(dom.window.document.createElement('div')),
    extensions: [
      StarterKit.configure({ codeBlock: false, text: false, heading: { levels: [1, 2, 3, 4] } }),
      PlainText,
      CodeBlock,
      Link.configure({ openOnClick: false, autolink: true }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      Image.configure({ allowBase64: true }),
      EmbedForTest,
      Markdown.configure({
        html: false,
        tightLists: true,
        bulletListMarker: '-',
        linkify: false,
        breaks: false,
      }),
    ],
    content,
  })
}

function roundtrip(md: string): string {
  const editor = makeEditor(md)
  const out = editor.storage.markdown.getMarkdown()
  editor.destroy()
  return out
}

/** Chữ thuần của tài liệu, bỏ hết dấu định dạng — để so nghĩa chứ không so chuỗi */
function docText(md: string): string {
  const editor = makeEditor(md)
  const text = editor.state.doc.textContent
  editor.destroy()
  return text
}

/**
 * Tài liệu có chứa liên kết thật không.
 *
 * Kiểm tra bằng mark trong model chứ không bằng regex trên chuỗi markdown: câu
 * hỏi ở đây là "đoạn chữ này CÓ NGHĨA là liên kết không", mà chuỗi `[a\](b)`
 * thì nhìn rất giống liên kết trong khi thực ra không phải.
 */
function hasLink(md: string): boolean {
  const editor = makeEditor(md)
  let found = false
  editor.state.doc.descendants((node) => {
    if (node.marks.some((m) => m.type.name === 'link')) found = true
  })
  editor.destroy()
  return found
}

let failed = 0
function check(name: string, input: string, expect: (out: string) => boolean, note = '') {
  let out = ''
  try {
    out = roundtrip(input)
  } catch (e) {
    console.log(`✗ ${name} — NÉM LỖI: ${e instanceof Error ? e.message : String(e)}`)
    failed++
    return
  }
  if (expect(out)) {
    console.log(`✓ ${name}`)
  } else {
    failed++
    console.log(`✗ ${name} ${note}`)
    console.log(`   vào : ${JSON.stringify(input)}`)
    console.log(`   ra  : ${JSON.stringify(out)}`)
  }
}

console.log('--- Round-trip markdown qua trình soạn thảo ---\n')

check(
  'Tiêu đề + đoạn văn',
  '# Tiêu đề\n\nNội dung…\n',
  (o) => o.includes('# Tiêu đề') && o.includes('Nội dung…'),
)

check(
  'Đậm / nghiêng / gạch / mã',
  'Chữ **đậm**, *nghiêng*, ~~gạch~~ và `mã`.',
  (o) => o.includes('**đậm**') && o.includes('*nghiêng*') && o.includes('~~gạch~~') && o.includes('`mã`'),
)

check(
  'Danh sách gạch đầu dòng giữ dấu -',
  '- một\n- hai\n- ba\n',
  (o) => o.includes('- một') && o.includes('- hai') && o.includes('- ba'),
)

check('Danh sách đánh số', '1. một\n2. hai\n', (o) => o.includes('1. một') && o.includes('2. hai'))

check(
  'Ô đánh dấu (task list)',
  '- [ ] chưa xong\n- [x] đã xong\n',
  (o) => o.includes('[ ] chưa xong') && o.includes('[x] đã xong'),
)

check(
  'Bảng GFM',
  '| A | B |\n| --- | --- |\n| 1 | 2 |\n',
  (o) => o.includes('| A') && o.includes('| 1') && o.includes('---'),
)

check(
  'Khối mã mermaid giữ nguyên language tag',
  '```mermaid\nflowchart TD\n  A --> B\n```\n',
  (o) => o.includes('```mermaid') && o.includes('A --> B'),
)

check(
  'Khối mã mindmap giữ nguyên',
  '```mindmap\n# Gốc\n## Nhánh\n```\n',
  (o) => o.includes('```mindmap') && o.includes('# Gốc'),
)

check(
  'Khối mã kanban giữ nguyên',
  '```kanban\n## Cần làm\n- [ ] x\n```\n',
  (o) => o.includes('```kanban'),
)

check(
  'Liên kết',
  'Xem [trang này](https://example.com).',
  (o) => o.includes('[trang này](https://example.com)'),
)

check('Trích dẫn', '> một lời trích\n', (o) => o.includes('> một lời trích'))

check('Đường kẻ ngang', 'trên\n\n---\n\ndưới\n', (o) => /^-{3,}$/m.test(o))

// ---- Phần rủi ro nhất: cú pháp nhúng note của Document ----

check(
  'Nhúng note ![[id]] đứng một mình',
  '![[abc-123]]\n',
  (o) => o.includes('![[abc-123]]') && !o.includes('\\['),
  '(dấu ngoặc bị escape = mọi note nhúng trong tài liệu cũ sẽ hỏng)',
)

check(
  'Nhúng note xen giữa văn bản',
  'Trước\n\n![[note-1]]\n\nSau\n',
  (o) => o.includes('![[note-1]]') && o.includes('Trước') && o.includes('Sau') && !o.includes('\\['),
)

check(
  'Nhiều note nhúng liên tiếp',
  '![[a-1]]\n\n![[b-2]]\n\n![[c-3]]\n',
  (o) => o.includes('![[a-1]]') && o.includes('![[b-2]]') && o.includes('![[c-3]]'),
)

check(
  'Nhúng note dính liền dòng chữ (không có dòng trống)',
  'Mở đầu\n![[note-x]]\nKết thúc\n',
  (o) => o.includes('![[note-x]]') && o.includes('Mở đầu') && o.includes('Kết thúc'),
)

check(
  'Ảnh markdown thật vẫn là ảnh, không bị nhầm thành note nhúng',
  '![mô tả](https://example.com/a.png)\n',
  (o) => o.includes('https://example.com/a.png') && o.includes('mô tả'),
)

check(
  'Ảnh và note nhúng đứng cạnh nhau, không cái nào nuốt cái nào',
  '![ảnh](https://example.com/b.png)\n\n![[note-9]]\n',
  (o) => o.includes('https://example.com/b.png') && o.includes('![[note-9]]'),
)

// ---- Vài dạng khác cũng dễ bị nuốt mất ----

check(
  'Danh sách lồng nhau giữ được cấp',
  '- cha\n  - con\n  - con 2\n- cha 2\n',
  (o) => o.includes('cha') && o.includes('con 2') && /\n\s{2,}- con/.test(o),
)

check(
  'Ký tự tiếng Việt có dấu và emoji',
  'Chào bạn — ăn cơm chưa? 🇻🇳 “nháy kép”\n',
  (o) => o.includes('ăn cơm chưa') && o.includes('🇻🇳'),
)

check(
  'Dấu gạch dưới trong tên biến không thành chữ nghiêng',
  'Biến `snake_case_name` và chữ my_var_name thường.',
  (o) => o.includes('snake_case_name') && o.includes('my_var_name'),
)

check('Autolink thô', 'Ghé https://example.com nhé.', (o) => o.includes('example.com'))

// ---- Dấu ngoặc vuông: phải nguyên văn, nhưng không được đẻ ra liên kết ----

check(
  'Chỉ số mảng không bị thêm dấu \\',
  'Mang theo array[0] nhé',
  (o) => o.trim() === 'Mang theo array[0] nhé',
)

check(
  'Nhãn [TODO] đầu câu giữ nguyên',
  '[TODO] việc cần làm',
  (o) => o.trim() === '[TODO] việc cần làm',
)

check(
  'Wikilink kiểu Obsidian sống sót',
  'Xem [[Ghi chú Obsidian]] nhé',
  (o) => o.trim() === 'Xem [[Ghi chú Obsidian]] nhé',
  '(đây là lý do chính phải nới escape)',
)

check(
  'Liên kết thật vẫn là liên kết',
  'Xem [nhãn](https://a.b) nhé',
  (o) => o.includes('[nhãn](https://a.b)') && hasLink(o),
)

// Ba ca dưới canh đúng chỗ nguy hiểm của việc nới escape: nếu bỏ dấu \ vô tội vạ
// thì chữ thường sẽ tự biến thành liên kết, tức là ĐỔI NGHĨA nội dung người dùng.
// So bằng nghĩa (mark/chữ thuần), không so chuỗi markdown — `[a\](b)` trông y hệt
// một liên kết nhưng thực ra là chữ thường, và đó mới là câu trả lời đúng.
check(
  'Chữ thường [a](b) KHÔNG được biến thành liên kết',
  'Không phải link \\[a\\](b) đâu',
  (o) => !hasLink(o) && docText(o) === 'Không phải link [a](b) đâu' && roundtrip(o) === o,
  '(nếu fail thì DỪNG, đừng nới escape thêm)',
)

check(
  'Định nghĩa reference [foo]: url không bị nuốt mất',
  'Chú thích \\[foo\\]: https://x đây',
  (o) => docText(o) === 'Chú thích [foo]: https://x đây' && roundtrip(o) === o,
)

check(
  'Ô đánh dấu trong chữ thường không thành task list',
  'Ghi chú [x] đã xong rồi',
  (o) => docText(o) === 'Ghi chú [x] đã xong rồi',
)

// ---- Ổn định: chạy 2 vòng phải ra cùng kết quả ----

const doc = [
  '# Tài liệu',
  '',
  'Đoạn có **đậm** và [liên kết](https://a.b).',
  '',
  '- [ ] việc',
  '- [x] xong',
  '',
  '![[embed-1]]',
  '',
  '```mermaid',
  'flowchart TD',
  '  A --> B',
  '```',
  '',
  '> trích',
  '',
].join('\n')

const once = roundtrip(doc)
const twice = roundtrip(once)
if (once === twice) {
  console.log('✓ Ổn định: lưu lại lần 2 không làm nội dung trôi thêm')
} else {
  failed++
  console.log('✗ KHÔNG ổn định — mỗi lần lưu nội dung lại đổi khác')
  console.log('   lần 1:', JSON.stringify(once))
  console.log('   lần 2:', JSON.stringify(twice))
}

console.log(`\n${failed === 0 ? '✅ Tất cả đều đạt' : `❌ ${failed} mục KHÔNG đạt`}`)
process.exit(failed === 0 ? 0 : 1)
