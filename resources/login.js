const CLOUD_URL = "https://josh-backend-om8q.onrender.com";

if (!sessionStorage.getItem("site")) sessionStorage.setItem("site", "login");
const message = document.getElementById('message');

async function submitLogin() {
  const username = document.getElementById('username');
  const password = document.getElementById('password');
  const remember = document.getElementById('rememberMe');
  const button = document.getElementById('loginbtn');
  const uservalue = username.value.trim().toLowerCase();

  if (!uservalue || !password.value) {
    message.style.color = 'red';
    message.innerText = ' Please enter a username and password';
    return;
  }

  button.disabled = true;
  try {
    const response = await fetch(`${CLOUD_URL}/auth/login`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: uservalue, password: password.value, remember: remember.checked })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Login failed');

    sessionStorage.setItem('user', data.user);
    sessionStorage.setItem('authUser', data.user);
    sessionStorage.setItem('loggedIn', data.user);
    sessionStorage.setItem('loginTab', 'active');
    if (remember.checked) {
      localStorage.setItem('rememberedLogin', 'true');
      sessionStorage.removeItem('tabToken');
    } else {
      localStorage.removeItem('rememberedLogin');
      sessionStorage.setItem('tabToken', data.tabToken);
    }
    message.style.color = '#39ff14';
    message.innerText = ' Access Granted, redirecting..';

    const site = sessionStorage.getItem('site');
    const joshOnlySites = ['jchat', 'schat', 'text', 'loggedin'];
    const allowed = site && site !== 'login' && sessionStorage.getItem('locked') !== 'false'
      && (!joshOnlySites.includes(site) || data.user === 'josh');
    window.location.replace(allowed ? site : data.user === 'josh' ? 'loggedin' : 'echat');
  } catch (error) {
    sessionStorage.removeItem('loggedIn');
    sessionStorage.removeItem('authUser');
    password.value = '';
    message.style.color = 'red';
    message.innerText = error.message === 'Too many failed attempts. Try again later.'
      ? error.message
      : ' Nope, wrong login :(';
    button.disabled = false;
  }
}

document.getElementById('loginbtn').addEventListener('click', submitLogin);
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;

  const username = document.getElementById('username');
  const password = document.getElementById('password');

  if (document.activeElement === username) {
    event.preventDefault();
    password.focus();
  } else if (document.activeElement === password) {
    event.preventDefault();
    submitLogin();
  }
});
