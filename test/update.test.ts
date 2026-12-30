import { afterEach, expect, it, vi } from 'vitest'

const asset = (name: string) => ({ name, browser_download_url: 'https://github.com/Trowee/plot_studio/releases/download/v99.0.0/' + name })
async function check(status: number, body: string) {
  vi.resetModules()
  const http = vi.fn(async () => ({ status, body }))
  vi.stubGlobal('desktop', { http })
  const { checkUpdate } = await import('../src/platform')
  return { run: checkUpdate, http }
}
afterEach(() => vi.unstubAllGlobals())

it('finds a newer release on GitHub', async () => {
  const { run, http } = await check(200, JSON.stringify({ tag_name: 'v99.0.0', body: '- News', assets: [asset('PlotStudio-99.0.0.apk')] }))
  expect(await run()).toMatchObject({ version: '99.0.0', tag: 'v99.0.0', notes: '- News' })
  expect(http.mock.calls[0]).toContain('https://api.github.com/repos/Trowee/plot_studio/releases/latest')
})
it('says nothing about an older release', async () => { expect(await (await check(200, JSON.stringify({ tag_name: 'v0.0.1', assets: [] }))).run()).toBeNull() })
it('gives a clear message when a web page or an error comes back', async () => {
  await expect((await check(200, '<!doctype html><title>Not a bot?</title>')).run()).rejects.toThrow('The update server is not responding')
  await expect((await check(403, '{}')).run()).rejects.toThrow('The update server is not responding')
})
