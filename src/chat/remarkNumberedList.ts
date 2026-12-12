import type { ListItem, Root, RootContent } from 'mdast'

export function remarkNumberedList() {
  return (tree: Root): Root => {
    const children: RootContent[] = []
    for (let index = 0; index < tree.children.length; index++) {
      const paragraph = tree.children[index]
      const first = numberedItem(paragraph)
      if (!first) {
        children.push(paragraph)
        continue
      }
      const items = [first.item]
      while (index + 1 < tree.children.length) {
        const next = numberedItem(tree.children[index + 1])
        if (!next || next.number !== first.number + items.length) break
        items.push(next.item)
        index++
      }
      if (items.length === 1) children.push(paragraph)
      else children.push({ type: 'list', ordered: true, start: first.number, children: items })
    }
    return { ...tree, children }
  }
}

function numberedItem(node: RootContent): { number: number; item: ListItem } | undefined {
  if (node.type !== 'paragraph') return
  const [lead, ...rest] = node.children
  if (lead?.type !== 'strong') return
  const [text, ...tail] = lead.children
  if (text?.type !== 'text') return
  const match = /^([1-9]\d{0,2})\.[ \t]+(?=\S)/.exec(text.value)
  if (!match) return
  const title = { ...lead, children: [{ ...text, value: text.value.slice(match[0].length) }, ...tail] }
  return {
    number: Number(match[1]),
    item: { type: 'listItem', children: [{ ...node, children: [title, ...rest] }] },
  }
}
