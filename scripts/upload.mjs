// node scripts/upload.mjs FILE... : attaches files to the release (API, ID and TOKEN from the environment). An older copy of the same file is replaced.
import { openAsBlob } from 'node:fs'
import { basename } from 'node:path'
const { API, ID, TOKEN } = process.env, headers = { Authorization: 'token ' + TOKEN }
async function call(method, path, body) {
  const r = await fetch(`${API}/releases/${ID}/assets${path}`, { method, headers, body })
  if (!r.ok) throw Error(`${method} ${path}: ${r.status} ${await r.text()}`)
  return r.status === 204 ? null : r.json()
}
const old = await call('GET', '')
for (const f of process.argv.slice(2)) {
  const name = basename(f), form = new FormData()
  for (const a of old) if (a.name === name) await call('DELETE', '/' + a.id)
  form.append('attachment', await openAsBlob(f), name)
  const a = await call('POST', '?name=' + encodeURIComponent(name), form)
  console.log(name, a.size)
}
