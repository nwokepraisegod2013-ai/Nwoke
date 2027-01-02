const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');

const api = require('./api');
const offline = require('./offline');
exports.show = onLogin => {
  const win = new BrowserWindow({
    width: 520, height: 680, title: 'Nwoke', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'login-preload.js'), contextIsolation: true, sandbox: true }
  });
  win.setMenuBarVisibility(false);
  win.loadFile('login.html');
  let done = false, pending = null;

  const enter = user => {
    done = true;
    onLogin(user);
    win.close();
  };

  ipcMain.handle('auth', async (e, { action, name = '', password = '', code = '' }) => {
    if (done || e.sender !== win.webContents) return { error: 'Not allowed.' };
    if (action === 'continue') return pending ? enter(pending) : null;
    try {
      const reply = await api(action, { name, password, code });
      if (action === 'forgot') return reply;
      const user = { uid: reply.uid, name: reply.name };
      offline.remember(user, password, reply.token);
      if (reply.recovery) { pending = user; return { recovery: reply.recovery }; }
      enter(user);
      return {};
    } catch (err) {
      const saved = action === 'login' && err.offline && offline.verify(name, password);
      if (!saved) return { error: err.message };
      api.token(saved.token);
      enter({ uid: saved.uid, name: saved.name });
      return {};
    }
  });
};
