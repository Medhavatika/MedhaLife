/* ==========================================================================
   MedhaSkill - Sign-in & Create-account Page
   ========================================================================== */

(() => {
  const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const DEFAULT_NEXT = '/dashboard.html';

  const forms = {
    signin: document.getElementById('signinForm'),
    signup: document.getElementById('signupForm')
  };

  function t(key, fallback) {
    const lang = typeof getCurrentLanguage === 'function' ? getCurrentLanguage() : 'hi';
    const dict = typeof TRANSLATIONS !== 'undefined' ? TRANSLATIONS[lang] : null;
    return (dict && dict[key]) || fallback;
  }

  // Only follow same-site paths after sign-in, so a crafted link cannot
  // send the user to another website.
  function nextUrl() {
    const raw = new URLSearchParams(window.location.search).get('next');
    if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) {
      return DEFAULT_NEXT;
    }
    try {
      const url = new URL(raw, window.location.origin);
      if (url.origin !== window.location.origin || url.pathname === '/login.html') return DEFAULT_NEXT;
      return url.pathname + url.search + url.hash;
    } catch {
      return DEFAULT_NEXT;
    }
  }

  function setMode(mode) {
    const active = mode === 'signup' ? 'signup' : 'signin';
    for (const [name, form] of Object.entries(forms)) {
      form.hidden = name !== active;
      const tab = document.getElementById(`${name}Tab`);
      tab.classList.toggle('active', name === active);
      tab.setAttribute('aria-selected', String(name === active));
    }
    history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${active}`);
    const firstInput = forms[active].querySelector('input');
    if (firstInput && document.activeElement !== document.body) firstInput.focus();
  }

  function showError(form, code) {
    const box = form.querySelector('.auth-error');
    if (!code) {
      box.hidden = true;
      box.textContent = '';
      delete box.dataset.code;
      return;
    }
    box.dataset.code = code;
    box.textContent = t(`auth_err_${code}`, t('auth_err_server_error', 'Something went wrong.'));
    box.hidden = false;
  }

  function setBusy(form, busy) {
    const button = form.querySelector('.auth-submit');
    button.disabled = busy;
    if (busy) {
      button.dataset.label = button.textContent;
      button.textContent = t('auth_working', 'Please wait…');
    } else if (button.dataset.label) {
      button.textContent = button.dataset.label;
      delete button.dataset.label;
    }
  }

  // Mirrors the server's rules so most mistakes show up without a round trip.
  // The server still checks everything.
  function validate(mode, data) {
    if (mode === 'signup') {
      if (data.role === 'student' && !data.teacherId) return 'invalid_teacher';
      const name = data.name.trim();
      if (!name || name.length > 80) return 'invalid_name';
    }
    if (!EMAIL_PATTERN.test(data.email.trim())) return 'invalid_email';
    if (mode === 'signup' && (data.password.length < 8 || data.password.length > 128)) {
      return 'weak_password';
    }
    if (mode === 'signin' && !data.password) return 'invalid_credentials';
    return null;
  }

  async function submit(mode, event) {
    event.preventDefault();
    const form = forms[mode];
    const data = Object.fromEntries(new FormData(form));

    const problem = validate(mode, data);
    showError(form, problem);
    if (problem) return;

    const payload = { ...data };
    if (mode === 'signup') {
      const picked = payload.role === 'student' ? payload.teacherId : '';
      payload.teacherId = picked && picked !== 'none' ? Number(picked) : null;
    }

    setBusy(form, true);
    try {
      const res = await fetch(mode === 'signup' ? '/api/auth/signup' : '/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        window.location.replace(nextUrl());
        return;
      }
      const body = await res.json().catch(() => ({}));
      showError(form, body.error || 'server_error');
    } catch {
      showError(form, 'network_error');
    }
    setBusy(form, false);
  }

  const forgotToggle = document.getElementById('forgotToggle');
  const forgotHelp = document.getElementById('forgotHelp');
  forgotToggle.addEventListener('click', () => {
    forgotHelp.hidden = !forgotHelp.hidden;
    forgotToggle.setAttribute('aria-expanded', String(!forgotHelp.hidden));
  });

  forms.signin.addEventListener('submit', (e) => submit('signin', e));
  forms.signup.addEventListener('submit', (e) => submit('signup', e));

  document.querySelectorAll('[data-mode]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      setMode(el.dataset.mode);
    });
  });

  document.querySelectorAll('.auth-toggle').forEach((button) => {
    button.addEventListener('click', () => {
      const input = button.parentElement.querySelector('input');
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.setAttribute('data-i18n', show ? 'auth_hide' : 'auth_show');
      button.textContent = t(show ? 'auth_hide' : 'auth_show', show ? 'Hide' : 'Show');
    });
  });

  window.addEventListener('medhaskill:langchange', () => {
    Object.values(forms).forEach((form) => {
      const code = form.querySelector('.auth-error').dataset.code;
      if (code) showError(form, code);
    });
  });

  // Students choose their teacher; teachers are approved by an admin instead.
  const teacherField = document.getElementById('teacherField');
  const teacherSelect = teacherField.querySelector('select');
  const teacherRoleHint = document.getElementById('teacherRoleHint');

  function syncRoleFields() {
    const isStudent = forms.signup.elements.role.value === 'student';
    teacherField.hidden = !isStudent;
    teacherSelect.disabled = !isStudent;
    teacherRoleHint.hidden = isStudent;
  }
  forms.signup.querySelectorAll('input[name=role]').forEach((radio) => {
    radio.addEventListener('change', syncRoleFields);
  });
  syncRoleFields();

  async function loadTeachers() {
    try {
      const res = await fetch('/api/teachers', { headers: { Accept: 'application/json' } });
      if (!res.ok) return;
      const { teachers } = await res.json();
      const notListed = teacherSelect.querySelector('option[value=none]');
      for (const teacher of teachers) {
        const option = document.createElement('option');
        option.value = String(teacher.id);
        option.textContent = teacher.name;
        teacherSelect.insertBefore(option, notListed);
      }
    } catch {
      // "My teacher is not listed" still works; an admin reviews the account.
    }
  }
  loadTeachers();

  setMode(window.location.hash === '#signup' ? 'signup' : 'signin');

  // Already signed in: skip the form.
  MedhaAuth.ready.then((user) => {
    if (user) window.location.replace(nextUrl());
  });
})();
