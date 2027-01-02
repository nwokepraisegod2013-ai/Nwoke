// Lets someone who has signed in on this computer before sign in without internet.
const { app, safeStorage } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const file = () => path.join(app.getPath('userData'), 'offline.json');
const load = () => { try { return JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { return {}; } };
const id = name => String(name).trim().replace(/\s+/g, ' ').toLowerCase();
const hash = (password, salt) => crypto.scryptSync(password, salt, 64).toString('hex');

exports.remember = (user, password, token) => {
  if (!safeStorage.isEncryptionAvailable()) return;
  const salt = crypto.randomBytes(16).toString('hex');
  const entry = { uid: user.uid, name: user.name, email: user.email, salt, hash: hash(password, salt), token };
  const all = load();
  all[id(user.email)] = safeStorage.encryptString(JSON.stringify(entry)).toString('base64');
  fs.writeFileSync(file(), JSON.stringify(all));
};
exports.verify = (name, password) => {
  try {
    const entry = JSON.parse(safeStorage.decryptString(Buffer.from(load()[id(name)], 'base64')));
    return hash(password, entry.salt) === entry.hash ? entry : null;
  } catch { return null; }
};
exports.forget = name => {
  const all = load();
  delete all[id(name)];
  fs.writeFileSync(file(), JSON.stringify(all));
};
