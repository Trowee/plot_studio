const { app, BrowserWindow, dialog, ipcMain, net, powerSaveBlocker, protocol, shell } = require('electron')
const path = require('node:path'), os = require('node:os'), { pathToFileURL } = require('node:url')
const DIST = path.join(__dirname, '..', 'dist'), REPO = 'https://git.nnstdios.com/Trowe/plot_studio'

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }])
if (process.env.PLOT_DATA) app.setPath('userData', process.env.PLOT_DATA)
let win = null, block = null, leaving = false
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
  app.setAppUserModelId('com.nnstdios.plotstudio')
  app.whenReady().then(() => {
    protocol.handle('app', r => {
      const f = path.normalize(path.join(DIST, decodeURIComponent(new URL(r.url).pathname).replace(/^\/$/, '/index.html')))
      return f.startsWith(DIST + path.sep) ? net.fetch(pathToFileURL(f).toString()) : new Response('', { status: 404 })
    })
    open()
  })
  app.on('window-all-closed', () => app.quit())
}

function open() {
  win = new BrowserWindow({
    width: 1240, height: 860, minWidth: 380, minHeight: 600, show: false, autoHideMenuBar: true, title: 'Plot Studio', icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, backgroundThrottling: false },
  })
  win.removeMenu(); win.once('ready-to-show', () => win.show())
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) void shell.openExternal(url); return { action: 'deny' } })
  win.webContents.on('will-navigate', e => e.preventDefault())
  win.webContents.session.setPermissionRequestHandler((_, what, ok) => ok(what === 'notifications'))
  win.on('close', e => {
    if (block === null || leaving) return
    e.preventDefault()
    dialog.showMessageBox(win, { type: 'warning', message: 'Crtanje je u toku', detail: 'Ako zatvoriš aplikaciju, crtanje staje i olovka može da ostane na papiru. Prvo pritisni Pauza.', buttons: ['Ostani', 'Ipak zatvori'], defaultId: 0, cancelId: 0 }).then(r => { if (r.response === 1) { leaving = true; win.close() } })
  })
  void win.loadURL('app://localhost/')
}
const mine = e => e.senderFrame?.url.startsWith('app://localhost/')
ipcMain.handle('http', async (e, method, url, body, ms) => {
  if (!mine(e) || !['GET', 'POST'].includes(method) || !/^https?:\/\//.test(url)) throw Error('odbijeno')
  const r = await net.fetch(url, { method, body: body ?? undefined, headers: body === null ? {} : { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(ms), cache: 'no-store', credentials: 'omit' })
  return { status: r.status, body: await r.text() }
})
ipcMain.handle('ips', () => Object.values(os.networkInterfaces()).flat().filter(a => a.family === 'IPv4' && !a.internal).map(a => a.address))
ipcMain.on('awake', (e, on) => {
  if (!mine(e)) return
  if (on && block === null) block = powerSaveBlocker.start('prevent-app-suspension')
  if (!on && block !== null) { powerSaveBlocker.stop(block); block = null }
})
// Jedan klik: skini novu verziju, tiho je instaliraj i ponovo otvori aplikaciju. Instaler se proverava po sha512 iz latest.yml.
ipcMain.handle('install', async (e, tag) => {
  if (!mine(e) || !/^v\d+\.\d+\.\d+$/.test(tag)) return 'odbijeno'
  if (!app.isPackaged) return 'Ažuriranje radi samo u instaliranoj aplikaciji'
  const { autoUpdater } = require('electron-updater')
  autoUpdater.autoDownload = false; autoUpdater.autoInstallOnAppQuit = false; autoUpdater.disableWebInstaller = true
  const base = require('../package.json').probniIzvor ?? `${REPO}/releases/download/${tag}` // probniIzvor postoji samo u probnim izdanjima, vidi README
  autoUpdater.setFeedURL({ provider: 'generic', url: base })
  autoUpdater.removeAllListeners('download-progress'); autoUpdater.on('download-progress', p => win?.webContents.send('progress', Math.round(p.percent)))
  try {
    const r = await autoUpdater.checkForUpdates()
    if (!r || !r.isUpdateAvailable) return 'Nova verzija još nije spremna. Probaj malo kasnije'
    await autoUpdater.downloadUpdate()
    setTimeout(() => { leaving = true; autoUpdater.quitAndInstall(true, true) }, 300)
    return ''
  } catch (x) { return 'Ažuriranje nije uspelo: ' + String(x?.message ?? x).split('\n')[0].slice(0, 160) }
})
