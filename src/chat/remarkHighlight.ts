import { highlightParts } from '../../shared/chatSearch'

interface MdastNode {
  type: string
  value?: string
  children?: MdastNode[]
  data?: { hName?: string; hProperties?: Record<string, string> }
}

/** Remark plugin that wraps matched search tokens in mdast text nodes as `<mark data-search-match>` elements. */
export function remarkHighlight(tokens: readonly string[]) {
  return () => (tree: MdastNode) => {
    if (tokens.length === 0) return
    visit(tree, tokens)
  }
}

function visit(node: MdastNode, tokens: readonly string[]) {
  if (!node.children) return
  const next: MdastNode[] = []
  let isChanged = false

  for (const child of node.children) {
    if (child.type === 'text' && typeof child.value === 'string') {
      const parts = highlightParts(child.value, tokens)
      if (parts.some((part) => part.marked)) {
        isChanged = true
        for (const part of parts) {
          next.push(
            part.marked
              ? {
                  type: 'searchMatch',
                  data: { hName: 'mark', hProperties: { 'data-search-match': '' } },
                  children: [{ type: 'text', value: part.text }],
                }
              : { type: 'text', value: part.text },
          )
        }
        continue
      }
    }
    visit(child, tokens)
    next.push(child)
  }

  if (isChanged) node.children = next
}
