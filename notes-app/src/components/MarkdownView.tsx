import { isValidElement, type ReactElement } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { fencePlugin } from '../plugins/registry'
import { NoteEmbed } from './NoteEmbed'

const EMBED_LINE = /^(!\[\[[^\]\n]+\]\])[ \t]*$/m

interface MarkdownViewProps {
  markdown: string
  /** Cho phép cú pháp nhúng note ![[id]] (dùng trong Document) */
  embeds?: boolean
}

export function MarkdownView({ markdown, embeds = false }: MarkdownViewProps) {
  if (embeds) {
    const parts = markdown.split(EMBED_LINE)
    return (
      <div className="markdown-body">
        {parts.map((part, i) => {
          const match = part.match(/^!\[\[([^\]\n]+)\]\][ \t]*$/)
          if (match) return <NoteEmbed key={i} noteId={match[1].trim()} />
          if (!part.trim()) return null
          return <MarkdownChunk key={i} markdown={part} />
        })}
      </div>
    )
  }
  return (
    <div className="markdown-body">
      <MarkdownChunk markdown={markdown} />
    </div>
  )
}

function MarkdownChunk({ markdown }: { markdown: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        // Fenced code block có language tag do plugin đảm nhiệm (mermaid, mindmap, kanban...)
        // sẽ được render inline thay vì hiển thị dạng code.
        pre({ children, ...props }) {
          const child = Array.isArray(children) ? children[0] : children
          if (isValidElement(child)) {
            const el = child as ReactElement<{ className?: string; children?: unknown }>
            const lang = /language-(\w+)/.exec(el.props.className ?? '')?.[1]
            const plugin = lang ? fencePlugin(lang) : undefined
            if (plugin) {
              return (
                <div className="fence-embed">
                  <plugin.Embed content={String(el.props.children ?? '')} />
                </div>
              )
            }
          }
          return <pre {...props}>{children}</pre>
        },
      }}
    >
      {markdown}
    </ReactMarkdown>
  )
}
