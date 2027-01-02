const $ = id => document.getElementById(id);
let state, panel = '';

function el(tag, text, className, onClick) {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className || '';
  if (onClick) node.onclick = onClick;
  return node;
}

function openPanel(name) {
  panel = panel === name ? '' : name;
  nwoke.cmd('panel', panel !== '');
  drawPage();
}

let results = null;
const searched = {}; // last Nwoke results for each tab
const isAddress = t => /^https?:\/\//i.test(t) || /^(localhost|[\w-]+(\.[\w-]+)+)(:\d+)?(\/\S*)?$/i.test(t);

async function go(text) {
  text = text.trim();
  if (!text) return;
  hideSuggestions();
  if (state.store.engine !== 'nwoke' || isAddress(text)) { panel = ''; if (panel !== 'results' && (!state.url || state.atStart)) delete searched[state.active]; if (panel === 'results') searched[state.active] = results; return nwoke.cmd('go', text); }
  panel = 'results';
  const mine = results = { query: text, loading: true };
  nwoke.cmd('panel', true);
  drawPage();
  const data = await nwoke.search(text);
  if (results !== mine) return;
  results = { query: text, ...data };
  searched[state.active] = results;
  drawPage();
}

async function ask(text) {
  const r = results;
  text = text.trim();
  if (!text || r.busy) return;
  r.chat.push({ role: 'user', text });
  r.busy = true;
  drawPage();
  const sources = r.results.slice(0, 6).map(x => `${x.title} (${x.url}): ${(x.content || '').slice(0, 500)}`).join('\n');
  const reply = await nwoke.chat({ sources, messages: r.chat.filter(m => !m.failed) });
  r.chat.push(reply.error ? { role: 'model', text: reply.error, failed: true } : { role: 'model', text: reply.text });
  r.busy = false;
  if (results === r) drawPage();
}

function drawChat() {
  const panelBox = el('div', '', 'chat');
  panelBox.append(el('h3', '✦ Nwoke AI'));
  for (const m of results.chat) panelBox.append(el('p', m.text, 'msg ' + m.role));
  if (results.busy) panelBox.append(el('p', 'Thinking…', 'msg model'));
  const form = el('div', '', 'ask');
  const input = el('input', '');
  input.placeholder = 'Ask a follow-up';
  input.setAttribute('aria-label', 'Ask a follow-up');
  input.onkeydown = e => { if (e.key === 'Enter') ask(input.value); };
  const send = el('button', '↑', 'primary', () => ask(input.value));
  send.title = 'Send';
  send.disabled = input.disabled = !!results.busy;
  form.append(input, send);
  panelBox.append(form, el('small', 'AI can be wrong. Check the websites below.'));
  return panelBox;
}

function drawResults(page) {
  const head = el('div', '', 'head');
  const box = el('input', '', 'box');
  box.value = results.query;
  box.setAttribute('aria-label', 'Search');
  box.onkeydown = e => { if (e.key === 'Enter') go(box.value); };
  head.append(el('strong', 'Nwoke'), box);
  const list = el('div', '', 'results');
  page.append(head, list);
  if (results.loading) return list.append(el('p', 'Searching…'));
  if (results.error) return list.append(el('p', results.error));
  results.chat ||= [
    { role: 'user', text: results.query },
    { role: 'model', text: results.answer || 'Here is what I found. Ask me about it.' }
  ];
  list.append(drawChat());
  for (const r of results.results) {
    const site = host(r.url);
    const top = el('div', '', 'site');
    const names = el('div', '');
    names.append(el('span', site), el('small', r.url));
    const letter = el('b', site[0].toUpperCase());
    top.append(letter, names);
    if (r.favicon?.startsWith('https://')) {
      const logo = el('img', '', 'logo');
      logo.alt = '';
      logo.referrerPolicy = 'no-referrer';
      logo.onload = () => letter.replaceWith(logo);
      logo.src = r.favicon;
    }
    const card = el('button', '', 'result', () => go(r.url));
    card.append(top, el('strong', r.title), el('span', (r.content || '').slice(0, 200), 'snippet'));
    list.append(card);
  }
  if (!results.results.length) list.append(el('p', 'No results. Try other words.'));
}

let timer, typed = '';
function hideSuggestions() {
  clearTimeout(timer);
  typed = '';
  $('suggest').replaceChildren();
  nwoke.cmd('drop', 0);
}

function showSuggestions(list) {
  $('suggest').replaceChildren(...list.map(text => {
    const b = el('button', text, 'row', () => { $('address').blur(); go(text); });
    b.onmousedown = e => e.preventDefault();
    return b;
  }));
  nwoke.cmd('drop', list.length * 36);
}

function suggest(value) {
  clearTimeout(timer);
  typed = value.trim();
  if (!typed) return hideSuggestions();
  const q = typed.toLowerCase();
  const local = state.private ? [] : [...new Set([...state.store.searches, ...state.store.history.map(h => h.url)])]
    .filter(x => x.toLowerCase().includes(q)).slice(0, 3);
  showSuggestions(local);
  if (typed.length < 3) return;
  timer = setTimeout(async () => {
    const asked = typed;
    const ai = await nwoke.suggest(asked);
    if (asked === typed) showSuggestions([...new Set([...local, ...ai])].slice(0, 7));
  }, 500);
}

const host = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };

function mark(url) {
  const name = host(url);
  const letter = el('b', (name[0] || '?').toUpperCase());
  const src = state.store.icons?.[name] || `https://${name}/favicon.ico`;
  const logo = el('img', '', 'logo');
  logo.alt = '';
  logo.referrerPolicy = 'no-referrer';
  logo.onload = () => letter.replaceWith(logo);
  logo.src = src;
  return letter;
}

function group(page, title, className, nodes) {
  if (!nodes.length) return;
  const box = el('div', '', className);
  box.append(...nodes);
  page.append(el('h2', title), box);
}

const displayName = () => state.user.includes('@') ? state.user : state.user.replace(/(^| )\S/g, c => c.toUpperCase());

function avatar() {
  if (!state.store.avatar) return el('b', state.user[0].toUpperCase(), 'avatar');
  const img = el('img', '', 'avatar');
  img.src = state.store.avatar;
  img.alt = '';
  return img;
}

function drawHome(page) {
  const card = el('button', '', 'profile', () => nwoke.cmd('profile'));
  card.title = 'Your profile';
  card.append(avatar(), el('span', displayName()));
  page.append(card);
  const { store } = state;
  const hour = new Date().getHours();
  page.append(el('h1', 'Nwoke'), el('p', hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening', 'greet'));
  const search = el('input', '');
  search.id = 'search';
  search.placeholder = 'Search or type a web address';
  search.setAttribute('aria-label', 'Search');
  search.onkeydown = e => { if (e.key === 'Enter') go(search.value); };
  const engine = el('select', '');
  engine.setAttribute('aria-label', 'Search engine');
  for (const name of ['nwoke', 'google', 'bing', 'duckduckgo']) engine.append(new Option('Search with ' + name, name));
  engine.value = store.engine;
  engine.onchange = () => nwoke.cmd('engine', engine.value);
  page.append(search, engine);
  if (state.private) return page.append(el('p', 'Private window: history and searches are not saved. Websites and your network can still see you.'));
  const sites = new Map();
  for (const h of store.history) {
    const site = sites.get(host(h.url)) || { url: new URL(h.url).origin, visits: 0 };
    site.visits++;
    sites.set(host(h.url), site);
  }
  const top = [...sites].sort((a, b) => b[1].visits - a[1].visits).slice(0, 8);
  group(page, 'Most visited', 'tiles', top.map(([name, site]) => {
    const tile = el('button', '', 'tile', () => go(site.url));
    tile.append(mark(site.url), el('span', name));
    return tile;
  }));
  group(page, 'Recent searches', 'chips', store.searches.slice(0, 8).map(q => el('button', q, '', () => go(q))));
  const recent = [...new Map(store.history.map(h => [h.url, h])).values()].slice(0, 5);
  group(page, 'Recently visited', '', recent.map(h => {
    const row = el('button', '', 'row linked', () => go(h.url));
    row.append(mark(h.url), el('span', h.title || h.url));
    return row;
  }));
}

let drawn = '';
function drawPage() {
  const { store } = state;
  const key = JSON.stringify([panel, state.active, state.private, store, results]);
  if (key === drawn) return;
  drawn = key;
  const page = $('page');
  const scroll = page.scrollTop;
  page.replaceChildren();
  requestAnimationFrame(() => { page.scrollTop = scroll; });
  page.classList.toggle('serp', panel === 'results');
  if (!panel) return drawHome(page);
  if (panel === 'results') return drawResults(page);
  const items = store[panel];
  page.append(el('h2', panel[0].toUpperCase() + panel.slice(1)));
  if (panel === 'history') page.append(el('button', 'Clear history and searches', '', () => nwoke.cmd('clear')));
  if (!items.length) page.append(el('p', 'Nothing here yet.'));
  for (const item of items) {
    const isFile = panel === 'downloads';
    const text = isFile ? `${item.title} (${item.status})` : `${item.title || item.url}  ${item.url}`;
    const row = el('button', '', 'row linked', () => isFile ? nwoke.cmd('showFile', item.path) : go(item.url));
    if (!isFile) row.append(mark(item.url));
    row.append(el('span', text));
    page.append(row);
  }
}

nwoke.onState(s => {
  const switched = state && state.active !== s.active;
  const changedStart = state && !switched && state.atStart !== s.atStart;
  state = s;
  if (changedStart) panel = '';
  if (s.atStart && (changedStart || switched) && searched[s.active]) { results = searched[s.active]; panel = 'results'; }
  if (switched) { if (!(s.atStart && searched[s.active])) panel = ''; hideSuggestions(); }
  $('me').replaceChildren(avatar());
  $('me').title = displayName();
  document.body.classList.toggle('private', s.private);
  document.body.classList.toggle('loading', s.loading);
  $('tabs').replaceChildren(...s.tabs.map(t => {
    const tab = el('div', '', 'tab' + (t.id === s.active ? ' on' : ''));
    const close = el('button', '×', '', () => nwoke.cmd('close', t.id));
    close.title = 'Close tab';
    tab.append(el('button', t.title, 'name', () => { panel = ''; nwoke.cmd('select', t.id); }), close);
    return tab;
  }), el('button', '+', '', () => nwoke.cmd('newTab')));
  if (document.activeElement !== $('address') || switched) $('address').value = s.url;
  $('back').disabled = !(s.back || (panel && s.url));
  $('forward').disabled = !s.forward;
  $('bookmark').textContent = s.store.bookmarks.some(b => b.url === s.url) ? '★' : '☆';
  drawPage();
});

nwoke.onFocus(() => $('address').select());
for (const id of ['back', 'forward', 'reload', 'bookmark', 'menu']) $(id).onclick = () => nwoke.cmd(id);
$('back').onclick = () => {
  if (panel && state.url) { panel = ''; nwoke.cmd('panel', false); return drawPage(); }
  nwoke.cmd('back');
};
nwoke.onOpen(openPanel);
$('me').onclick = () => nwoke.cmd('profile');

let walls = [], wall = 0, front = 'bgA';
function showWall(step) {
  if (!walls.length) return;
  wall = (wall + step) % walls.length;
  const next = $(front === 'bgA' ? 'bgB' : 'bgA');
  next.style.backgroundImage = `linear-gradient(rgba(6,10,14,.25), rgba(6,10,14,.55)), url("backgrounds/${encodeURIComponent(walls[wall])}")`;
  $(front).classList.remove('show');
  next.classList.add('show');
  front = next.id;
}
let cycle;
function startCycle() {
  clearInterval(cycle);
  cycle = setInterval(() => showWall(1), 20000);
}
nwoke.backgrounds().then(list => {
  walls = list;
  list.forEach(n => { new Image().src = 'backgrounds/' + encodeURIComponent(n); });
  showWall(0);
  startCycle();
});
$('wall').onclick = () => { showWall(1); startCycle(); };
$('address').oninput = e => suggest(e.target.value);
$('address').onblur = hideSuggestions;
$('address').onkeydown = e => {
  if (e.key === 'Escape') hideSuggestions();
  if (e.key === 'Enter') { const value = e.target.value; e.target.blur(); go(value); }
};
