// Ponte sicuro tra la pagina e il PC: solo le operazioni sui file del progetto condiviso.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  who: () => ipcRenderer.invoke('aa:who'),
  checkUpdates: () => ipcRenderer.invoke('aa:checkUpdates'),
  savePdf: (name) => ipcRenderer.invoke('aa:savePdf', name),
  savePdfHtml: (html, name) => ipcRenderer.invoke('aa:savePdfHtml', html, name),
  version: () => ipcRenderer.invoke('aa:version'),
  openDialog: () => ipcRenderer.invoke('aa:openDialog'),
  saveDialog: (name) => ipcRenderer.invoke('aa:saveDialog', name),
  read: (file) => ipcRenderer.invoke('aa:read', file),
  write: (file, text) => ipcRenderer.invoke('aa:write', file, text),
  stat: (file) => ipcRenderer.invoke('aa:stat', file),
  conflictCopies: (file, since) => ipcRenderer.invoke('aa:conflicts', file, since),
  archiveCopy: (file, copy) => ipcRenderer.invoke('aa:archive', file, copy),
  heartbeat: (file, id, name, leaving) => ipcRenderer.invoke('aa:heartbeat', file, id, name, leaving),
});
