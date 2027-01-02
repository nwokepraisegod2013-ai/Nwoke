const { serverUrl } = require('./config');
let token = '';
const offline = () => Object.assign(new Error('Check your internet connection.'), { offline: true });

module.exports = async (action, body = {}) => {
  if (!serverUrl.startsWith('https://')) throw new Error('Set serverUrl in config.js.');
  let res, data;
  try {
  res = await fetch(serverUrl.replace(/\/$/, '') + '/api/nwoke', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, action, token }),
    signal: AbortSignal.timeout(30000)
  });
  data = await res.json();
  } catch { throw offline(); }
  if (!res.ok) throw Object.assign(new Error(data.error || 'Server error.'), { offline: res.status >= 500 });
  if (data.token) token = data.token;
  return data;
};
module.exports.token = value => value === undefined ? token : (token = value);
