'use strict';

const path = require('node:path');
const express = require('express');
const { createAuth } = require('./auth');
const { listCourses, createCourseLinkHandler } = require('./courses');
const { createActivityStore } = require('./activity');
const { createDashboardRouter } = require('./dashboard');

const SITE_ROOT = path.join(__dirname, '..');

// Only these files and folders are served. The project root also holds the
// server code, package files and the database, which must never be public.
const PAGES = ['index.html', 'courses.html', 'login.html'];
const SIGNED_IN_PAGES = ['dashboard.html'];
const ASSET_DIRS = ['css', 'js', 'assets'];

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' data: https://images.unsplash.com",
  "connect-src 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
].join('; ');

function createApp({ db, secureCookies = false, trustProxy = false, rateLimits } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': CONTENT_SECURITY_POLICY,
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Cross-Origin-Opener-Policy': 'same-origin',
    });
    if (secureCookies) {
      res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  const activity = createActivityStore(db);
  const auth = createAuth(db, { activity, secureCookies, limits: rateLimits });

  app.use('/api', express.json({ limit: '10kb' }), auth.loadUser, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api/auth', auth.router);
  app.get('/api/courses', listCourses);
  app.use('/api', createDashboardRouter(db, activity));
  app.get('/go/:kind/:id', auth.loadUser, createCourseLinkHandler(activity));

  app.get('/', (req, res) => res.sendFile(path.join(SITE_ROOT, 'index.html')));
  for (const page of PAGES) {
    app.get(`/${page}`, (req, res) => res.sendFile(path.join(SITE_ROOT, page)));
  }
  // The page is only a shell (its data comes from role-checked APIs), but
  // sending signed-out visitors straight to sign-in avoids a flash.
  for (const page of SIGNED_IN_PAGES) {
    app.get(`/${page}`, auth.loadUser, (req, res) => {
      if (!req.user) return res.redirect(302, `/login.html?next=${encodeURIComponent(`/${page}`)}`);
      res.set('Cache-Control', 'no-store');
      res.sendFile(path.join(SITE_ROOT, page));
    });
  }
  for (const dir of ASSET_DIRS) {
    app.use(`/${dir}`, express.static(path.join(SITE_ROOT, dir), { index: false }));
  }

  app.use((req, res) => {
    if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'not_found' });
    res.status(404).type('text').send('Not found');
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid_json' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'payload_too_large' });

    console.error(err);
    if (req.path.startsWith('/api/')) return res.status(500).json({ error: 'server_error' });
    res.status(500).type('text').send('Server error');
  });

  app.locals.pruneExpiredSessions = auth.pruneExpiredSessions;
  return app;
}

module.exports = { createApp };
