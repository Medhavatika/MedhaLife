/* ==========================================================================
   MedhaSkill - Student, Teacher & Admin Dashboards
   Every figure comes from role-checked APIs; this script only draws it.
   Names and emails are typed in by users, so they are always inserted as
   text (textContent), never as HTML.
   ========================================================================== */

(() => {
  const root = document.getElementById('dashboardRoot');
  const dialog = document.getElementById('dashDialog');
  const tooltip = document.getElementById('vizTooltip');

  const PAGE_SIZE = 50;

  const state = {
    user: null,
    courses: new Map(),
    data: null,
    loadedAt: 0,
    days: 30,
    filters: { role: 'all', status: 'all', q: '' },
    shown: PAGE_SIZE
  };

  /* ---------- Small helpers ---------- */

  const lang = () => (typeof getCurrentLanguage === 'function' ? getCurrentLanguage() : 'hi');
  const locale = () => (lang() === 'hi' ? 'hi-IN' : 'en-IN');

  function t(key, vars) {
    const dict = TRANSLATIONS[lang()] || TRANSLATIONS.en;
    let text = dict[key] ?? TRANSLATIONS.en[key] ?? key;
    if (vars) {
      for (const [name, value] of Object.entries(vars)) text = text.replaceAll(`{${name}}`, value);
    }
    return text;
  }

  // h('div', { class: 'x', onclick: fn, text: 'safe text' }, ...children)
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(props || {})) {
      if (value == null || value === false) continue;
      if (key === 'class') el.className = value;
      else if (key === 'text') el.textContent = value;
      else if (key === 'style') {
        for (const [prop, v] of Object.entries(value)) el.style.setProperty(prop, v);
      } else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
      else el.setAttribute(key, value === true ? '' : value);
    }
    for (const child of children.flat()) {
      if (child == null || child === false) continue;
      el.append(child instanceof Node ? child : String(child));
    }
    return el;
  }

  const fmtNumber = (n) => new Intl.NumberFormat(locale()).format(n);
  const fmtDate = (ms) =>
    new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', year: 'numeric' }).format(ms);
  const fmtDateTime = (ms) =>
    new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(ms);
  const fmtDay = (key, opts = { day: 'numeric', month: 'short' }) =>
    new Intl.DateTimeFormat(locale(), { ...opts, timeZone: 'UTC' }).format(new Date(`${key}T00:00:00Z`));

  function fmtRelative(ms) {
    if (!ms) return t('dash_never');
    const diff = ms - Date.now();
    const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
    const units = [
      ['year', 365 * 864e5], ['month', 30 * 864e5], ['week', 7 * 864e5],
      ['day', 864e5], ['hour', 36e5], ['minute', 6e4]
    ];
    for (const [unit, size] of units) {
      if (Math.abs(diff) >= size) return rtf.format(Math.round(diff / size), unit);
    }
    return rtf.format(0, 'minute');
  }

  function courseTitle(id) {
    const course = state.courses.get(id);
    if (!course) return id;
    return lang() === 'hi' ? course.titleHi : course.titleEn;
  }

  // GET without a body, POST with one. Every write sends JSON, which the
  // server's cross-site check requires, so DELETE sends an empty object.
  async function api(path, body, method = body ? 'POST' : 'GET') {
    const res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || 'server_error'), { status: res.status });
    return data;
  }

  function toast(message) {
    const el = h('div', { class: 'dash-toast', role: 'alert', text: message });
    document.body.append(el);
    setTimeout(() => el.remove(), 4000);
  }

  /* ---------- Building blocks ---------- */

  const STATUS_ICON = { pending: '⏳', approved: '✓', rejected: '✕' };
  const ACTIVITY_ICON = { signup: '✨', login: '🔑', module_open: '🧩', notes_open: '📄' };

  const statusChip = (status) =>
    h('span', { class: `chip chip-${status}` },
      h('span', { 'aria-hidden': 'true', text: STATUS_ICON[status] }),
      t(`status_${status}`));

  const roleChip = (role) => h('span', { class: 'chip chip-role', text: t(`role_${role}`) });

  const section = (title, ...children) =>
    h('section', { class: 'dash-section' }, h('h2', { class: 'dash-section-title', text: title }), ...children);

  const notice = (kind, text) =>
    h('div', { class: `dash-notice dash-notice-${kind}`, role: 'status' }, h('p', { text }));

  const empty = (text) => h('p', { class: 'dash-empty', text });

  function header(title, user, meta) {
    return h('header', { class: 'dash-header' },
      h('div', null,
        h('p', { class: 'dash-hello', text: t('dash_hello', { name: user.name }) }),
        h('h1', { text: title }),
        meta ? h('p', { class: 'dash-meta', text: meta }) : null),
      h('div', { class: 'dash-header-chips' }, roleChip(user.role), statusChip(user.status)));
  }

  // KPI row of stat tiles: label, value, optional note naming the period.
  function kpiRow(tiles) {
    return h('div', { class: 'kpi-row' }, tiles.map((tile) =>
      h('div', { class: 'kpi' },
        h('span', { class: 'kpi-label', text: tile.label }),
        h('span', { class: 'kpi-value', text: typeof tile.value === 'number' ? fmtNumber(tile.value) : tile.value }),
        tile.note ? h('span', { class: 'kpi-note', text: tile.note }) : null)));
  }

  function rangeFilter() {
    return h('div', { class: 'dash-filters' },
      h('label', { class: 'dash-filter-label', for: 'rangeSelect', text: t('dash_range_label') }),
      h('select', {
        id: 'rangeSelect',
        class: 'dash-select',
        onchange: (e) => { state.days = Number(e.target.value); reload(); }
      }, [7, 30, 90].map((d) =>
        h('option', { value: String(d), selected: d === state.days, text: t(`dash_range_${d}`) }))));
  }

  /* ---------- Charts ---------- */

  function showTooltip(anchor, value, label) {
    tooltip.replaceChildren(h('strong', { text: value }), h('span', { text: label }));
    tooltip.hidden = false;
    const box = anchor.getBoundingClientRect();
    const width = tooltip.offsetWidth;
    const height = tooltip.offsetHeight;
    const maxLeft = window.scrollX + document.documentElement.clientWidth - width - 8;
    const left = Math.max(window.scrollX + 8, Math.min(window.scrollX + box.left + box.width / 2 - width / 2, maxLeft));
    const above = box.top - height - 8 >= 0;
    const top = window.scrollY + (above ? box.top - height - 8 : box.bottom + 8);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  }

  const hideTooltip = () => { tooltip.hidden = true; };

  function withTooltip(el, value, label) {
    el.addEventListener('pointerenter', () => showTooltip(el, value, label));
    el.addEventListener('pointerleave', hideTooltip);
    el.addEventListener('focus', () => showTooltip(el, value, label));
    el.addEventListener('blur', hideTooltip);
    return el;
  }

  // Round axis tops: 0-4 in ones, otherwise 1/2/5 x 10^n steps.
  function niceScale(max) {
    if (max <= 4) return { top: 4, step: 1 };
    const rough = max / 4;
    const magnitude = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= rough);
    return { top: Math.ceil(max / step) * step, step };
  }

  // The accessible twin of every chart.
  function tableView(headers, rows) {
    return h('details', { class: 'table-view' },
      h('summary', { text: t('dash_view_table') }),
      h('div', { class: 'table-scroll' },
        h('table', { class: 'dash-table dash-table-compact' },
          h('thead', null, h('tr', null, headers.map((x) => h('th', { scope: 'col', text: x })))),
          h('tbody', null, rows.map((row) => h('tr', null, row.map((cell) => h('td', { text: cell }))))))));
  }

  const chartCard = (title, subtitle, body, table) =>
    h('figure', { class: 'chart-card' },
      h('figcaption', null, h('h3', { text: title }), h('p', { text: subtitle })),
      body,
      table);

  // One series per day: thin columns from a shared baseline.
  function dailyChart(points) {
    const { top, step } = niceScale(Math.max(0, ...points.map((p) => p.value)));
    const ticks = [];
    for (let v = 0; v <= top; v += step) ticks.push(v);
    const longDay = (day) => fmtDay(day, { day: 'numeric', month: 'short', year: 'numeric' });

    const plot = h('div', { class: 'col-plot' },
      ticks.map((v) =>
        h('div', { class: v === 0 ? 'col-grid col-baseline' : 'col-grid', style: { bottom: `${(v / top) * 100}%` } },
          h('span', { class: 'col-tick', text: fmtNumber(v) }))),
      h('div', { class: 'col-bars' }, points.map((p) => {
        const slot = h('div', {
          class: 'col-slot',
          tabindex: '0',
          role: 'img',
          'aria-label': `${longDay(p.day)}: ${fmtNumber(p.value)}`
        }, p.value > 0 ? h('div', { class: 'col-bar', style: { height: `${(p.value / top) * 100}%` } }) : null);
        return withTooltip(slot, fmtNumber(p.value), longDay(p.day));
      })));

    const middle = Math.floor((points.length - 1) / 2);
    const xAxis = h('div', { class: 'col-xaxis', 'aria-hidden': 'true' },
      [0, middle, points.length - 1].map((i) => h('span', { text: fmtDay(points[i].day) })));

    return chartCard(
      t('chart_daily_active'),
      `${t('chart_daily_sub')} · ${t(`dash_range_${state.days}`)}`,
      h('div', { class: 'col-chart' }, plot, xAxis),
      tableView([t('col_date'), t('kpi_active_students')], points.map((p) => [longDay(p.day), fmtNumber(p.value)])));
  }

  // Ranked horizontal bars, largest first, one hue; the value sits at the tip.
  function courseChart(courses) {
    const max = Math.max(1, ...courses.map((c) => c.opens));
    const list = h('ol', { class: 'rank-list' }, courses.map((c) => {
      const title = courseTitle(c.courseId);
      const row = h('li', { class: 'rank-row', tabindex: '0' },
        h('span', { class: 'rank-label', text: title, title }),
        h('span', { class: 'rank-track' },
          c.opens > 0 ? h('span', { class: 'rank-bar', style: { '--w': String(c.opens / max) } }) : null,
          h('span', { class: 'rank-value', text: fmtNumber(c.opens) })));
      return withTooltip(row, fmtNumber(c.opens), `${title} · ${t('chart_learners', { n: fmtNumber(c.learners) })}`);
    }));

    return chartCard(
      t('chart_courses'),
      `${t('chart_courses_sub')} · ${t(`dash_range_${state.days}`)}`,
      list,
      tableView([t('col_course'), t('col_opens'), t('col_learners')],
        courses.map((c) => [courseTitle(c.courseId), fmtNumber(c.opens), fmtNumber(c.learners)])));
  }

  const charts = (data) => h('div', { class: 'chart-grid' }, dailyChart(data.daily), courseChart(data.courses));

  /* ---------- Activity ---------- */

  function activityList(items) {
    if (!items.length) return empty(t('dash_no_activity'));
    return h('ol', { class: 'activity-list' }, items.map((a) =>
      h('li', { class: 'activity-item' },
        h('span', { class: 'activity-icon', 'aria-hidden': 'true', text: ACTIVITY_ICON[a.type] || '•' }),
        h('span', { class: 'activity-text' },
          h('span', { text: t(`act_${a.type}`) }),
          a.courseId ? h('span', { class: 'activity-course', text: courseTitle(a.courseId) }) : null),
        h('time', {
          class: 'activity-time',
          datetime: new Date(a.createdAt).toISOString(),
          title: fmtDateTime(a.createdAt),
          text: fmtRelative(a.createdAt)
        }))));
  }

  // One dialog serves every pop-up: it shows a title and a loading line,
  // and the caller fills in the body.
  function openDialog(title) {
    dialog.querySelector('h2').textContent = title;
    const body = dialog.querySelector('.dash-dialog-body');
    body.replaceChildren(h('p', { class: 'dash-loading', text: t('dash_loading') }));
    if (!dialog.open) dialog.showModal();
    return body;
  }

  async function openActivity(person) {
    const body = openDialog(person.name);
    try {
      const { activity } = await api(`/api/users/${person.id}/activity`);
      body.replaceChildren(activityList(activity));
    } catch {
      body.replaceChildren(empty(t('dash_action_error')));
    }
  }

  dialog.addEventListener('click', (e) => {
    if (e.target === dialog || e.target.closest('[data-close]')) dialog.close();
  });

  /* ---------- Approvals ---------- */

  async function act(request) {
    try {
      await request();
      await reload();
    } catch {
      toast(t('dash_action_error'));
    }
  }

  function changeStatus(person, status) {
    if (status === 'rejected') {
      const key = person.status === 'approved' ? 'dash_confirm_revoke' : 'dash_confirm_reject';
      if (!window.confirm(t(key, { name: person.name }))) return;
    }
    act(() => api(`/api/users/${person.id}/status`, { status }));
  }

  const button = (label, onclick, variant = '') =>
    h('button', { type: 'button', class: `dash-btn ${variant}`.trim(), onclick, text: label });

  function statusButtons(person) {
    if (person.id === state.user.id || person.role === 'admin') return [];
    const buttons = [];
    if (person.status !== 'approved') {
      buttons.push(button(t('dash_approve'), () => changeStatus(person, 'approved'), 'dash-btn-approve'));
    }
    if (person.status === 'pending') {
      buttons.push(button(t('dash_reject'), () => changeStatus(person, 'rejected')));
    }
    if (person.status === 'approved') {
      buttons.push(button(t('dash_revoke'), () => changeStatus(person, 'rejected'), 'dash-btn-quiet dash-btn-danger'));
    }
    return buttons;
  }

  const activityButton = (person) => button(t('dash_activity'), () => openActivity(person), 'dash-btn-quiet');

  // Teachers may act on their own students and admins on anyone but other
  // admins; the server checks the same rule.
  const canManage = (person) => person.id !== state.user.id && person.role !== 'admin';

  async function copyText(text, input) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      input.select();
      document.execCommand('copy');
    }
  }

  async function showResetLink(person) {
    const body = openDialog(t('dash_reset_link_title', { name: person.name }));
    try {
      const { url, expiresAt } = await api(`/api/users/${person.id}/reset-link`, {});
      const input = h('input', {
        type: 'text',
        class: 'dash-link-input',
        value: url,
        readonly: true,
        'aria-label': t('dash_reset_link_title', { name: person.name }),
        onfocus: (e) => e.target.select()
      });
      const copy = button(t('dash_copy'), async () => {
        await copyText(url, input);
        copy.textContent = t('dash_copied');
      }, 'dash-btn-approve');
      body.replaceChildren(
        h('p', { class: 'dash-dialog-text', text: t('dash_reset_link_help', { name: person.name, time: fmtDateTime(expiresAt) }) }),
        h('div', { class: 'dash-link-row' }, input, copy));
      copy.focus();
    } catch {
      body.replaceChildren(empty(t('dash_action_error')));
    }
  }

  const resetButton = (person) =>
    (canManage(person) ? button(t('dash_reset_link'), () => showResetLink(person), 'dash-btn-quiet') : null);

  function deleteUser(person) {
    if (!window.confirm(t('dash_confirm_delete', { name: person.name }))) return;
    act(() => api(`/api/users/${person.id}`, {}, 'DELETE'));
  }

  const deleteButton = (person) =>
    (state.user.role === 'admin' && canManage(person)
      ? button(t('dash_delete'), () => deleteUser(person), 'dash-btn-quiet dash-btn-danger')
      : null);

  function pendingQueue(people, { showRole }) {
    if (!people.length) return empty(t('dash_no_pending'));
    return h('ul', { class: 'queue' }, people.map((p) =>
      h('li', { class: 'queue-item' },
        h('div', { class: 'queue-who' },
          h('strong', { text: p.name }),
          h('span', { class: 'queue-meta', text: `${p.email} · ${t('dash_joined_on', { date: fmtDate(p.createdAt) })}` }),
          showRole
            ? h('span', { class: 'queue-tags' },
              roleChip(p.role),
              p.role === 'student'
                ? h('span', { class: 'queue-meta', text: `${t('col_teacher')}: ${p.teacherName || t('dash_no_teacher')}` })
                : null)
            : null),
        h('div', { class: 'dash-actions' }, statusButtons(p)))));
  }

  /* ---------- People tables ---------- */

  function teacherPicker(person) {
    const teachers = state.data.people.filter((p) => p.role === 'teacher' && p.status === 'approved');
    if (person.teacherId && !teachers.some((x) => x.id === person.teacherId)) {
      teachers.push({ id: person.teacherId, name: person.teacherName });
    }
    return h('select', {
      class: 'dash-select dash-select-sm',
      'aria-label': `${t('col_teacher')}: ${person.name}`,
      onchange: (e) => act(() =>
        api(`/api/users/${person.id}/teacher`, { teacherId: e.target.value ? Number(e.target.value) : null }))
    },
    h('option', { value: '', selected: !person.teacherId, text: t('dash_no_teacher') }),
    teachers.map((x) => h('option', { value: String(x.id), selected: x.id === person.teacherId, text: x.name })));
  }

  const personCell = (p) =>
    h('td', null, h('div', { class: 'person' }, h('strong', { text: p.name }), h('span', { text: p.email })));
  const numCell = (n) => h('td', { class: 'num', text: fmtNumber(n) });
  const textCell = (text) => h('td', { text });

  function personRow(p, mode) {
    const actions = h('td', null, h('div', { class: 'dash-actions' },
      activityButton(p), statusButtons(p), resetButton(p), deleteButton(p)));
    if (mode === 'teacher') {
      return h('tr', null,
        personCell(p),
        h('td', null, statusChip(p.status)),
        textCell(fmtRelative(p.lastActiveAt)),
        numCell(p.opens),
        numCell(p.coursesOpened),
        actions);
    }
    let teacherCell;
    if (p.role === 'student') teacherCell = h('td', null, teacherPicker(p));
    else if (p.role === 'teacher') teacherCell = textCell(`${fmtNumber(p.studentCount)} ${t('col_students')}`);
    else teacherCell = textCell('—');
    return h('tr', null,
      personCell(p),
      h('td', null, roleChip(p.role)),
      h('td', null, statusChip(p.status)),
      teacherCell,
      textCell(fmtDate(p.createdAt)),
      textCell(fmtRelative(p.lastActiveAt)),
      numCell(p.opens),
      actions);
  }

  function peopleTable(people, mode) {
    const f = state.filters;
    const tbody = h('tbody');
    const noMatch = h('p', { class: 'dash-empty', text: t('dash_no_results'), hidden: true });
    const count = h('span', { class: 'dash-pager-count', 'aria-live': 'polite' });
    const more = button(t('dash_show_more'), () => { state.shown += PAGE_SIZE; fill(); });
    const pager = h('div', { class: 'dash-pager' }, count, more);

    // Draws the first state.shown matching rows; "Show more" adds a page.
    function fill() {
      const q = f.q.trim().toLowerCase();
      const rows = people.filter((p) =>
        (mode !== 'admin' || f.role === 'all' || p.role === f.role) &&
        (f.status === 'all' || p.status === f.status) &&
        (!q || p.name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q)));
      const visible = rows.slice(0, state.shown);
      tbody.replaceChildren(...visible.map((p) => personRow(p, mode)));
      noMatch.hidden = rows.length > 0;
      pager.hidden = rows.length <= PAGE_SIZE;
      more.hidden = visible.length >= rows.length;
      count.textContent = t('dash_showing', { shown: fmtNumber(visible.length), total: fmtNumber(rows.length) });
    }

    const refilter = () => { state.shown = PAGE_SIZE; fill(); };

    const filterSelect = (key, values, label) =>
      h('select', {
        class: 'dash-select',
        'aria-label': t(key === 'role' ? 'col_role' : 'col_status'),
        onchange: (e) => { f[key] = e.target.value; refilter(); }
      }, values.map((v) => h('option', { value: v, selected: f[key] === v, text: label(v) })));

    const controls = h('div', { class: 'dash-filters' },
      h('input', {
        type: 'search',
        class: 'dash-search',
        placeholder: t('dash_search'),
        'aria-label': t('dash_search'),
        value: f.q,
        oninput: (e) => { f.q = e.target.value; refilter(); }
      }),
      mode === 'admin'
        ? filterSelect('role', ['all', 'student', 'teacher', 'admin'], (v) => (v === 'all' ? t('dash_all') : t(`role_${v}`)))
        : null,
      filterSelect('status', ['all', 'pending', 'approved', 'rejected'], (v) => (v === 'all' ? t('dash_all') : t(`status_${v}`))));

    const columns = mode === 'admin'
      ? ['col_name', 'col_role', 'col_status', 'col_teacher', 'col_joined', 'col_last_active', 'col_opens', 'col_actions']
      : ['col_name', 'col_status', 'col_last_active', 'col_opens', 'col_courses', 'col_actions'];

    fill();
    return h('div', null,
      controls,
      h('div', { class: 'table-scroll' },
        h('table', { class: 'dash-table' },
          h('thead', null, h('tr', null, columns.map((key) =>
            h('th', { scope: 'col', class: ['col_opens', 'col_courses'].includes(key) ? 'num' : null, text: t(key) })))),
          tbody)),
      noMatch,
      pager);
  }

  function teachersTable(people) {
    const teachers = people
      .filter((p) => p.role === 'teacher')
      .sort((a, b) => b.studentCount - a.studentCount || a.name.localeCompare(b.name));
    if (!teachers.length) return empty(t('dash_no_teachers'));

    const columns = ['col_name', 'col_status', 'col_students', 'col_pending', 'col_active', 'col_last_active', 'col_actions'];
    return h('div', { class: 'table-scroll' },
      h('table', { class: 'dash-table' },
        h('thead', null, h('tr', null, columns.map((key) =>
          h('th', { scope: 'col', class: ['col_students', 'col_pending', 'col_active'].includes(key) ? 'num' : null, text: t(key) })))),
        h('tbody', null, teachers.map((p) =>
          h('tr', null,
            personCell(p),
            h('td', null, statusChip(p.status)),
            numCell(p.studentCount),
            numCell(p.pendingCount),
            numCell(p.activeStudents),
            textCell(fmtRelative(p.lastActiveAt)),
            h('td', null, h('div', { class: 'dash-actions' }, activityButton(p), statusButtons(p))))))));
  }

  /* ---------- Account ---------- */

  function accountSection(user) {
    const errorBox = h('div', { class: 'auth-error', role: 'alert', hidden: true });
    const done = h('p', { class: 'dash-success', role: 'status', hidden: true, text: t('account_password_changed') });
    const submit = h('button', { type: 'submit', class: 'btn btn-primary btn-sm', text: t('reset_submit') });
    const field = (name, label, autocomplete, hint) =>
      h('label', { class: 'auth-field' },
        h('span', { text: label }),
        h('input', { type: 'password', name, autocomplete, maxlength: '128', required: true }),
        hint ? h('small', { class: 'auth-hint', text: hint }) : null);

    function showError(code) {
      errorBox.hidden = !code;
      if (code) errorBox.textContent = t(TRANSLATIONS.en[`auth_err_${code}`] ? `auth_err_${code}` : 'auth_err_server_error');
    }

    const form = h('form', {
      class: 'account-form',
      novalidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        const currentPassword = form.elements.current.value;
        const newPassword = form.elements.next.value;
        done.hidden = true;
        if (!currentPassword) return showError('wrong_password');
        if (newPassword.length < 8 || newPassword.length > 128) return showError('weak_password');
        showError(null);
        submit.disabled = true;
        try {
          await api('/api/auth/change-password', { currentPassword, newPassword });
          form.reset();
          done.hidden = false;
        } catch (err) {
          showError(err.status ? err.message : 'network_error');
        }
        submit.disabled = false;
      }
    },
    h('h3', { text: t('account_change_password') }),
    // Lets password managers file the new password under the right account.
    h('input', { type: 'email', name: 'username', autocomplete: 'username', value: user.email, readonly: true, hidden: true }),
    field('current', t('account_current_password'), 'current-password'),
    field('next', t('account_new_password'), 'new-password', t('auth_password_hint')),
    errorBox,
    done,
    submit);

    return section(t('account_title'), form);
  }

  /* ---------- Views ---------- */

  function studentView(user, data) {
    const parts = [header(t('dash_student_title'), user,
      user.teacher ? `${t('dash_your_teacher')}: ${user.teacher.name}` : null)];

    if (user.status === 'pending') {
      parts.push(notice('warning', user.teacher
        ? t('dash_pending_teacher', { teacher: user.teacher.name })
        : t('dash_pending_admin')));
    } else if (user.status === 'rejected') {
      parts.push(notice('critical', t('dash_rejected_student')));
    }

    parts.push(kpiRow([
      { label: t('kpi_courses_opened'), value: data.totals.coursesOpened, note: t('kpi_all_time') },
      { label: t('kpi_total_opens'), value: data.totals.opens, note: t('kpi_all_time') },
      { label: t('kpi_last_active'), value: fmtRelative(data.totals.lastActiveAt) }
    ]));

    const canOpen = user.status === 'approved';
    const browse = h('a', { class: 'btn btn-primary btn-sm', href: '/courses.html', text: t('dash_browse') });
    parts.push(section(t('dash_continue'), data.courses.length
      ? h('ul', { class: 'learn-list' }, data.courses.map((c) => {
        const id = encodeURIComponent(c.courseId);
        const link = (kind, label, variant) => h('a', {
          class: `btn ${variant} btn-sm`, href: `/go/${kind}/${id}`, target: '_blank', rel: 'noopener noreferrer', text: label
        });
        return h('li', { class: 'learn-item' },
          h('div', { class: 'queue-who' },
            h('strong', { text: courseTitle(c.courseId) }),
            h('span', { class: 'queue-meta', text: t('dash_last_opened', { time: fmtRelative(c.lastOpenedAt) }) })),
          canOpen
            ? h('div', { class: 'dash-actions' },
              link('module', t('btn_open_module'), 'btn-primary'),
              state.courses.get(c.courseId)?.hasNotes ? link('notes', t('btn_open_notes'), 'btn-secondary') : null)
            : null);
      }))
      : h('div', { class: 'dash-empty dash-empty-action' }, h('span', { text: t('dash_start') }), browse)));

    parts.push(section(t('dash_recent_activity'), activityList(data.recent)));
    return parts;
  }

  function teacherView(user, data) {
    const parts = [header(t('dash_teacher_title'), user)];
    if (user.status !== 'approved') {
      parts.push(user.status === 'pending'
        ? notice('warning', t('dash_teacher_pending'))
        : notice('critical', t('dash_teacher_rejected')));
      return parts;
    }

    const s = data.summary;
    const period = t(`dash_range_${state.days}`);
    parts.push(rangeFilter(), kpiRow([
      { label: t('kpi_my_students'), value: s.students.approved, note: t('kpi_approved_note') },
      { label: t('kpi_waiting'), value: s.students.pending },
      { label: t('kpi_active_students'), value: s.activeStudents, note: period },
      { label: t('kpi_opens'), value: s.opens, note: period }
    ]));

    parts.push(section(t('dash_pending_students'),
      pendingQueue(data.students.filter((p) => p.status === 'pending'), { showRole: false })));
    parts.push(charts(data));
    parts.push(section(t('dash_my_students'),
      data.students.length ? peopleTable(data.students, 'teacher') : empty(t('dash_no_students'))));
    return parts;
  }

  function adminView(user, data) {
    const s = data.summary;
    const period = t(`dash_range_${state.days}`);
    const pending = data.people
      .filter((p) => p.status === 'pending')
      .sort((a, b) => (a.role === 'teacher' ? 0 : 1) - (b.role === 'teacher' ? 0 : 1) || a.createdAt - b.createdAt);

    return [
      header(t('dash_admin_title'), user),
      rangeFilter(),
      kpiRow([
        { label: t('kpi_students'), value: s.students.approved, note: t('kpi_approved_note') },
        { label: t('kpi_teachers'), value: s.teachers.approved, note: t('kpi_approved_note') },
        { label: t('kpi_pending'), value: s.students.pending + s.teachers.pending },
        { label: t('kpi_active_students'), value: s.activeStudents, note: period },
        { label: t('kpi_opens'), value: s.opens, note: period }
      ]),
      section(t('dash_pending_all'), pendingQueue(pending, { showRole: true })),
      charts(data),
      section(t('dash_teachers'), teachersTable(data.people)),
      section(t('dash_people'), peopleTable(data.people, 'admin'))
    ];
  }

  /* ---------- Loading ---------- */

  function render() {
    hideTooltip();
    const { user, data } = state;
    let parts;
    if (user.role === 'admin') parts = adminView(user, data);
    else if (user.role === 'teacher') parts = teacherView(user, data);
    else parts = studentView(user, data);
    // The account form survives refreshes so a half-typed password is kept;
    // it is rebuilt only when the language changes.
    if (!state.account || state.accountLang !== lang()) {
      state.account = accountSection(user);
      state.accountLang = lang();
    }
    root.replaceChildren(...parts, state.account);
    state.rendered = true;
  }

  function overviewUrl() {
    const { role, status } = state.user;
    const query = `?days=${state.days}&tz=${-new Date().getTimezoneOffset()}`;
    if (status === 'approved' && role === 'admin') return `/api/admin/overview${query}`;
    if (status === 'approved' && role === 'teacher') return `/api/teacher/overview${query}`;
    if (role === 'student') return '/api/me/overview';
    return null; // a teacher awaiting approval only sees a notice
  }

  async function fetchData() {
    const url = overviewUrl();
    state.data = url ? await api(url) : null;
    state.loadedAt = Date.now();
  }

  // Keeps the current view on screen, dimmed, while new figures load.
  async function reload() {
    root.classList.add('is-refreshing');
    try {
      await fetchData();
      render();
    } catch {
      toast(t('dash_load_error'));
    } finally {
      root.classList.remove('is-refreshing');
    }
  }

  async function start() {
    const user = await MedhaAuth.ready;
    if (!user) {
      window.location.replace('/login.html?next=%2Fdashboard.html');
      return;
    }
    state.user = user;
    try {
      const [{ courses }] = await Promise.all([api('/api/courses'), fetchData()]);
      state.courses = new Map(courses.map((c) => [c.id, c]));
      render();
    } catch {
      root.replaceChildren(notice('critical', t('dash_load_error')));
    }
  }

  window.addEventListener('medhaskill:langchange', () => {
    if (state.rendered) render();
  });

  // Coming back from a module tab: show the visit that was just recorded.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.rendered && Date.now() - state.loadedAt > 30000) reload();
  });

  window.addEventListener('scroll', hideTooltip, { passive: true });

  start();
})();
