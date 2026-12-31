import { expect, test } from 'claude-code/testing'

const reply = (text: string) => ({
  plugin: 'bench', component: 'AssistantMessage', requestId: 'reply', props: { text, isFirstOfReply: true },
} as const)

test('a PR reference in a reply is drawn as a link to the repo of the session', async ($, on) => {
  let drawn = ''
  on('process.run', () => ({ value: { stdout: 'git@github.com:o/r.git\n', stderr: '', exitCode: 0 } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    drawn = e.component === 'AssistantMessage' ? e.props.text : ''
    
    return <Text>{drawn}</Text>
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...reply('PR #57 is ready'), surface: 'terminal' })
  expect(drawn).toBe('PR [#57](https://github.com/o/r/issues/57) is ready')
  await ui.unmount()
})
