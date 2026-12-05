const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const stars = (n) => { n = Math.round(Number(n) || 0); return '<span class="stars" aria-label="' + n + ' of 5 stars">' + '★'.repeat(n) + '☆'.repeat(5 - n) + '</span>'; };
let me = null, meta = null, toastTimer;

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method, credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

function toast(msg, bad) {
  const t = $('#toast');
  t.textContent = msg; t.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.className = ''), 3000);
}
const view = (html) => { $('#app').innerHTML = html; };
const formData = (form) => Object.fromEntries(new FormData(form));
const go = (h) => { location.hash = h; };

function onSubmit(sel, fn) {
  $(sel).addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type=submit]');
    if (btn) btn.disabled = true;
    try { await fn(formData(e.target), e.target); } catch (err) { toast(err.message, true); }
    if (btn) btn.disabled = false;
  });
}

function renderNav() {
  $('#nav').innerHTML = `<a class="brand" href="#/home">Belajar<b>Bareng</b></a>` + (me
    ? `<a href="#/home">Browse</a><a href="#/mine">My classes</a><a href="#/classes/new">Create class</a><a href="#/profile">${esc(me.name)}</a><button id="logout">Log out</button>`
    : `<a href="#/login">Log in</a><a href="#/register">Sign up</a>`);
  const lo = $('#logout');
  if (lo) lo.onclick = async () => { await api('/auth/logout', { method: 'POST' }); me = null; renderNav(); go('/login'); };
}

//views
function loginView() {
  view(`<div class="panel narrow"><h1>Log in</h1>
    <form id="f" class="stack">
      <label>Email<input name="email" type="email" required autocomplete="email"></label>
      <label>Password<input name="password" type="password" required autocomplete="current-password"></label>
      <button class="btn" type="submit">Log in</button>
    </form><p class="muted">New here? <a href="#/register">Create an account</a>.</p></div>`);
  onSubmit('#f', async (d) => { me = (await api('/auth/login', { method: 'POST', body: d })).user; renderNav(); go('/home'); });
}

function registerView() {
  view(`<div class="panel narrow"><h1>Create your account</h1>
    <form id="f" class="stack">
      <label>Name<input name="name" required minlength="2" maxlength="60" autocomplete="name"></label>
      <label>Email<input name="email" type="email" required autocomplete="email"></label>
      <label>Password<input name="password" type="password" required minlength="8" autocomplete="new-password">
        <small class="muted">At least 8 characters, with a letter and a number.</small></label>
      <button class="btn" type="submit">Sign up</button>
    </form><p class="muted">Already registered? <a href="#/login">Log in</a>.</p></div>`);
  onSubmit('#f', async (d) => { await api('/auth/register', { method: 'POST', body: d }); toast('Account created. Log in to continue.'); go('/login'); });
}

const card = (c) => `<a class="item" href="#/classes/${c.id}">
  <span class="cat">${esc(c.category)}</span><h3>${esc(c.title)}</h3>
  <p>${esc(c.description.slice(0, 140))}${c.description.length > 140 ? '…' : ''}</p>
  <div class="meta"><span>Taught by ${esc(c.teacher_name)}</span><span>${esc(c.method)}</span><span>${esc(c.schedule)}</span>
  <span>${stars(c.avg_rating)} ${c.review_count ? '(' + c.review_count + ')' : 'No reviews yet'}</span></div></a>`;


async function homeView(query) {
  const p = new URLSearchParams(query), q = p.get('q') || '', cat = p.get('category') || '';
  view(`<section class="hero"><h1>Learn something from a friends. Teach something for a friend.</h1>
    <form id="s" class="search" role="search">
      <input name="q" value="${esc(q)}" placeholder="Search classes by name" aria-label="Search classes">
      <select name="category" aria-label="Category"><option value="">All categories</option>
        ${meta.categories.map((c) => `<option ${c === cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <button class="btn" type="submit">Search classes</button></form></section>
    <div id="list" class="list"><p class="muted">Loading classes…</p></div>`);
  $('#s').onsubmit = (e) => { e.preventDefault(); const f = formData(e.target); go('/home?' + new URLSearchParams(f)); };
  const { classes } = await api('/classes?' + new URLSearchParams({ q, category: cat }));
  $('#list').innerHTML = classes.length ? classes.map(card).join('')
    : `<p class="empty">No classes match yet. Try another keyword, or <a href="#/classes/new">create the first one</a>.</p>`;
}

async function detailView(id) {
  const d = await api('/classes/' + id), c = d.class;
  view(`<article class="panel">
    <span class="cat">${esc(c.category)}</span><h1>${esc(c.title)}</h1>
    <p class="meta"><span>Taught by ${esc(c.teacher_name)}</span><span>${esc(c.method)}</span><span>${esc(c.schedule)}</span>
      <span>${d.enrollCount} enrolled</span><span>${stars(c.avg_rating)} ${c.review_count} review(s)</span></p>
    <p style="white-space:pre-wrap">${esc(c.description)}</p>
    ${c.location ? `<p><b>Location or link:</b> ${esc(c.location)}</p>` : ''}
    <div class="row" id="actions"></div></article>
    <section class="panel" id="rv"></section>
    ${!d.isOwner ? `<details class="panel"><summary>Report this class</summary>
      <form id="rp" class="stack"><label>What is wrong?<textarea name="reason" required minlength="10" maxlength="500"></textarea></label>
      <button class="btn alt" type="submit">Send report</button></form></details>` : ''}`);
  const act = $('#actions');
  if (d.isOwner) {
    act.innerHTML = `<a class="btn" href="#/classes/${c.id}/edit">Edit class</a><button class="btn danger" id="del">Delete class</button>`;
    $('#del').onclick = async () => {
      if (!confirm('Delete this class? Enrollments and reviews will be removed too.')) return;
      try { await api('/classes/' + c.id, { method: 'DELETE' }); toast('Class deleted.'); go('/mine'); } catch (e) { toast(e.message, true); }
    };
  } else {
    act.innerHTML = d.enrolled ? `<span class="cat">You are enrolled</span><button class="btn alt" id="en">Leave class</button>` : `<button class="btn" id="en">Enroll in class</button>`;
    $('#en').onclick = async () => {
      try { await api('/classes/' + c.id + '/enroll', { method: d.enrolled ? 'DELETE' : 'POST' }); toast(d.enrolled ? 'You left the class.' : 'You are enrolled.'); detailView(id); } catch (e) { toast(e.message, true); }
    };
  }
  const form = !d.isOwner && d.enrolled ? `<form id="rf" class="stack"><h3>${d.myReview ? 'Update your review' : 'Rate this class'}</h3>
      <label>Stars<select name="rating">${[5, 4, 3, 2, 1].map((n) => `<option value="${n}" ${d.myReview && d.myReview.rating === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label>Your experience<textarea name="comment" maxlength="500">${esc(d.myReview ? d.myReview.comment : '')}</textarea></label>
      <button class="btn" type="submit">Save review</button></form>` : '';
  $('#rv').innerHTML = `<h2>Reviews</h2>` + (d.reviews.length ? d.reviews.map((r) =>
    `<div class="review">${stars(r.rating)} <b>${esc(r.name)}</b><br>${esc(r.comment)}</div>`).join('') : '<p class="empty">No reviews yet.</p>') + form;
  if (form) onSubmit('#rf', async (v) => { await api('/classes/' + c.id + '/reviews', { method: 'POST', body: v }); toast('Review saved.'); detailView(id); });
  if ($('#rp')) onSubmit('#rp', async (v, f) => { await api('/classes/' + c.id + '/reports', { method: 'POST', body: v }); toast('Report sent. Thank you.'); f.reset(); });
}

async function formView(id) {
  const c = id ? (await api('/classes/' + id)).class : { title: '', description: '', category: '', method: '', schedule: '', location: '' };
  const opt = (list, v) => list.map((x) => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('');
  view(`<div class="panel narrow" style="max-width:640px"><h1>${id ? 'Edit class' : 'Create a class'}</h1>
    <form id="f" class="stack">
      <label>Title<input name="title" required minlength="3" maxlength="120" value="${esc(c.title)}"></label>
      <label>Description<textarea name="description" required minlength="10">${esc(c.description)}</textarea></label>
      <label>Category<select name="category" required><option value="">Choose…</option>${opt(meta.categories, c.category)}</select></label>
      <label>Method<select name="method" required><option value="">Choose…</option>${opt(meta.methods, c.method)}</select></label>
      <label>Schedule<input name="schedule" required maxlength="150" placeholder="Saturdays, 10:00–12:00" value="${esc(c.schedule)}"></label>
      <label>Location or meeting link<input name="location" maxlength="255" value="${esc(c.location)}"></label>
      <button class="btn" type="submit">${id ? 'Save changes' : 'Publish class'}</button>
    </form></div>`);
  onSubmit('#f', async (d) => {
    if (id) { await api('/classes/' + id, { method: 'PUT', body: d }); toast('Changes saved.'); go('/classes/' + id); }
    else { const r = await api('/classes', { method: 'POST', body: d }); toast('Class published.'); go('/classes/' + r.id); }
  });
}

async function mineView() {
  view(`<h1>My classes</h1><h2>Teaching</h2><div id="t" class="list"></div><h2 style="margin-top:32px">Learning</h2><div id="l" class="list"></div>`);
  const [t, l] = await Promise.all([api('/classes/mine/teaching'), api('/classes/mine/learning')]);
  $('#t').innerHTML = t.classes.length ? t.classes.map(card).join('') : `<p class="empty">You have not created a class yet. <a href="#/classes/new">Create one</a>.</p>`;
  $('#l').innerHTML = l.classes.length ? l.classes.map(card).join('') : `<p class="empty">You have not enrolled in a class yet. <a href="#/home">Browse classes</a>.</p>`;
}

function profileView() {
  view(`<div class="panel narrow"><h1>Your profile</h1><p class="muted">${esc(me.email)}</p>
    <form id="f" class="stack">
      <label>Name<input name="name" required minlength="2" maxlength="60" value="${esc(me.name)}"></label>
      <label>Current password<input name="currentPassword" type="password" autocomplete="current-password"></label>
      <label>New password (leave blank to keep)<input name="newPassword" type="password" minlength="8" autocomplete="new-password"></label>
      <button class="btn" type="submit">Save profile</button></form></div>`);
  onSubmit('#f', async (d, f) => {
    me = { ...me, ...(await api('/auth/profile', { method: 'PUT', body: d })).user };
    renderNav(); toast('Profile updated.'); f.currentPassword.value = ''; f.newPassword.value = '';
  });
}


async function route() {
  const [path, query = ''] = (location.hash.slice(1) || '/home').split('?');
  const seg = path.split('/').filter(Boolean);
  try {
    if (!me) { try { me = (await api('/auth/me')).user; } catch { } }
    renderNav();
    const pub = seg[0] === 'login' || seg[0] === 'register';
    if (!me && !pub) return go('/login');
    if (me && pub) return go('/home');
    if (me && !meta) meta = await api('/classes/meta');
    if (seg[0] === 'login') return loginView();
    if (seg[0] === 'register') return registerView();
    if (seg[0] === 'profile') return profileView();
    if (seg[0] === 'mine') return mineView();
    if (seg[0] === 'classes' && seg[1] === 'new') return formView();
    if (seg[0] === 'classes' && seg[2] === 'edit') return formView(seg[1]);
    if (seg[0] === 'classes' && seg[1]) return detailView(seg[1]);
    return homeView(query);
  } catch (e) {
    view(`<div class="panel"><h1>That did not work</h1><p>${esc(e.message)}</p><a class="btn" href="#/home">Back to browse</a></div>`);
  }
}
window.addEventListener('hashchange', route);
route();
