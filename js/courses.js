/* ==========================================================================
   MedhaSkill - Courses Data, Filtering & Rendering
   The catalog comes from /api/courses. Module and notes links are never
   sent to the browser: buttons point at /go/..., which the server only
   follows for signed-in users.
   ========================================================================== */

let COURSES_DATA = [];
let coursesLoaded = false;
let coursesLoadFailed = false;

const CATEGORY_HI_MAP = {
  'Food Production': 'खाद्य उत्पादन',
  'Diesel Mechanic': 'डीजल मैकेनिक',
  'Electrician': 'इलेक्ट्रीशियन',
  'Fitter': 'फिटर',
  'Turner': 'टर्नर'
};

let activeCategory = 'All';
let activePart = 'All';
let searchQuery = '';

function renderCourses() {
  const grid = document.getElementById('coursesGrid');
  const emptyState = document.getElementById('emptyState');
  const countEl = document.getElementById('totalModulesCount');
  if (!grid) return;

  const lang = typeof getCurrentLanguage === 'function' ? getCurrentLanguage() : 'en';
  const dict = typeof TRANSLATIONS !== 'undefined' ? TRANSLATIONS[lang] : null;
  const hasAuth = typeof MedhaAuth !== 'undefined';
  const user = hasAuth ? MedhaAuth.user : null;
  const canOpen = Boolean(user && user.status === 'approved');
  const loginHref = hasAuth ? MedhaAuth.loginUrl() : '/login.html';
  // Where a locked button leads: sign-in, or the dashboard that explains
  // who still has to approve the account.
  const lockedHref = user ? '/dashboard.html' : loginHref;
  const lockedTitle = dict ? (user ? dict.auth_locked_pending : dict.auth_locked) : '';

  const banner = document.getElementById('authBanner');
  if (banner) {
    banner.hidden = canOpen;
    const text = banner.querySelector('span');
    const link = banner.querySelector('a');
    if (dict && text && link) {
      if (!user) {
        text.textContent = dict.auth_banner;
        link.textContent = dict.auth_sign_in;
      } else {
        text.textContent = user.status === 'rejected' ? dict.auth_banner_rejected : dict.auth_banner_pending;
        link.textContent = dict.auth_view_dashboard;
      }
      link.href = lockedHref;
    }
  }

  if (!coursesLoaded) return;

  if (coursesLoadFailed) {
    grid.innerHTML = `<p class="courses-load-error">${dict ? dict.courses_load_error : 'Could not load courses.'}</p>`;
    if (emptyState) emptyState.classList.remove('visible');
    return;
  }

  const filtered = COURSES_DATA.filter((course) => {
    const matchesCat = activeCategory === 'All' || course.category === activeCategory;
    const matchesPart = activePart === 'All' || course.part === activePart;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      course.titleEn.toLowerCase().includes(q) ||
      course.titleHi.toLowerCase().includes(q) ||
      course.descEn.toLowerCase().includes(q) ||
      course.descHi.toLowerCase().includes(q) ||
      course.category.toLowerCase().includes(q);
    return matchesCat && matchesPart && matchesSearch;
  });

  if (countEl) {
    countEl.textContent = String(filtered.length);
  }

  if (filtered.length === 0) {
    grid.innerHTML = '';
    if (emptyState) emptyState.classList.add('visible');
    return;
  }

  if (emptyState) emptyState.classList.remove('visible');

  grid.innerHTML = filtered
    .map((course) => {
      const title = lang === 'hi' ? course.titleHi : course.titleEn;
      const desc = lang === 'hi' ? course.descHi : course.descEn;
      const catLabel = lang === 'hi' ? CATEGORY_HI_MAP[course.category] || course.category : course.category;
      const partLabel = lang === 'hi' ? course.partLabelHi : course.partLabelEn;
      const statusText = dict ? dict.module_available : 'Module Available';
      const openModuleText = dict ? dict.btn_open_module : 'Open Module →';
      const openNotesText = dict ? dict.btn_open_notes : 'Open Notes 📄';

      const linkAttrs = (kind) =>
        canOpen
          ? `href="/go/${kind}/${encodeURIComponent(course.id)}" target="_blank" rel="noopener noreferrer"`
          : `href="${lockedHref}" title="${lockedTitle}"`;
      const lock = canOpen ? '' : '🔒 ';

      const notesBtn = course.hasNotes
        ? `<a ${linkAttrs('notes')} class="btn btn-secondary">${lock}${openNotesText}</a>`
        : '';

      return `
        <article class="course-card">
          <div class="course-card-img">
            <img src="${course.image}" alt="${title}" loading="lazy">
            <span class="course-card-badge">${catLabel}</span>
            <span class="course-part-badge">${partLabel}</span>
          </div>
          <div class="course-card-body">
            <div class="course-status">
              <span class="course-status-dot"></span>
              <span>${statusText}</span>
            </div>
            <h3>${title}</h3>
            <p>${desc}</p>
            <div class="course-card-actions">
              <a ${linkAttrs('module')} class="btn btn-primary">${lock}${openModuleText}</a>
              ${notesBtn}
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

function resetFilters() {
  activeCategory = 'All';
  activePart = 'All';
  searchQuery = '';

  const searchInput = document.getElementById('courseSearchInput');
  const partSelect = document.getElementById('partFilterSelect');
  if (searchInput) searchInput.value = '';
  if (partSelect) partSelect.value = 'All';

  document.querySelectorAll('.filter-pill').forEach((pill) => {
    pill.classList.toggle('active', pill.dataset.category === 'All');
  });

  renderCourses();
}

document.addEventListener('DOMContentLoaded', () => {
  // Check URL query param for ?trade=...
  const params = new URLSearchParams(window.location.search);
  const tradeParam = params.get('trade');
  if (tradeParam) {
    activeCategory = tradeParam;
    document.querySelectorAll('.filter-pill').forEach((pill) => {
      pill.classList.toggle('active', pill.dataset.category === activeCategory);
    });
  }

  const searchInput = document.getElementById('courseSearchInput');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderCourses();
    });
  }

  const partSelect = document.getElementById('partFilterSelect');
  if (partSelect) {
    partSelect.addEventListener('change', (e) => {
      activePart = e.target.value;
      renderCourses();
    });
  }

  document.querySelectorAll('.filter-pill, .cat-thumb-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCategory = btn.dataset.category;
      document.querySelectorAll('.filter-pill, .cat-thumb-card').forEach((el) => {
        el.classList.toggle('active', el.dataset.category === activeCategory);
      });
      renderCourses();
    });
  });

  const clearBtn = document.getElementById('clearFiltersBtn');
  if (clearBtn) clearBtn.addEventListener('click', resetFilters);

  const emptyClearBtn = document.getElementById('emptyClearBtn');
  if (emptyClearBtn) emptyClearBtn.addEventListener('click', resetFilters);

  window.addEventListener('medhaskill:langchange', renderCourses);
  window.addEventListener('medhaskill:authchange', renderCourses);
  loadCourses();
});

async function loadCourses() {
  try {
    const [res] = await Promise.all([
      fetch('/api/courses', { headers: { Accept: 'application/json' } }),
      typeof MedhaAuth !== 'undefined' ? MedhaAuth.ready : null
    ]);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    COURSES_DATA = (await res.json()).courses;
    coursesLoadFailed = false;
  } catch (err) {
    console.error('Failed to load courses', err);
    coursesLoadFailed = true;
  }
  coursesLoaded = true;
  renderCourses();
}
