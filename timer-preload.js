// for the Timer settings window: read and change the focus timer's settings
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('timer', {
  get: () => ipcRenderer.invoke('timer:get'),
  set: (patch) => ipcRenderer.send('timer:set', patch),
  action: (what) => ipcRenderer.send('timer:action', what),
  preview: (pack) => ipcRenderer.send('timer:preview', pack),
  onUpdate: (fn) => ipcRenderer.on('timer:update', (_e, snap) => fn(snap)),
});
