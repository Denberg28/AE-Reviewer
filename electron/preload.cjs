const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isDesktop: true,
  platform: process.platform,
  minimize: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('window:toggleMaximize'),
  isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  close: () => ipcRenderer.invoke('window:close'),
  onMaximizedChange: (cb) => {
    const handler = (_event, isMax) => cb(isMax);
    ipcRenderer.on('window:maximized', handler);
    return () => ipcRenderer.removeListener('window:maximized', handler);
  },
  loadStore: () => ipcRenderer.invoke('store:load'),
  saveStore: (data) => ipcRenderer.invoke('store:save', data),
  getStorePath: () => ipcRenderer.invoke('store:getPath'),
  printReport: () => ipcRenderer.invoke('app:print'),
  exportFile: (opts) => ipcRenderer.invoke('dialog:exportFile', opts),
  importDataset: () => ipcRenderer.invoke('dialog:importDataset'),
  exportJson: (defaultName, content) => ipcRenderer.invoke('dialog:exportJson', { defaultName, content }),
  importJson: () => ipcRenderer.invoke('dialog:importJson'),
  fetchSyncBank: (url) => ipcRenderer.invoke('sync:fetchBank', url),
});
