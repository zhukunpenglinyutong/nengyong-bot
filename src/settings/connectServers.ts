import type { McpServerView } from '../../shared/bridge'
import { strings } from '../../shared/strings'
import { connectorOf } from './connectorEntries'
import type { Connectors } from './useConnectors'

/**
 * Adds the servers `names` of `config` and logs in to those that ask for it; the ones that still do not work are taken
 * out again, so nothing broken is left behind, and the first of them is what it throws.
 */
export async function connectServers(
  connectors: Connectors,
  config: string,
  names: string[],
  onLogin: (name: string) => void,
): Promise<McpServerView[]> {
  let view = await connectors.addServers(config)
  for (const name of names) {
    if (view.servers.find((server) => server.name === name)?.kind !== 'needsLogin') continue
    onLogin(connectorOf(name)?.name ?? name)
    try {
      view = await connectors.logInToServer(name)
    } catch (error) {
      await connectors.removeServer(name)
      throw error
    }
  }
  const added = view.servers.filter((server) => names.includes(server.name))
  const broken = added.filter((server) => server.kind !== 'ready')
  for (const server of broken) await connectors.removeServer(server.name)
  const [first] = broken
  if (first)
    throw new Error(
      strings().connectors.detail.failed(
        connectorOf(first.name)?.name ?? first.name,
        first.kind === 'failed' ? first.message : strings().connectors.page.needsLogin,
      ),
    )
  return added
}
