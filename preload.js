const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pet', {
  on: (fn) => ipcRenderer.on('pet', (_e, msg) => fn(msg)),
  mouseOver: (over) => ipcRenderer.send('mouse-over-pet', over),
  showMenu: () => ipcRenderer.send('show-menu'),
  clicked: (state) => ipcRenderer.send('pet-clicked', state),
  dragStart: () => ipcRenderer.send('drag-start'),
  dragEnd: () => ipcRenderer.send('drag-end'),
  pomoRing: () => ipcRenderer.send('pomo-ring'),
  pomoAnswer: (key, done) => ipcRenderer.send('pomo-answer', String(key), !!done),
});
