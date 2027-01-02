const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('auth', data => ipcRenderer.invoke('auth', data));
