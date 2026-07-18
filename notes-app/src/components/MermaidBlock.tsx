import { useEffect, useState } from 'react'
import mermaid from 'mermaid'

mermaid.initialize({ startOnLoad: false, theme: 'neutral', securityLevel: 'strict' })

let seq = 0

export function MermaidBlock({ content }: { content: string }) {
  const [svg, setSvg] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    setError('')
    mermaid
      .render(`mermaid-${++seq}`, content)
      .then((r) => {
        if (active) setSvg(r.svg)
      })
      .catch((e) => {
        if (active) setError(String(e?.message ?? e))
      })
    return () => {
      active = false
    }
  }, [content])

  if (error) return <pre className="diagram-error">{error}</pre>
  return <div className="mermaid-block" dangerouslySetInnerHTML={{ __html: svg }} />
}
