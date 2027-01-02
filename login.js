const $ = id => document.getElementById(id);
let mode = 'login', sent = false, timer;
const validEmail = () => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test($('name').value.trim());
const say = text => { $('message').textContent = text; };

function draw() {
  const sending = mode === 'reset' && !sent;
  $('title').textContent = { login: 'Sign in', signup: 'Create account', reset: 'Reset password' }[mode];
  $('submit').textContent = mode === 'reset' ? (sent ? 'Change password' : 'Send code') : $('title').textContent;
  $('fullName').hidden = mode !== 'signup';
  $('code').hidden = $('resend').hidden = !(mode === 'reset' && sent);
  $('password').hidden = sending;
  $('password').placeholder = mode === 'login' ? 'Password' : mode === 'signup' ? 'Password (8 or more characters)' : 'New password (8 or more characters)';
  for (const link of document.querySelectorAll('[data-mode]')) {
    link.hidden = mode === 'login' ? link.dataset.mode === 'login' : link.dataset.mode !== 'login';
  }
}

function cooldown(seconds) {
  clearInterval(timer);
  const tick = () => {
    $('resend').disabled = seconds > 0;
    $('resend').textContent = seconds > 0 ? `Resend code in ${seconds}s` : 'Resend code';
    if (seconds-- <= 0) clearInterval(timer);
  };
  tick();
  timer = setInterval(tick, 1000);
}

async function sendCode() {
  if (!validEmail()) return say('Enter your email address to get a code.');
  $('submit').disabled = $('resend').disabled = true;
  say('Sending your code…');
  const reply = await auth({ action: 'forgot', name: $('name').value });
  $('submit').disabled = $('resend').disabled = false;
  say(reply.error || reply.message);
  if (reply.error || mode !== 'reset') return;
  sent = true;
  draw();
  cooldown(30);
  $('code').focus();
}

async function submit() {
  if ($('submit').disabled) return;
  if (mode === 'reset' && !sent) return sendCode();
  $('submit').disabled = true;
  say('Please wait…');
  const reply = await auth({ action: mode, name: $('name').value, fullName: $('fullName').value, password: $('password').value, code: $('code').value });
  $('submit').disabled = false;
  say(reply?.error || '');
}

for (const link of document.querySelectorAll('[data-mode]')) link.onclick = () => {
  mode = link.dataset.mode;
  sent = false;
  $('password').value = $('code').value = '';
  say('');
  draw();
  if (mode === 'reset' && validEmail()) sendCode();
};
$('submit').onclick = submit;
$('resend').onclick = sendCode;
$('name').oninput = () => { if (sent) { sent = false; draw(); } };
for (const id of ['fullName', 'name', 'code', 'password']) $(id).onkeydown = e => { if (e.key === 'Enter') submit(); };
draw();
