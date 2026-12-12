/* ==========================================================================
   MedhaSkill - Courses Data, Filtering & Rendering
   ========================================================================== */

const COURSES_DATA = [
  {
    id: 'food-production-1',
    category: 'Food Production',
    part: '1',
    partLabelEn: 'Part 1',
    partLabelHi: 'भाग 1',
    titleEn: 'Food Production – ITI Grade 2 / Part 1',
    titleHi: 'खाद्य उत्पादन – ITI ग्रेड 2 / भाग 1',
    descEn: 'Food processing, kitchen hygiene, equipment and basic culinary science.',
    descHi: 'खाद्य प्रसंस्करण, रसोई स्वच्छता, उपकरण और बुनियादी पाक विज्ञान।',
    moduleUrl: 'https://food-production-for-iti-grade-2.vercel.app',
    notesUrl: 'https://medhaskill.vercel.app/Food_Production_part%201.pdf',
    image: 'https://images.unsplash.com/photo-1556910103-1c02745aae4d?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'food-production-2',
    category: 'Food Production',
    part: '2',
    partLabelEn: 'Part 2',
    partLabelHi: 'भाग 2',
    titleEn: 'Food Production – ITI Part 2',
    titleHi: 'खाद्य उत्पादन – ITI भाग 2',
    descEn: 'Advanced food preservation, nutrition science, baking techniques and professional kitchen management.',
    descHi: 'उन्नत खाद्य संरक्षण, पोषण विज्ञान, बेकिंग तकनीक और व्यावसायिक रसोई प्रबंधन।',
    moduleUrl: 'https://food-production-for-iti-part-2.vercel.app',
    notesUrl: 'https://medhaskill.vercel.app/Food_Production_part%202.pdf',
    image: 'https://images.unsplash.com/photo-1507048331197-7d4ac70811cf?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'diesel-mechanic-1',
    category: 'Diesel Mechanic',
    part: '1',
    partLabelEn: 'Part 1',
    partLabelHi: 'भाग 1',
    titleEn: 'Diesel Mechanic – ITI Part 1',
    titleHi: 'डीजल मैकेनिक – ITI भाग 1',
    descEn: 'Diesel engine principles, combustion cycles, engine components and workshop safety.',
    descHi: 'डीजल इंजन सिद्धांत, दहन चक्र, इंजन के पुर्जे और कार्यशाला सुरक्षा।',
    moduleUrl: 'https://diesel-mechanic-for-iti.vercel.app',
    notesUrl: 'https://medhaskill.vercel.app/Diesel_Mechanic%20part%201.pdf',
    image: 'https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'diesel-mechanic-2',
    category: 'Diesel Mechanic',
    part: '2',
    partLabelEn: 'Part 2',
    partLabelHi: 'भाग 2',
    titleEn: 'Diesel Mechanic – ITI Part 2',
    titleHi: 'डीजल मैकेनिक – ITI भाग 2',
    descEn: 'Fuel injection systems, turbochargers, cooling, lubrication and engine troubleshooting.',
    descHi: 'ईंधन इंजेक्शन सिस्टम, टर्बोचार्जर, कूलिंग, स्नेहन और इंजन समस्या निवारण।',
    moduleUrl: 'https://diesel-mechanic-for-iti-part-2.vercel.app',
    notesUrl: 'https://medhaskill.vercel.app/Diesel_Mechanics_part%202.pdf',
    image: 'https://images.unsplash.com/photo-1530046339160-ce3e530c7d2f?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'electrician-1',
    category: 'Electrician',
    part: '1',
    partLabelEn: 'Part 1',
    partLabelHi: 'भाग 1',
    titleEn: 'Electrician Skill Lab – ITI Part 1',
    titleHi: 'इलेक्ट्रीशियन स्किल लैब – ITI भाग 1',
    descEn: 'Electrical safety, circuit principles, wiring practices and basic electrical equipment.',
    descHi: 'विद्युत सुरक्षा, सर्किट सिद्धांत, वायरिंग अभ्यास और बुनियादी विद्युत उपकरण।',
    moduleUrl: 'https://electrician-skilllab.vercel.app',
    notesUrl: 'https://medhaskill.vercel.app/Electrician_part%201.pdf',
    image: 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'electrician-2',
    category: 'Electrician',
    part: '2',
    partLabelEn: 'Part 2',
    partLabelHi: 'भाग 2',
    titleEn: 'Electrician Skill Lab – ITI Part 2',
    titleHi: 'इलेक्ट्रीशियन स्किल लैब – ITI भाग 2',
    descEn: 'Motor control, transformers, earthing systems and advanced electrical troubleshooting.',
    descHi: 'मोटर नियंत्रण, ट्रांसफार्मर, अर्थिंग सिस्टम और उन्नत विद्युत समस्या निवारण।',
    moduleUrl: 'https://electrician-part-2.vercel.app',
    notesUrl: 'https://medhaskill.vercel.app/Electrician_part%202.pdf',
    image: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'fitter-1',
    category: 'Fitter',
    part: 'none',
    partLabelEn: 'Skill Lab',
    partLabelHi: 'स्किल लैब',
    titleEn: 'Fitter Skill Lab – ITI',
    titleHi: 'फिटर स्किल लैब – ITI',
    descEn: 'Precision measuring instruments, bench fitting, filing, marking and metal assembly.',
    descHi: 'सटीक माप उपकरण, बेंच फिटिंग, फाइलिंग, मार्किंग और धातु असेंबली।',
    moduleUrl: 'https://fitter-skilllab.vercel.app',
    notesUrl: 'https://medhaskill.vercel.app/Fitter_Workshop_Fundamentals.pdf',
    image: 'https://images.unsplash.com/photo-1504917595217-d4dc5ebe6122?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'turner-1',
    category: 'Turner',
    part: 'none',
    partLabelEn: 'Skill Lab',
    partLabelHi: 'स्किल लैब',
    titleEn: 'Turner Skill Lab – ITI',
    titleHi: 'टर्नर स्किल लैब – ITI',
    descEn: 'Lathe machine operations, turning, facing, threading and precision cylindrical machining.',
    descHi: 'लेथ मशीन संचालन, टर्निंग, फेसिंग, थ्रेडिंग और सटीक बेलनाकार मशीनिंग।',
    moduleUrl: 'https://turner-skilllab.vercel.app',
    notesUrl: 'https://medhaskill.vercel.app/Lathe_Machining_Guide.pdf',
    image: 'https://images.unsplash.com/photo-1565043666747-69f6646db940?auto=format&fit=crop&w=800&q=80'
  }
];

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

      const notesBtn = course.notesUrl
        ? `<a href="${course.notesUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">${openNotesText}</a>`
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
              <a href="${course.moduleUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">${openModuleText}</a>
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
  renderCourses();
});
