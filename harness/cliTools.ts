import path from 'node:path'
import type { CliToolId } from '../shared/connectors'
import { createLocalPrograms } from './localPrograms'

/** A cli tool the app knows: the command tasks run with run_command, and the line of the task prompt that says how. */
interface CliTool {
  id: CliToolId
  name: string
  binary: string
  rule: string
}

/** Every cli tool of the directory, in its order. */
export const CLI_TOOLS: CliTool[] = [
  {
    id: 'ego-lite',
    name: 'ego lite',
    binary: 'ego-browser',
    rule: '- 开网页、点按钮、填表、截图、从网站上取数据这类浏览器的活，优先用 ego lite（用户日常用的浏览器）：先用 run_command 跑 `ego-browser skill`，读完它打印的用法再照着做，脚本用 `ego-browser nodejs` 跑。它用的是用户在 ego lite 里登录过的网站，用户能在旁边看着、随时接手；遇到登录、验证码，停下来在结论里写清要用户做什么。',
  },
]

export function createCliTools({ home }: { home: string }) {
  const tools = createLocalPrograms({ file: path.join(home, 'cli-tools.json'), catalog: CLI_TOOLS })
  return {
    view: tools.view,
    setAdded: tools.setAdded,
    rules: async (): Promise<string[]> => (await tools.found()).map(({ cli }) => cli.rule),
  }
}

/** What tasks use; the 连接器 page reads `view` off the whole. */
export type CliTools = Pick<ReturnType<typeof createCliTools>, 'rules'>
