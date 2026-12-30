const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('desktop', {
  http: (method, url, body, ms) => ipcRenderer.invoke('http', method, url, body, ms),
  ips: () => ipcRenderer.invoke('ips'),
  awake: on => ipcRenderer.send('awake', !!on),
  lang: l => ipcRenderer.send('lang', l),
  install: async tag => { const err = await ipcRenderer.invoke('install', tag); if (err) throw new Error(err) },
  progress: f => { const h = (_, p) => f(p); ipcRenderer.on('progress', h); return () => ipcRenderer.removeListener('progress', h) },
})
