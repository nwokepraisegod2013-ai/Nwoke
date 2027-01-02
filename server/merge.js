// Three-way merge: keeps what either computer added and respects what this one removed.
const key = x => typeof x === 'string' ? x : x.url + '|' + (x.time || '');
module.exports = (base = {}, local = {}, remote = {}) => {
  const out = {};
  for (const [name, max] of [['history', 500], ['bookmarks', 500], ['searches', 20]]) {
    const before = new Set((base[name] || []).map(key));
    const mine = local[name] || [];
    const kept = new Set(mine.map(key));
    const added = mine.filter(x => !before.has(key(x)));
    const theirs = (remote[name] || []).filter(x => !before.has(key(x)) || kept.has(key(x)));
    const list = [...new Map([...added, ...theirs].map(x => [key(x), x])).values()];
    if (name === 'history') list.sort((a, b) => b.time - a.time);
    out[name] = list.slice(0, max);
  }
  for (const name of ['engine', 'avatar']) {
    const changed = base[name] !== undefined && local[name] !== base[name];
    out[name] = changed ? local[name] : remote[name] ?? local[name];
  }
  out.icons = { ...remote.icons, ...local.icons };
  return out;
};
