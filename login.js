const $ = id => document.getElementById(id);
const titles = { login: 'Sign in', signup: 'Create account', reset: 'Reset password' };
let mode = 'login';

for (const link of document.querySelectorAll('.link')) link.onclick = () => {
  mode = link.dataset.mode;
  $('title').textContent = $('submit').textContent = titles[mode];
  $('code').hidden = $('mail').hidden = mode !== 'reset';
  $('password').placeholder = mode === 'reset' ? 'New password' : 'Password';
  $('password').value = $('message').textContent = '';
  for (const other of document.querySelectorAll('.link')) {
    other.hidden = mode === 'login' ? other.dataset.mode === 'login' : other.dataset.mode !== 'login';
  }
};

async function submit() {
  $('submit').disabled = true;
  const reply = await auth({ action: mode, name: $('name').value, password: $('password').value, code: $('code').value });
  $('submit').disabled = false;
  if (reply?.error) $('message').textContent = reply.error;
  if (reply?.recovery) {
    $('fields').hidden = true;
    $('continue').hidden = false;
    $('message').textContent = 'Write down your recovery code. It is shown only once: ' + reply.recovery;
  }
}
$('submit').onclick = submit;
$('mail').onclick = async () => {
  $('mail').disabled = true;
  const reply = await auth({ action: 'forgot', name: $('name').value });
  $('mail').disabled = false;
  $('message').textContent = reply.error || reply.message;
};
for (const id of ['name', 'code', 'password']) $(id).onkeydown = e => { if (e.key === 'Enter') submit(); };
$('continue').onclick = () => auth({ action: 'continue' });
