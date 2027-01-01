const currentSite = sessionStorage.getItem("site");
const chatSites = ["jchat", "echat", "pchat", "schat"];
const CLOUD_URL = "https://josh-backend-om8q.onrender.com";

function authHeaders() {
  const token = sessionStorage.getItem('tabToken');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

if (!sessionStorage.getItem('tabToken') && localStorage.getItem('rememberedLogin') !== 'true') {
  window.location.replace('login');
  throw new Error('No active tab session');
}

async function checkSession() {
  try {
    const response = await fetch(`${CLOUD_URL}/auth/session`, { credentials: 'include', headers: authHeaders() });
    if (!response.ok) throw new Error('Unauthorized');
    const { user } = await response.json();
    sessionStorage.setItem('loggedIn', user);
    sessionStorage.setItem('authUser', user);
    sessionStorage.setItem('user', user);
    sessionStorage.setItem('loginTab', 'active');
    if (['jchat', 'schat', 'text', 'loggedin'].includes(currentSite) && user !== 'josh') {
      window.location.replace(user === 'emma' ? 'echat' : 'login');
      return;
    }
    document.body.style.display = "flex";

    if (!chatSites.includes(currentSite)) logoutbtn();
  } catch (error) {
    sessionStorage.removeItem('loggedIn');
    document.body.replaceChildren();
    window.location.replace("login");
  }
}

function logoutbtn() {
  const button = document.createElement('button');
  button.className = 'back-button';
  button.id = 'logout';
  button.textContent = 'Logout';
  button.style.cssText = 'bottom:20px; left:20px; cursor:pointer; position:fixed; background-color:black; color:orangered;';
  document.body.appendChild(button);
}

document.addEventListener('click', async (event) => {
  if (event.target.id !== 'logout') return;
  await fetch(`${CLOUD_URL}/auth/logout`, { method: 'POST', credentials: 'include', headers: authHeaders() });
  localStorage.removeItem('loggedIn');
  localStorage.removeItem('rememberedLogin');
  sessionStorage.clear();
  window.location.replace('login');
});

checkSession();
