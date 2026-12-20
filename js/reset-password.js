/* ==========================================================================
   MedhaSkill - Reset Password Page
   The one-time token arrives in the URL fragment (#token=...). It is read
   once, then removed from the address bar so it is not left on screen or
   copied along with the URL.
   ========================================================================== */

(() => {
  const form = document.getElementById('resetForm');
  const errorBox = form.querySelector('.auth-error');
  const submitButton = form.querySelector('.auth-submit');
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token') || '';
  history.replaceState(null, '', window.location.pathname);

  function t(key, fallback) {
    const lang = typeof getCurrentLanguage === 'function' ? getCurrentLanguage() : 'hi';
    const dict = typeof TRANSLATIONS !== 'undefined' ? TRANSLATIONS[lang] : null;
    return (dict && dict[key]) || fallback;
  }

  function showError(code) {
    if (!code) {
      errorBox.hidden = true;
      delete errorBox.dataset.code;
      return;
    }
    errorBox.dataset.code = code;
    errorBox.textContent = t(`auth_err_${code}`, t('auth_err_server_error', 'Something went wrong.'));
    errorBox.hidden = false;
  }

  if (!token) showError('invalid_token');

  form.querySelector('.auth-toggle').addEventListener('click', (e) => {
    const input = form.elements.password;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    e.currentTarget.setAttribute('data-i18n', show ? 'auth_hide' : 'auth_show');
    e.currentTarget.textContent = t(show ? 'auth_hide' : 'auth_show', show ? 'Hide' : 'Show');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const password = form.elements.password.value;
    if (!token) return showError('invalid_token');
    if (password.length < 8 || password.length > 128) return showError('weak_password');

    showError(null);
    submitButton.disabled = true;
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ token, password })
      });
      if (res.ok) {
        window.location.replace('/dashboard.html');
        return;
      }
      const body = await res.json().catch(() => ({}));
      showError(body.error || 'server_error');
    } catch {
      showError('network_error');
    }
    submitButton.disabled = false;
  });

  window.addEventListener('medhaskill:langchange', () => {
    if (errorBox.dataset.code) showError(errorBox.dataset.code);
  });
})();
