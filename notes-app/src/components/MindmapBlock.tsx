import { useEffect, useRef } from 'react'
import { Transformer } from 'markmap-lib'
import { Markmap } from 'markmap-view'
import { toMarkmapOutline } from '../plugins/mindmap/model'

const transformer = new Transformer()

export function MindmapBlock({ content }: { content: string }) {
  const svgRef = useRef<SVGSVGElement>(null)
  const mmRef = useRef<Markmap>()

  useEffect(() => {
    if (!svgRef.current) return
    const { root } = transformer.transform(toMarkmapOutline(content))
    if (!mmRef.current) {
      mmRef.current = Markmap.create(svgRef.current, { autoFit: true }, root)
    } else {
      mmRef.current.setData(root)
      mmRef.current.fit()
    }
  }, [content])

  useEffect(
    () => () => {
      mmRef.current?.destroy()
      mmRef.current = undefined
    },
    [],
  )

  return <svg ref={svgRef} className="mindmap-svg" />
}
