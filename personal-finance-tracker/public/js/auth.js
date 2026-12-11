const alertBox = document.getElementById('auth-alert');
const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');
const loginSwitch = document.querySelector('.auth-switch');

function showError(message) { alertBox.textContent = message; alertBox.classList.remove('hidden'); }
function switchMode(register) {
  alertBox.classList.add('hidden');
  loginForm.classList.toggle('hidden', register);
  registerForm.classList.toggle('hidden', !register);
  loginSwitch.classList.toggle('hidden', register);
}
document.getElementById('show-register').addEventListener('click', e => { e.preventDefault(); switchMode(true); });
document.getElementById('show-login').addEventListener('click', e => { e.preventDefault(); switchMode(false); });

(async () => {
  try { const r = await fetch('/api/auth/me'); if (r.ok) location.href = '/index.html'; } catch {}
})();

loginForm.addEventListener('submit', async e => {
  e.preventDefault(); alertBox.classList.add('hidden');
  const data = Object.fromEntries(new FormData(loginForm));
  try {
    const r = await fetch('/api/auth/login', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data) });
    const result = await r.json();
    if (!r.ok) throw new Error(result.message || 'Gagal masuk.');
    location.href = '/index.html';
  } catch (err) { showError(err.message); }
});
registerForm.addEventListener('submit', async e => {
  e.preventDefault(); alertBox.classList.add('hidden');
  const data = Object.fromEntries(new FormData(registerForm));
  try {
    const r = await fetch('/api/auth/register', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data) });
    const result = await r.json();
    if (!r.ok) throw new Error(result.message || 'Gagal membuat akun.');
    location.href = '/index.html';
  } catch (err) { showError(err.message); }
});
