const { app, BrowserWindow, dialog, ipcMain, net, powerSaveBlocker, protocol, shell } = require('electron')
const path = require('node:path'), os = require('node:os'), { pathToFileURL } = require('node:url')
const DIST = path.join(__dirname, '..', 'dist'), REPO = 'https://github.com/Trowee/plot_studio'

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }])
if (process.env.PLOT_DATA) app.setPath('userData', process.env.PLOT_DATA)
let win = null, block = null, leaving = false, lang = 'en'
const CLOSE = {
  en: { message: 'A drawing is running', detail: 'If you close the app, drawing stops and the pen may stay on the paper. Press Pause first.', buttons: ['Stay', 'Close anyway'] },
  sr: { message: 'Crtanje je u toku', detail: 'Ako zatvoriš aplikaciju, crtanje staje i olovka može da ostane na papiru. Prvo pritisni Pauza.', buttons: ['Ostani', 'Ipak zatvori'] },
}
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
    dialog.showMessageBox(win, { type: 'warning', ...CLOSE[lang], defaultId: 0, cancelId: 0 }).then(r => { if (r.response === 1) { leaving = true; win.close() } })
  })
  void win.loadURL('app://localhost/')
}
const mine = e => e.senderFrame?.url.startsWith('app://localhost/')
ipcMain.handle('http', async (e, method, url, body, ms) => {
  if (!mine(e) || !['GET', 'POST'].includes(method) || !/^https?:\/\//.test(url)) throw Error('rejected')
  const r = await net.fetch(url, { method, body: body ?? undefined, headers: body === null ? {} : { 'Content-Type': body.startsWith('--') ? 'multipart/form-data; boundary=' + body.slice(2, body.indexOf('\r\n')) : 'application/json' }, signal: AbortSignal.timeout(ms), cache: 'no-store', credentials: 'omit' })
  return { status: r.status, body: await r.text() }
})
ipcMain.handle('ips', () => Object.values(os.networkInterfaces()).flat().filter(a => a.family === 'IPv4' && !a.internal).map(a => a.address))
ipcMain.on('lang', (e, l) => { if (mine(e) && Object.hasOwn(CLOSE, l)) lang = l })
ipcMain.on('awake', (e, on) => {
  if (!mine(e)) return
  if (on && block === null) block = powerSaveBlocker.start('prevent-app-suspension')
  if (!on && block !== null) { powerSaveBlocker.stop(block); block = null }
})
// One click: download the new version, install it silently and reopen the app. The installer is checked against the sha512 in latest.yml. The app translates the messages.
ipcMain.handle('install', async (e, tag) => {
  if (!mine(e) || !/^v\d+\.\d+\.\d+$/.test(tag)) return 'rejected'
  if (!app.isPackaged) return 'Updates only work in the installed app'
  const { autoUpdater } = require('electron-updater')
  autoUpdater.autoDownload = false; autoUpdater.autoInstallOnAppQuit = false; autoUpdater.disableWebInstaller = true
  const base = require('../package.json').testFeed ?? `${REPO}/releases/download/${tag}` // testFeed exists only in test builds, see README
  autoUpdater.setFeedURL({ provider: 'generic', url: base })
  autoUpdater.removeAllListeners('download-progress'); autoUpdater.on('download-progress', p => win?.webContents.send('progress', Math.round(p.percent)))
  try {
    const r = await autoUpdater.checkForUpdates()
    if (!r || !r.isUpdateAvailable) return 'The new version is not ready yet. Try again a bit later'
    await autoUpdater.downloadUpdate()
    setTimeout(() => { leaving = true; autoUpdater.quitAndInstall(true, true) }, 300)
    return ''
  } catch (x) { return 'Update failed: ' + String(x?.message ?? x).split('\n')[0].slice(0, 160) }
})
