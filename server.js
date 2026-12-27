const path = require('path');
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

const APP_URL = 'https://app.postoque.com';
const SESSION_SECRET = process.env.SESSION_SECRET || 'postoque-dev-secret-change-me';
const DEMO_USER_EMAIL = (process.env.DEMO_USER_EMAIL || 'zinergeco@gmail.com').toLowerCase();
const DEMO_USER_PASSWORD_HASH = process.env.DEMO_USER_PASSWORD_HASH || '';

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.set('trust proxy', 1);

app.use(express.urlencoded({ extended: false }));
// A bodyless or wrong-Content-Type POST (bots, scanners) leaves req.body
// undefined rather than {} — the exact crash-loop class product-app hit on
// its own newly-public /login (see decisions.md, "Real auth & multi-user
// roles"). /beta-signup is this site's first public POST endpoint doing
// real work, so the same guard is applied proactively rather than waiting
// for the same incident to repeat here.
app.use((req, res, next) => {
  if (!req.body) req.body = {};
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

app.use(
  session({
    name: 'postoque.sid',
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 1000 * 60 * 60 * 8, // 8 hours
    },
  })
);

app.use((req, res, next) => {
  res.locals.user = req.session.user || null;
  res.locals.year = new Date().getFullYear();
  res.set('X-Robots-Tag', 'noindex');
  next();
});

function requireAuth(req, res, next) {
  if (req.session.user) return next();
  return res.redirect('/signups');
}

const listSignups = db.prepare(`SELECT * FROM beta_signups ORDER BY created_at DESC`);

// PostOQue is private, so postoque.com has no pages of its own: every address
// goes to the app, which shows its sign-in page. Temporary redirects, so
// browsers don't remember them if this ever changes.
//
// The one thing kept here is the list of people who signed up on the old
// landing page. Sign in at /signups with this site's own account to download it.
app.get('/signups', (req, res) => {
  if (req.session.user) return res.redirect('/admin/beta-signups.csv');
  res.render('login', { error: req.query.error === '1' });
});

app.post('/signups', (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const password = req.body.password || '';

  const validEmail = email && email === DEMO_USER_EMAIL;
  const validPassword =
    validEmail && DEMO_USER_PASSWORD_HASH && bcrypt.compareSync(password, DEMO_USER_PASSWORD_HASH);

  if (!validEmail || !validPassword) {
    return res.redirect('/signups?error=1');
  }

  req.session.user = { email: DEMO_USER_EMAIL };
  res.redirect('/admin/beta-signups.csv');
});

// A real export, not a decorative button — the only way to actually get
// beta signups out of this site, behind its own account. Mirrors the CSV-export
// pattern InsightQue/AdminQue established in product-app (esc() quoting,
// Content-Disposition: attachment, no library).
function csvEsc(value) {
  const s = String(value == null ? '' : value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

app.get('/admin/beta-signups.csv', requireAuth, (req, res) => {
  const rows = listSignups.all();
  const header = ['id', 'email', 'name', 'company', 'note', 'created_at'];
  const lines = [header.join(',')];
  for (const row of rows) {
    lines.push(header.map((key) => csvEsc(row[key])).join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="beta-signups.csv"');
  res.send(lines.join('\n'));
});

app.use((req, res) => {
  res.redirect(302, `${APP_URL}/login`);
});

app.listen(PORT, () => {
  console.log(`PostoQue site listening on port ${PORT}`);
  if (!DEMO_USER_PASSWORD_HASH) {
    console.warn('WARNING: DEMO_USER_PASSWORD_HASH is not set — demo login will always fail.');
  }
});
