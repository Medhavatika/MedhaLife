/* ==========================================================================
   MedhaSkill - Main UI Interactions
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  const hamburger = document.getElementById('hamburgerBtn');
  const navLinks = document.getElementById('navLinks');

  if (hamburger && navLinks) {
    hamburger.addEventListener('click', () => {
      const isOpen = navLinks.classList.toggle('open');
      hamburger.setAttribute('aria-expanded', String(isOpen));
    });

    navLinks.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        navLinks.classList.remove('open');
        hamburger.setAttribute('aria-expanded', 'false');
      });
    });
  }
});


// Scroll Reveal with IntersectionObserver
document.addEventListener('DOMContentLoaded', () => {
  const revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && revealEls.length > 0) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );
    revealEls.forEach((el) => observer.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('is-visible'));
  }

  // FAQ Accordion
  document.querySelectorAll('.faq-question').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = btn.closest('.faq-item');
      const isOpen = item.classList.contains('open');
      document.querySelectorAll('.faq-item.open').forEach((openItem) => {
        openItem.classList.remove('open');
        const qBtn = openItem.querySelector('.faq-question');
        if (qBtn) qBtn.setAttribute('aria-expanded', 'false');
      });
      if (!isOpen) {
        item.classList.add('open');
        btn.setAttribute('aria-expanded', 'true');
      }
    });
  });
});


// Sticky Navbar Scroll Transition & Extended Reveals
document.addEventListener('DOMContentLoaded', () => {
  const navbar = document.querySelector('.navbar');
  if (navbar) {
    const onScroll = () => {
      navbar.classList.toggle('scrolled', window.scrollY > 24);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  const allReveals = document.querySelectorAll('.reveal-up, .reveal-left, .reveal-right, .reveal-zoom');
  if ('IntersectionObserver' in window && allReveals.length > 0) {
    const revObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
          }
        });
      },
      { threshold: 0.14 }
    );
    allReveals.forEach((el) => revObserver.observe(el));
  } else {
    allReveals.forEach((el) => el.classList.add('is-visible'));
  }

  // Verified Stat Counter Animation
  const counters = document.querySelectorAll('.stat-counter[data-target]');
  if ('IntersectionObserver' in window && counters.length > 0) {
    const countObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const el = entry.target;
            const target = parseInt(el.dataset.target, 10);
            if (!isNaN(target) && !el.dataset.counted) {
              el.dataset.counted = 'true';
              let current = 0;
              const step = Math.max(1, Math.ceil(target / 20));
              const timer = setInterval(() => {
                current += step;
                if (current >= target) {
                  el.textContent = String(target);
                  clearInterval(timer);
                } else {
                  el.textContent = String(current);
                }
              }, 35);
            }
          }
        });
      },
      { threshold: 0.4 }
    );
    counters.forEach((c) => countObserver.observe(c));
  }
});


// Grapheme-Safe Typewriter Animation for Hero Headline
document.addEventListener('DOMContentLoaded', () => {
  const target = document.getElementById('heroTypewriter');
  if (!target) return;

  const phrasesByLang = {
    hi: [
      'अपना भविष्य बनाएं।',
      'नई तकनीक सीखें।',
      'अपने हुनर को निखारें।',
      'आत्मनिर्भर बनें।'
    ],
    en: [
      'Build Your Future.',
      'Master New Tech.',
      'Sharpen Your Craft.',
      'Become Self-Reliant.'
    ]
  };

  function segmentGraphemes(text, lang) {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      const segmenter = new Intl.Segmenter(lang, { granularity: 'grapheme' });
      return Array.from(segmenter.segment(text), (s) => s.segment);
    }
    return Array.from(text);
  }

  let timerId = null;
  let phraseIdx = 0;
  let charIdx = 0;
  let isDeleting = false;

  const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function startTypewriter() {
    if (timerId) clearTimeout(timerId);
    const lang = typeof getCurrentLanguage === 'function' ? getCurrentLanguage() : 'hi';
    const phrases = phrasesByLang[lang] || phrasesByLang.hi;

    if (prefersReduced) {
      target.textContent = phrases[0];
      return;
    }

    phraseIdx = 0;
    charIdx = 0;
    isDeleting = false;

    function tick() {
      const currentPhrase = phrases[phraseIdx];
      const graphemes = segmentGraphemes(currentPhrase, lang);

      if (!isDeleting) {
        charIdx++;
        target.textContent = graphemes.slice(0, charIdx).join('');
        if (charIdx >= graphemes.length) {
          isDeleting = true;
          timerId = setTimeout(tick, 1800);
          return;
        }
        timerId = setTimeout(tick, 75);
      } else {
        charIdx--;
        target.textContent = graphemes.slice(0, charIdx).join('');
        if (charIdx <= 0) {
          isDeleting = false;
          phraseIdx = (phraseIdx + 1) % phrases.length;
          timerId = setTimeout(tick, 350);
          return;
        }
        timerId = setTimeout(tick, 42);
      }
    }

    tick();
  }

  startTypewriter();
  window.addEventListener('medhaskill:langchange', startTypewriter);
});
