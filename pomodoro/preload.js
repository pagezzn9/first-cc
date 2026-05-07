const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pomodoroAPI', {
  getAppPath: () => ipcRenderer.invoke('get-app-path'),
  notify: (title, body) => ipcRenderer.send('notify', title, body),
  updateTrayTitle: (title) => ipcRenderer.send('update-tray-title', title),
  onTrayStartFocus: (callback) => ipcRenderer.on('tray-start-focus', callback),
  onTrayStartBreak: (callback) => ipcRenderer.on('tray-start-break', callback)
});
