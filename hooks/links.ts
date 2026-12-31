import type { Register } from 'claude-code'
import { linkReferences, repoFromRemote } from './lib/link-references.mjs'

export const register: Register = on => {
  let repo: string | null = null

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    try {
      const { stdout } = await $.process.run(['git', 'remote', 'get-url', 'origin'], { cwd: e.cwd })
      repo = repoFromRemote(stdout)
    } catch {
      repo = null
    }
    return started
  })

  on('ui.render', { component: 'AssistantMessage' }, ($, e, next) => {
    const text = linkReferences(e.props.text, repo)
    return text === e.props.text ? next(e) : next({ ...e, props: { ...e.props, text } })
  })
}
