const path = require('path');
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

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
  next();
});

function requireAuth(req, res, next) {
  if (req.session.user) return next();
  return res.redirect('/login');
}

// Real status per module, matching what's actually live on app.postoque.com
// today (see decisions.md for the full build log behind every line here) —
// not the aspirational mockup copy this file shipped with originally.
// 'live' modules are real and running in production; 'soon' is the one
// module (BlogQue) that genuinely isn't built yet.
const MODULES = [
  { key: 'HubQue', status: 'live', desc: 'The command centre — real, live-computed stats across every brand: briefs by status, what’s blocked, what’s scheduled, what shipped this week.' },
  { key: 'BrandQue', status: 'live', desc: 'One voice pack per brand — tone notes, banned phrases, link style — read by every draft ContentQue writes for it.' },
  { key: 'ConnectQue', status: 'live', desc: 'Connect Bluesky and Mastodon in minutes, no app review needed. Meta, LinkedIn, X, TikTok and YouTube are in review now.' },
  { key: 'PlanQue', status: 'live', desc: 'An idea inbox fed by hand or by a bulk spreadsheet import, validated against your real brands before anything is saved.' },
  { key: 'ContentQue', status: 'live', desc: 'Write a brief once, get on-brand drafts back per channel from Claude — with real character-limit and brand-voice checks before it ever reaches approval.' },
  { key: 'MediaQue', status: 'live', desc: 'A real per-brand image library — upload once, attach to any post, no re-uploading the same asset five times.' },
  { key: 'ApprovalQue', status: 'live', desc: 'Nothing publishes or sends without a real human yes, enforced on the server, not just hidden in the UI. Built to work from a phone.' },
  { key: 'SocialQue', status: 'live', desc: 'A shared calendar across every brand and channel, built entirely from what’s genuinely scheduled.' },
  { key: 'PublishQue', status: 'live', desc: 'A real queue and dispatcher, with every attempt logged. Live sends go out to Bluesky and Mastodon today.' },
  { key: 'EmailQue', status: 'live', desc: 'Lists, campaigns and automated sequences, a real opt-in form and bounce handling — sending goes live the moment your ESP is connected.' },
  { key: 'InsightQue', status: 'live', desc: 'Real activity analytics across every channel, plus a weekly read written by Claude from your own numbers — never an invented one.' },
  { key: 'AutoQue', status: 'live', desc: 'Recipes that refill an empty queue and escalate stale approvals on a real schedule, no clicking required.' },
  { key: 'DevQue', status: 'live', desc: 'A real, scoped REST API and a remote MCP server — script PostoQue or hand it straight to Claude.' },
  { key: 'AdminQue', status: 'live', desc: 'Real multi-user roles, a real audit log of every change, and live usage tracked against your plan.' },
  { key: 'BlogQue', status: 'soon', desc: 'Draft and publish long-form posts straight to your website — WordPress, headless CMS or a git-based build. Next up.' },
];

const LIVE_MODULE_COUNT = MODULES.filter((m) => m.status === 'live').length;

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

const insertSignup = db.prepare(
  `INSERT INTO beta_signups (email, name, company, note) VALUES (@email, @name, @company, @note)
   ON CONFLICT(email) DO NOTHING`
);
const findSignupByEmail = db.prepare(`SELECT id FROM beta_signups WHERE email = ?`);
const countSignups = db.prepare(`SELECT COUNT(*) AS n FROM beta_signups`);
const listSignups = db.prepare(`SELECT * FROM beta_signups ORDER BY created_at DESC`);

app.get('/', (req, res) => {
  const flash = req.session.betaFlash || null;
  delete req.session.betaFlash;
  res.render('index', {
    modules: MODULES,
    liveModuleCount: LIVE_MODULE_COUNT,
    totalModuleCount: MODULES.length,
    betaCount: countSignups.get().n,
    betaError: (flash && flash.error) || null,
    betaSuccess: !!(flash && flash.success),
    betaValues: (flash && flash.values) || {},
  });
});

app.post('/beta-signup', (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const name = (req.body.name || '').trim().slice(0, 120);
  const company = (req.body.company || '').trim().slice(0, 120);
  const note = (req.body.note || '').trim().slice(0, 500);

  if (!isValidEmail(email)) {
    req.session.betaFlash = {
      error: 'That doesn’t look like a real email address — try again.',
      values: { email: req.body.email || '', name, company, note },
    };
    return res.redirect('/#beta');
  }

  // Idempotent on purpose: resubmitting an already-registered email is a
  // success from the visitor's point of view, not an error to explain.
  if (!findSignupByEmail.get(email)) {
    insertSignup.run({ email, name, company, note });
  }

  req.session.betaFlash = { success: true };
  res.redirect('/#beta');
});

app.get('/login', (req, res) => {
  if (req.session.user) return res.redirect('/dashboard');
  res.render('login', { error: req.query.error === '1' });
});

app.post('/login', (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const password = req.body.password || '';

  const validEmail = email && email === DEMO_USER_EMAIL;
  const validPassword =
    validEmail && DEMO_USER_PASSWORD_HASH && bcrypt.compareSync(password, DEMO_USER_PASSWORD_HASH);

  if (!validEmail || !validPassword) {
    return res.redirect('/login?error=1');
  }

  req.session.user = { email: DEMO_USER_EMAIL };
  res.redirect('/dashboard');
});

app.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/');
  });
});

app.get('/dashboard', requireAuth, (req, res) => {
  res.render('dashboard', { modules: MODULES, liveModuleCount: LIVE_MODULE_COUNT, totalModuleCount: MODULES.length });
});

// A real export, not a decorative button — the only way to actually get
// beta signups out of this app today, gated behind the same demo session
// every other authenticated view already uses. Mirrors the CSV-export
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
  res.status(404).render('404');
});

app.listen(PORT, () => {
  console.log(`PostoQue site listening on port ${PORT}`);
  if (!DEMO_USER_PASSWORD_HASH) {
    console.warn('WARNING: DEMO_USER_PASSWORD_HASH is not set — demo login will always fail.');
  }
});
