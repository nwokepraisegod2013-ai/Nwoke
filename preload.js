const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('nwoke', {
  cmd: (name, arg) => ipcRenderer.send('cmd', name, arg),
  suggest: text => ipcRenderer.invoke('suggest', text),
  search: q => ipcRenderer.invoke('search', q),
  chat: payload => ipcRenderer.invoke('chat', payload),
  backgrounds: () => ipcRenderer.invoke('backgrounds'),
  onState: fn => ipcRenderer.on('state', (_e, s) => fn(s)),
  onOpen: fn => ipcRenderer.on('open', (_e, name) => fn(name)),
  onFocus: fn => ipcRenderer.on('focus', () => fn())
});
