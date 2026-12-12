const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('vybeDesktop', {
  isDesktop: true,
  platform: process.platform,
  startHostAgent: (sessionConfig) => ipcRenderer.invoke('rc:start-host-agent', sessionConfig),
  stopHostAgent: () => ipcRenderer.invoke('rc:stop-host-agent'),
  validateAndInject: (rawEvent) => ipcRenderer.invoke('rc:validate-and-inject', rawEvent),
  checkAccessibilityPermission: () => ipcRenderer.invoke('rc:check-accessibility'),
  onKillSwitch: (handler) => {
    const listener = () => handler?.();
    ipcRenderer.on('rc:kill-switch', listener);
    return () => ipcRenderer.removeListener('rc:kill-switch', listener);
  },
  notifyIncomingCall: (info) => ipcRenderer.send('vybe:incoming-call', info),
});
