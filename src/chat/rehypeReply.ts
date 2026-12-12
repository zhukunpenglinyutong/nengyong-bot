import type { Element, ElementContent, Root, RootContent } from 'hast'

export function rehypeReply() {
  return (tree: Root): Root => {
    const blocks: RootContent[] = []
    let prose: ElementContent[] = []
    for (const child of tree.children) {
      if (child.type === 'text' && !child.value.trim()) continue
      if (child.type === 'doctype') continue
      if (child.type === 'element' && child.tagName === 'table') {
        alignNumbers(child)
        blocks.push(child)
        prose = []
        continue
      }
      const inline = onlyInline(child)
      if (inline?.tagName === 'a' && String(inline.properties.href).startsWith('app:')) {
        blocks.push({ type: 'element', tagName: 'div', properties: { className: ['reply-app'] }, children: [inline] })
        prose = []
        continue
      }
      if (inline?.tagName === 'strong' && child.type === 'element' && tree.children.length > 1) {
        child.properties.dataLabel = true
      }
      if (!prose.length) {
        blocks.push({ type: 'element', tagName: 'div', properties: { className: ['reply-prose'] }, children: prose })
      }
      prose.push(child)
    }
    return { ...tree, children: blocks }
  }
}

function onlyInline(child: ElementContent) {
  if (child.type !== 'element' || child.tagName !== 'p' || child.children.length !== 1) return
  const [inline] = child.children
  if (inline.type === 'element') return inline
}

const NUMBER = /^[+−-]?[$€£¥￥]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:%|‰)?$/u
const MISSING = /^(?:[–—-]|n\/a)?$/i

function alignNumbers(table: Element) {
  const [header, ...rows] = elements(table).flatMap(elements).map(elements)
  if (!header) return
  header.forEach((heading, column) => {
    if (heading.properties.align) return
    let hasNumber = false
    for (const row of rows) {
      const cell = row[column]
      if (!cell) continue
      const value = textOf(cell).trim()
      if (MISSING.test(value)) continue
      if (!NUMBER.test(value)) return
      hasNumber = true
    }
    if (!hasNumber) return
    heading.properties.align = 'right'
    for (const row of rows) {
      const cell = row[column]
      if (cell) cell.properties.align = 'right'
    }
  })
}

function elements(parent: Element) {
  return parent.children.filter((child): child is Element => child.type === 'element')
}

function textOf(child: ElementContent): string {
  if (child.type === 'text') return child.value
  return child.type === 'element' ? child.children.map(textOf).join('') : ''
}
