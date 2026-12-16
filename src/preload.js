const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  load: () => ipcRenderer.invoke('store:load'),
  save: (data) => ipcRenderer.invoke('store:save', data),
  call: (payload) => ipcRenderer.invoke('chat:call', payload),
  openUrl: (url) => ipcRenderer.invoke('open:url', url)
});
