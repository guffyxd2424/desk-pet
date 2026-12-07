// for the to-do window and the "today" card above the pet
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('todo', {
  get: () => ipcRenderer.invoke('todo:get'),
  onUpdate: (fn) => ipcRenderer.on('todo:update', (_e, snap) => fn(snap)),
  addLink: (text) => ipcRenderer.invoke('todo:add-link', text),
  addFile: () => ipcRenderer.invoke('todo:add-file'),
  remove: (id) => ipcRenderer.send('todo:remove', id),
  setCols: (id, tab, cols) => ipcRenderer.send('todo:set-cols', id, tab, cols),
  mark: (key) => ipcRenderer.send('todo:mark', key),
  unhideAll: () => ipcRenderer.send('todo:unhide-all'),
  setLead: (m) => ipcRenderer.send('todo:set-lead', m),
  open: () => ipcRenderer.send('todo:open'),
  refresh: () => ipcRenderer.invoke('todo:refresh'),
  help: (which) => ipcRenderer.send('todo:help', which),
  close: () => ipcRenderer.send('agenda:close'),
  hover: (on) => ipcRenderer.send('agenda:hover', on),
  size: (h) => ipcRenderer.send('agenda:size', h),
});
