const { ipcMain } = require('electron');
const api = require('./api');

module.exports = (windows, record) => {
  ipcMain.handle('suggest', async (e, text) => {
    const s = windows.get(e.sender.id);
    if (!s || s.private || /[@\/]/.test(text)) return [];
    try { return (await api('suggest', { text })).list; } catch { return []; }
  });
  ipcMain.handle('chat', async (e, payload) => {
    if (!windows.has(e.sender.id)) return { error: 'Not allowed.' };
    try { return await api('chat', payload); } catch (err) { return { error: err.message }; }
  });
  ipcMain.handle('search', async (e, query) => {
    const s = windows.get(e.sender.id);
    if (!s) return { error: 'Not allowed.' };
    record(s, query);
    try { return await api('search', { query }); } catch (err) { return { error: err.message }; }
  });
};
