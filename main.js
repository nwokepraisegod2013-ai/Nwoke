const { app, BrowserWindow, WebContentsView, ipcMain, session, shell, Menu, dialog, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');

const TOP = 88; // height of tabs + toolbar
const ENGINES = {
  google: 'https://www.google.com/search?q=',
  bing: 'https://www.bing.com/search?q=',
  duckduckgo: 'https://duckduckgo.com/?q='
};
let store = { history: [], bookmarks: [], downloads: [], searches: [], engine: 'google' };
const windows = new Map(); // toolbar webContents id -> window state
let file, profile, nextId = 1;
require('./ai')(windows, (s, q) => {
  if (s.private) return;
  store.searches = [q, ...store.searches.filter(x => x !== q)].slice(0, 20);
  saveAll();
});

const api = require('./api');
const merge = require('./merge');
let syncTimer, syncing = null, unsynced = false, base = {};
function upload() {
  clearTimeout(syncTimer);
  if (!profile) return Promise.resolve();
  syncing ||= (async () => {
    const { downloads, ...current } = store;
    const sent = JSON.parse(JSON.stringify(current));
    try {
      const { data } = await api('sync', { base, data: sent });
      const { downloads: latest, ...now } = store;
      store = { ...merge(sent, now, data), downloads: latest };
      base = data;
      unsynced = false;
      fs.writeFileSync(file, JSON.stringify(store));
      fs.writeFileSync(file + '.base', JSON.stringify(base));
      windows.forEach(send);
    } catch (err) { console.error('Sync failed:', err.message); }
    syncing = null;
  })();
  return syncing;
}
const save = () => {
  fs.writeFileSync(file, JSON.stringify(store));
  unsynced = true;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(upload, 5000);
};
app.on('before-quit', e => {
  if (!unsynced) return;
  e.preventDefault();
  Promise.race([upload(), new Promise(r => setTimeout(r, 4000))]).finally(() => { unsynced = false; app.quit(); });
});
async function deleteAccount(s) {
  const { response } = await dialog.showMessageBox(s.win, {
    type: 'warning', buttons: ['Cancel', 'Delete account'], defaultId: 0, cancelId: 0,
    message: 'Delete your account and synced data? This cannot be undone.'
  });
  if (response !== 1) return;
  try { await api('delete'); } catch (err) { return dialog.showErrorBox('Nwoke', err.message); }
  require('./offline').forget(profile.email);
  fs.rmSync(file, { force: true });
  fs.rmSync(file + '.base', { force: true });
  profile = null;
  unsynced = false;
  app.relaunch();
  app.quit();
}
const saveAll = () => { save(); windows.forEach(send); };

function toURL(text) {
  const t = text.trim();
  if (/^https?:\/\//i.test(t)) return t;
  if (/^(localhost|[\w-]+(\.[\w-]+)+)(:\d+)?(\/\S*)?$/i.test(t)) return 'https://' + t;
  return (ENGINES[store.engine] || ENGINES.google) + encodeURIComponent(t);
}

function send(s) {
  if (s.win.isDestroyed()) return;
  const wc = s.tabs.get(s.active)?.webContents;
  const start = !!s.tabs.get(s.active)?.start;
  s.win.webContents.send('state', {
    atStart: start,
    private: s.private,
    user: profile.name,
    active: s.active,
    tabs: [...s.tabs].map(([id, v]) => ({ id, title: v.webContents.getTitle() || 'New tab' })),
    url: start ? '' : wc?.getURL() || '',
    loading: wc?.isLoading() || false,
    back: !start && !!wc?.getURL(),
    forward: start || wc?.navigationHistory.canGoForward() || false,
    store
  });
}

function layout(s) {
  const { width, height } = s.win.getContentBounds();
  s.tabs.forEach((v, id) => {
    v.setBounds({ x: 0, y: TOP + (s.drop || 0), width, height: height - TOP - (s.drop || 0) });
    v.setVisible(id === s.active && !s.panel && !v.start && (v.webContents.getURL() !== '' || v.opening));
  });
}

function select(s, id) { s.active = id; s.panel = false; layout(s); send(s); }

function newTab(s, url) {
  const view = new WebContentsView({
    webPreferences: { sandbox: true, contextIsolation: true, partition: s.partition }
  });
  const id = nextId++, wc = view.webContents;
  s.tabs.set(id, view);
  s.win.contentView.addChildView(view);
  view.setBackgroundColor('#ffffff');
  contextMenu(s, wc);
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) newTab(s, url);
    return { action: 'deny' };
  });
  const update = () => { layout(s); send(s); };
  ['did-start-loading', 'did-stop-loading', 'page-title-updated', 'did-navigate-in-page'].forEach(e => wc.on(e, update));
  wc.on('did-navigate', (_e, u) => {
    if (!s.private && /^https?:/.test(u)) {
      store.history.unshift({ url: u, title: u, time: Date.now() });
      store.history = store.history.slice(0, 500);
      save();
    }
    update();
  });
  wc.on('page-title-updated', (_e, title) => {
    const h = store.history.find(x => x.url === wc.getURL());
    if (h && !s.private) { h.title = title; save(); }
  });
  wc.on('did-fail-load', (_e, code, reason, _u, isMain) => {
    if (isMain && code !== -3) wc.executeJavaScript('document.body.textContent = ' + JSON.stringify('This page could not be opened. ' + reason)).catch(() => {});
  });
  wc.on('page-favicon-updated', (_e, icons) => {
    const icon = icons.find(i => i.startsWith('https://'));
    if (s.private || !icon || !/^https?:/.test(wc.getURL())) return;
    store.icons ||= {};
    store.icons[new URL(wc.getURL()).hostname.replace(/^www\./, '')] = icon;
    saveAll();
  });
  if (url) { view.opening = true; wc.loadURL(url).catch(() => {}); }
  select(s, id);
}

function closeTab(s, id) {
  const view = s.tabs.get(id);
  if (!view) return;
  s.tabs.delete(id);
  s.win.contentView.removeChildView(view);
  view.webContents.close();
  if (!s.tabs.size) return s.win.close();
  select(s, s.active === id ? [...s.tabs.keys()].pop() : s.active);
}

function goBack(s) {
  const view = s.tabs.get(s.active);
  if (!view || view.start) return;
  const history = view.webContents.navigationHistory;
  if (history.canGoBack()) return history.goBack();
  view.start = true; // return to the home or results page
  layout(s); send(s);
}

function goForward(s) {
  const view = s.tabs.get(s.active);
  if (!view) return;
  if (view.start) { view.start = false; layout(s); return send(s); }
  view.webContents.navigationHistory.goForward();
}

function reload(s) {
  const view = s.tabs.get(s.active);
  if (view && !view.start) view.webContents.reload();
}

async function choosePicture(s) {
  const pick = await dialog.showOpenDialog(s.win, {
    properties: ['openFile'],
    filters: [{ name: 'Pictures', extensions: ['jpg', 'jpeg', 'png'] }]
  });
  if (pick.canceled) return;
  const image = nativeImage.createFromPath(pick.filePaths[0]);
  if (image.isEmpty()) return dialog.showErrorBox('Nwoke', 'That picture could not be opened.');
  const { width, height } = image.getSize();
  const side = Math.min(width, height);
  const square = image.crop({ x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), width: side, height: side });
  store.avatar = 'data:image/jpeg;base64,' + square.resize({ width: 160, height: 160 }).toJPEG(85).toString('base64');
  saveAll();
}

function guard(ses, isPrivate) {
  ses.setPermissionRequestHandler((_wc, permission, done) => done(permission === 'fullscreen'));
  ses.on('will-download', (_e, item) => {
    item.once('done', (_ev, status) => {
      if (isPrivate) return;
      store.downloads.unshift({ title: item.getFilename(), path: item.getSavePath(), status });
      saveAll();
    });
  });
}

function createWindow(isPrivate = false) {
  const partition = isPrivate ? 'private-' + Date.now() : profile.partition;
  guard(session.fromPartition(partition), isPrivate);
  const win = new BrowserWindow({
    width: 1200, height: 800, minWidth: 600, title: 'Nwoke',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0a0f13', symbolColor: '#f6f3ec', height: 40 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true }
  });
  const s = { win, partition, private: isPrivate, tabs: new Map(), active: 0, panel: false };
  const key = win.webContents.id;
  windows.set(key, s);
  win.setMenuBarVisibility(false);
  contextMenu(s, win.webContents);
  win.loadFile('index.html');
  win.webContents.once('did-finish-load', () => newTab(s));
  win.on('resize', () => layout(s));
  win.on('closed', () => {
    s.tabs.forEach(v => { if (!v.webContents.isDestroyed()) v.webContents.close(); });
    windows.delete(key);
  });
}

ipcMain.handle('backgrounds', () => {
  try {
    return fs.readdirSync(path.join(__dirname, 'backgrounds')).filter(n => /\.(jpe?g|png|webp)$/i.test(n)).sort();
  } catch { return []; }
});

ipcMain.on('cmd', (e, name, arg) => {
  const s = windows.get(e.sender.id);
  if (!s) return;
  const wc = s.tabs.get(s.active)?.webContents;
  const actions = {
    go: () => {
      const text = arg.trim();
      if (!text) return;
      const url = toURL(text);
      if (!s.private && url.startsWith(ENGINES[store.engine]) && !text.startsWith('http')) {
        store.searches = [text, ...store.searches.filter(q => q !== text)].slice(0, 20);
        save();
      }
      const view = s.tabs.get(s.active);
      if (view.start || s.panel) wc.once('did-navigate', () => { wc.navigationHistory.clear(); send(s); });
      view.start = false;
      s.panel = false;
      view.opening = true;
      wc.loadURL(url).catch(() => {});
      layout(s);
    },
    menu: () => Menu.buildFromTemplate([
      { label: 'New tab', click: () => newTab(s) },
      { label: 'New private window', click: () => createWindow(true) },
      { label: 'Sign out (' + profile.name + ')', click: () => { app.relaunch(); app.quit(); } },
      { type: 'separator' },
      ...['bookmarks', 'history', 'downloads'].map(n => ({
        label: n[0].toUpperCase() + n.slice(1), click: () => s.win.webContents.send('open', n)
      }))
    ]).popup({ window: s.win }),
    back: () => goBack(s),
    forward: () => goForward(s),
    reload: () => reload(s),
    newTab: () => newTab(s),
    select: () => select(s, arg),
    close: () => closeTab(s, arg),
    panel: () => { s.panel = arg; layout(s); send(s); },
    drop: () => { s.drop = Math.min(Number(arg) || 0, 300); layout(s); },
    private: () => createWindow(true),
    bookmark: () => {
      const url = wc.getURL();
      if (!url) return;
      const i = store.bookmarks.findIndex(b => b.url === url);
      if (i >= 0) store.bookmarks.splice(i, 1);
      else store.bookmarks.unshift({ url, title: wc.getTitle() });
      saveAll();
    },
    engine: () => { if (ENGINES[arg] || arg === 'nwoke') { store.engine = arg; saveAll(); } },
    clear: () => { store.history = []; store.searches = []; saveAll(); },
    showFile: () => shell.showItemInFolder(arg),
    profile: () => Menu.buildFromTemplate([
      { label: profile.name, enabled: false },
      { label: 'Change profile picture', click: () => choosePicture(s) },
      { label: 'Remove picture', enabled: !!store.avatar, click: () => { store.avatar = ''; saveAll(); } },
      { type: 'separator' },
      { label: 'Sign out', click: () => { app.relaunch(); app.quit(); } },
      { label: 'Delete account…', click: () => deleteAccount(s) }
    ]).popup({ window: s.win })
  };
  actions[name]?.();
});

function contextMenu(s, wc) {
  wc.on('context-menu', (_e, p) => {
    const link = /^https?:/i.test(p.linkURL) ? [
      { label: 'Open link in new tab', click: () => newTab(s, p.linkURL) },
      { type: 'separator' }
    ] : [];
    Menu.buildFromTemplate([
      ...link,
      { label: 'Back', click: () => goBack(s) },
      { label: 'Forward', click: () => goForward(s) },
      { label: 'Reload', click: () => reload(s) },
      { type: 'separator' },
      ...['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll'].map(role => ({ role })),
      { type: 'separator' },
      { label: 'New tab', click: () => newTab(s) },
      { label: 'Close tab', click: () => closeTab(s, s.active) },
      { label: 'New private window', click: () => createWindow(true) },
      { label: 'Quit Nwoke', click: () => app.quit() }
    ]).popup({ window: s.win });
  });
}

function buildMenu() {
  const run = fn => () => {
    const s = [...windows.values()].find(x => x.win.isFocused());
    if (s) fn(s);
  };
  const item = (label, accelerator, fn) => ({ label, accelerator, click: run(fn) });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Nwoke', submenu: [
      item('New tab', 'CmdOrCtrl+T', s => newTab(s)),
      item('Close tab', 'CmdOrCtrl+W', s => closeTab(s, s.active)),
      item('New private window', 'CmdOrCtrl+Shift+N', () => createWindow(true)),
      item('Reload page', 'CmdOrCtrl+R', reload),
      item('Reload (F5)', 'F5', reload),
      item('Back', 'Alt+Left', goBack),
      item('Forward', 'Alt+Right', goForward),
      item('Address bar', 'CmdOrCtrl+L', s => { s.win.webContents.focus(); s.win.webContents.send('focus'); }),
      { role: 'quit' }
    ] },
    { role: 'editMenu' }
  ]));
}

if (!app.requestSingleInstanceLock()) app.exit();
app.whenReady().then(() => {
  buildMenu();
  require('./accounts').show(user => {
    profile = { uid: user.uid, name: user.name, email: user.email, partition: 'persist:nwoke-' + user.uid };
    file = path.join(app.getPath('userData'), `nwoke-${user.uid}.json`);
    try { store = { ...store, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch {}
    try { base = JSON.parse(fs.readFileSync(file + '.base', 'utf8')); } catch {}
    createWindow();
    upload();
    setInterval(upload, 60000);
    if (app.isPackaged) require('electron-updater').autoUpdater.checkForUpdatesAndNotify().catch(() => {});
  });
});
app.on('window-all-closed', () => app.quit());
