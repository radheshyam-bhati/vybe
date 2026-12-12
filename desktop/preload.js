const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('vybeDesktop', {
  isDesktop: true,
  platform: process.platform,
  startHostAgent: (sessionConfig) => ipcRenderer.invoke('rc:start-host-agent', sessionConfig),
  stopHostAgent: () => ipcRenderer.invoke('rc:stop-host-agent'),
  validateAndInject: (rawEvent) => ipcRenderer.invoke('rc:validate-and-inject', rawEvent),
  checkAccessibilityPermission: (prompt = false) => ipcRenderer.invoke('rc:check-accessibility', Boolean(prompt)),
  openPermissionSettings: (kind) => ipcRenderer.invoke('rc:open-permission-settings', kind),
  onKillSwitch: (handler) => {
    const listener = () => handler?.();
    ipcRenderer.on('rc:kill-switch', listener);
    return () => ipcRenderer.removeListener('rc:kill-switch', listener);
  },
  notifyIncomingCall: (info) => ipcRenderer.send('vybe:incoming-call', info),
  openExternalAuth: (url) => ipcRenderer.invoke('vybe:open-external-auth', url),
  onAuthCode: (handler) => {
    const listener = (_event, code) => handler?.(code);
    ipcRenderer.on('vybe:auth-code', listener);
    return () => ipcRenderer.removeListener('vybe:auth-code', listener);
  },
});
