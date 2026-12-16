/* ==========================================================================
   MedhaSkill - Session State & Navbar Account Controls
   The server is the source of truth: this script only asks it who is
   signed in and updates the page. It never decides access by itself.
   ========================================================================== */

const MedhaAuth = (() => {
  let currentUser = null;
  let lastChecked = 0;

  function t(key, fallback) {
    const lang = typeof getCurrentLanguage === 'function' ? getCurrentLanguage() : 'hi';
    const dict = typeof TRANSLATIONS !== 'undefined' ? TRANSLATIONS[lang] : null;
    return (dict && dict[key]) || fallback;
  }

  function loginUrl(next) {
    const target = next || window.location.pathname + window.location.search;
    return `/login.html?next=${encodeURIComponent(target)}`;
  }

  async function fetchUser() {
    try {
      const res = await fetch('/api/auth/me', {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' }
      });
      if (!res.ok) return null;
      const data = await res.json();
      return data.user || null;
    } catch {
      return null;
    }
  }

  function setUser(user) {
    const changed = (user && user.id) !== (currentUser && currentUser.id);
    currentUser = user;
    renderNav();
    if (changed) {
      window.dispatchEvent(new CustomEvent('medhaskill:authchange', { detail: { user } }));
    }
  }

  async function refresh() {
    lastChecked = Date.now();
    setUser(await fetchUser());
    return currentUser;
  }

  async function signOut() {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: '{}'
      });
    } finally {
      setUser(null);
      if (window.location.pathname.endsWith('/dashboard.html')) window.location.replace('/');
    }
  }

  // The navbar has room for these controls on wide screens only; on phones
  // the same controls are shown inside the hamburger menu instead.
  function mobileSlot() {
    const navLinks = document.getElementById('navLinks');
    if (!navLinks) return null;
    let slot = navLinks.querySelector('.nav-auth-mobile');
    if (!slot) {
      slot = document.createElement('div');
      slot.className = 'nav-auth nav-auth-mobile';
      navLinks.append(slot);
    }
    return slot;
  }

  function renderNav() {
    for (const slot of [document.getElementById('navAuth'), mobileSlot()]) {
      if (slot) renderAuthControls(slot);
    }
  }

  function renderAuthControls(slot) {
    slot.replaceChildren();

    if (currentUser) {
      const dashboard = document.createElement('a');
      dashboard.className = 'btn btn-secondary btn-sm';
      dashboard.href = '/dashboard.html';
      dashboard.title = currentUser.name;
      dashboard.textContent = t('nav_dashboard', 'Dashboard');
      if (window.location.pathname.endsWith('/dashboard.html')) {
        dashboard.setAttribute('aria-current', 'page');
      }

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'nav-signout';
      button.textContent = t('auth_sign_out', 'Sign out');
      button.addEventListener('click', signOut);

      slot.append(dashboard, button);
    } else if (!window.location.pathname.endsWith('/login.html')) {
      const link = document.createElement('a');
      link.className = 'btn btn-secondary btn-sm';
      link.href = loginUrl();
      link.textContent = t('auth_sign_in', 'Sign in');
      slot.append(link);
    }
  }

  const ready = refresh();

  document.addEventListener('DOMContentLoaded', renderNav);
  window.addEventListener('medhaskill:langchange', renderNav);

  // Signing in or out in another tab should show up here when the user returns.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastChecked > 3000) {
      refresh();
    }
  });

  return {
    ready,
    refresh,
    loginUrl,
    get user() {
      return currentUser;
    }
  };
})();
