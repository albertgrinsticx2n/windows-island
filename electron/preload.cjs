const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('islandBridge', {
  isElectron: true,

  setIgnoreMouseEvents(ignore) {
    ipcRenderer.send('island:set-ignore-mouse', Boolean(ignore));
  },

  setFocusable(focusable) {
    ipcRenderer.send('island:set-focusable', Boolean(focusable));
  },

  setWindowLayout(layout) {
    ipcRenderer.send('island:set-window-layout', layout);
  },

  readConfig(key) {
    return ipcRenderer.invoke('island:read-config', key);
  },

  writeConfig(key, value) {
    return ipcRenderer.invoke('island:write-config', key, value);
  },

  fetchJson(url, headers) {
    return ipcRenderer.invoke('island:fetch-json', { url, headers });
  },

  openDataFolder() {
    ipcRenderer.send('island:open-data-folder');
  },

  hideWindow() {
    ipcRenderer.send('island:hide');
  },

  quitApp() {
    ipcRenderer.send('island:quit');
  },

  onTrayCommand(listener) {
    const handler = (_event, cmd) => listener(cmd);
    ipcRenderer.on('island:tray-command', handler);
    return () => ipcRenderer.removeListener('island:tray-command', handler);
  },

  onQuotaFeedUpdate(listener) {
    const handler = (_event, payload) => listener(payload);
    ipcRenderer.on('island:quota-feed-update', handler);
    return () => ipcRenderer.removeListener('island:quota-feed-update', handler);
  },

  onCodexSessionChanged(listener) {
    const handler = () => listener();
    ipcRenderer.on('island:codex-session-changed', handler);
    return () => ipcRenderer.removeListener('island:codex-session-changed', handler);
  },

  onWindowBlur(listener) {
    const handler = () => listener();
    ipcRenderer.on('island:window-blur', handler);
    return () => ipcRenderer.removeListener('island:window-blur', handler);
  },

  onGameMode(listener) {
    const handler = (_event, active) => listener(Boolean(active));
    ipcRenderer.on('island:game-mode', handler);
    return () => ipcRenderer.removeListener('island:game-mode', handler);
  },

  // Windows native shell & media helpers
  setNativeTaskbarHidden(hidden) {
    return ipcRenderer.invoke('island:set-native-taskbar', Boolean(hidden));
  },

  getRunningWindows() {
    return ipcRenderer.invoke('island:get-running-windows');
  },

  focusWindow(hwnd) {
    return ipcRenderer.invoke('island:focus-window', hwnd);
  },

  animateFocusWindow(hwnd, origin) {
    return ipcRenderer.invoke('island:animate-focus', { hwnd, origin });
  },

  animateMinimizeWindow(hwnd, origin) {
    return ipcRenderer.invoke('island:animate-minimize', { hwnd, origin });
  },

  animateLaunchApp(targetPath, appId, origin) {
    return ipcRenderer.invoke('island:animate-launch', { path: targetPath, appId, origin });
  },

  windowAction(hwnd, action) {
    return ipcRenderer.invoke('island:window-action', { hwnd, action });
  },

  getTopProcesses() {
    return ipcRenderer.invoke('island:get-top-processes');
  },

  killProcess(pid, processName) {
    return ipcRenderer.invoke('island:kill-process', { pid, processName });
  },

  getSystemStats() {
    return ipcRenderer.invoke('island:get-system-stats');
  },

  setSystemVolume(percent) {
    return ipcRenderer.invoke('island:set-volume', percent);
  },

  toggleSystemMute() {
    return ipcRenderer.invoke('island:toggle-mute');
  },

  showDesktop() {
    return ipcRenderer.invoke('island:show-desktop');
  },

  launchApp(target) {
    return ipcRenderer.invoke('island:launch-app', target);
  },

  systemPower(action) {
    return ipcRenderer.invoke('island:system-power', action);
  },

  getMediaSession() {
    return ipcRenderer.invoke('island:get-media-session');
  },

  sendMediaControl(action) {
    return ipcRenderer.invoke('island:media-control', action);
  },

  getAntigravityUsage(forceRefresh) {
    return ipcRenderer.invoke('island:get-antigravity-usage', Boolean(forceRefresh));
  },

  getCodexUsage() {
    return ipcRenderer.invoke('island:get-codex-usage');
  },

  getDetectedEnvProviders() {
    return ipcRenderer.invoke('island:get-env-providers');
  },

  fetchOfficialProviderBalance(mode, apiKey, url) {
    return ipcRenderer.invoke('island:fetch-provider-balance', { mode, apiKey, url });
  },

  getActiveDownloads() {
    return ipcRenderer.invoke('island:get-active-downloads');
  },

  getWallpaperBackdrop() {
    return ipcRenderer.invoke('island:get-wallpaper-backdrop');
  },

  getWindowBounds() {
    return ipcRenderer.invoke('island:get-window-bounds');
  },

  setContentProtection(enabled) {
    return ipcRenderer.invoke('island:set-content-protection', Boolean(enabled));
  },

  captureBackdropRegion(force) {
    return ipcRenderer.invoke('island:capture-backdrop-region', { force: Boolean(force) });
  },

  onWindowBounds(listener) {
    const handler = (_event, bounds) => listener(bounds);
    ipcRenderer.on('island:window-bounds', handler);
    return () => ipcRenderer.removeListener('island:window-bounds', handler);
  },

  searchEverything(query, category) {
    return ipcRenderer.invoke('island:search-query', { query, category });
  },

  listInstalledApps(query, limit) {
    return ipcRenderer.invoke('island:list-installed-apps', { query, limit });
  },

  extractIconsForPaths(paths) {
    return ipcRenderer.invoke('island:extract-icons', paths);
  },

  reindexSearch() {
    return ipcRenderer.invoke('island:search-reindex');
  },

  openSearchItem(item) {
    return ipcRenderer.invoke('island:search-open', item);
  },

  revealSearchItem(filePath) {
    return ipcRenderer.invoke('island:search-reveal', filePath);
  },
});
