import Text from '@tiptap/extension-text'

/** Chỉ những gì cần dùng của MarkdownSerializerState (prosemirror-markdown) */
interface SerializerState {
  esc: (str: string, startOfLine?: boolean) => string
  text: (text: string, escape?: boolean) => void
  options: { escapeExtraCharacters?: RegExp }
}

/**
 * Bản sao esc() của prosemirror-markdown (dist/index.js:821) nhưng BỎ `[` và `]`
 * khỏi lớp ký tự được escape.
 *
 * Mặc định nó thêm `\` trước mọi dấu ngoặc vuông, kể cả khi chúng chỉ là chữ:
 * `array[0]` thành `array\[0\]`, `[[Ghi chú]]` kiểu Obsidian thành
 * `\[\[Ghi chú\]\]`. Hiển thị lại vẫn đúng nên không mất dữ liệu, nhưng file .md
 * xuất ra thì lem nhem và cú pháp wikilink gãy — mà từ khi bỏ ô soạn markdown,
 * file xuất ra chính là thứ duy nhất người dùng còn nhìn thấy.
 *
 * Phải là `function` thường chứ không phải arrow: prosemirror gọi
 * `this.esc(...)` nên `this` cần còn là serializer state.
 */
function escKeepBrackets(this: SerializerState, str: string, startOfLine = false): string {
  str = str.replace(/[`*\\~_]/g, (m, i: number) =>
    m === '_' && i > 0 && i + 1 < str.length && /\w/.test(str[i - 1]) && /\w/.test(str[i + 1])
      ? m
      : '\\' + m,
  )
  // Escape lại đúng những dấu `]` thật sự mở đầu một cú pháp liên kết:
  // `](` và `][` thành liên kết, `]:` thành định nghĩa reference — mà định nghĩa
  // reference thì bị nuốt mất hẳn khi render, tức là mất chữ thật.
  str = str.replace(/\](?=[([:])/g, '\\]')
  if (startOfLine)
    str = str
      .replace(/^(\+[ ]|[\-*>])/, '\\$&')
      .replace(/^(\s*)(#{1,6})(\s|$)/, '$1\\$2$3')
      .replace(/^(\s*\d+)\.\s/, '$1\\. ')
  if (this.options.escapeExtraCharacters)
    str = str.replace(this.options.escapeExtraCharacters, '\\$&')
  return str
}

/**
 * Node `text` mặc định, chỉ khác ở cách escape khi ghi ra markdown.
 *
 * Tráo `state.esc` quanh đúng một lời gọi `state.text()` thay vì vá toàn cục:
 * mọi node khác (liên kết, ảnh, khối mã) vẫn dùng bản escape gốc.
 */
export const PlainText = Text.extend({
  addStorage() {
    return {
      markdown: {
        serialize(state: SerializerState, node: { text?: string }) {
          const orig = state.esc
          state.esc = escKeepBrackets
          try {
            state.text(node.text ?? '')
          } finally {
            state.esc = orig
          }
        },
      },
    }
  },
})
