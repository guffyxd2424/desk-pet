// for the Sound window: pick a sound pack, set the volume, hear a preview
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('sounds', {
  get: () => ipcRenderer.invoke('sound:get'),
  set: (patch) => ipcRenderer.send('sound:set', patch),
  preview: (pack, moment) => ipcRenderer.send('sound:preview', pack, moment),
});
