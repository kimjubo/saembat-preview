'use strict';
const SITE = 'https://kimjubo.github.io/saembat-preview';
const REPO = 'kimjubo/saembat-preview';
// GitHub Pages에는 로그인 서버가 없으므로 언제나 연습 화면으로 연다.
const onSite = location.origin === new URL(SITE).origin;
const practice = onSite || new URLSearchParams(location.search).has('practice');
const app = document.getElementById('app');
const TYPES = {
  notices: { menu: '공지', one: '공지', add: '공지 쓰기', done: '공지를', hint: '예: 구역 모임 안내' },
  bulletins: { menu: '주보', one: '주보', add: '주보 올리기', done: '주보를', hint: '예: 대림 제4주일' },
  albums: { menu: '사진', one: '사진', add: '사진 올리기', done: '사진을', hint: '예: 본당 야외미사' },
  intro: { menu: '소개 글', one: '소개 글', done: '소개 글을' }
};
const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
let files = {}, head = '', saved = '', me = null, dirty = false, tracker = 0;
const local = {}; // 방금 올려서 아직 홈페이지에 없는 사진의 임시 주소

/* 도구 */
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list' && k !== 'form') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(9).filter(k => k != null && k !== false));
  return e;
}
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const rand = () => hex(crypto.getRandomValues(new Uint8Array(4)));
const kst = () => new Date(Date.now() + 9 * 36e5);
const today = () => kst().toISOString().slice(0, 10);
const nextSunday = () => { const d = kst(); d.setUTCDate(d.getUTCDate() + (7 - d.getUTCDay()) % 7); return d.toISOString().slice(0, 10); };
const showDate = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return `${y}년 ${m}월 ${d}일`; };
const imgUrl = p => local[p] || SITE + p;
function toast(text, bad, link) {
  const t = document.getElementById('toast');
  t.className = bad ? 'bad' : ''; t.replaceChildren(text, ...(link ? [' ', h('a', { href: link, target: '_blank', rel: 'noopener' }, '홈페이지에서 보기')] : [])); t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, bad ? 9000 : link ? 20000 : 6000);
}
async function call(path, body) {
  let res;
  try { res = await fetch('/api/' + path, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }
  catch { throw new Error('인터넷 연결을 확인해 주세요.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || '잠시 뒤 다시 해 주세요.'); e.status = res.status; throw e; }
  return data;
}
async function stretch(id, password) {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(`saembat-admin:${id}`), iterations: 600000 }, k, 256));
}

/* 글 파일 */
function parse(path) {
  const m = files[path].replace(/\r/g, '').match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  return { ...(m ? jsyaml.load(m[1], { schema: jsyaml.JSON_SCHEMA }) : {}), body: (m ? m[2] : files[path]).trim() };
}
function build({ body, ...meta }) { return `---\n${jsyaml.dump(meta, { forceQuotes: true, quotingType: '"', lineWidth: -1 }).replace(/^date: '([\d-]+)'$/m, 'date: $1')}---\n${body ? '\n' + body + '\n' : ''}`; }
const posts = type => Object.keys(files).filter(p => p.startsWith(`_${type}/`)).map(path => ({ path, slug: path.split('/')[1].replace('.md', ''), ...parse(path) }))
  .sort((a, b) => type === 'intro' ? 0 : String(a.date) < String(b.date) ? 1 : -1);
const uploadsIn = text => new Set(String(text).match(/\/assets\/uploads\/[a-z0-9-]+\.(?:webp|jpg|png|pdf)/g) || []);

/* 올리기 */
const base64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });
async function publish(message, texts, uploads, onStep) {
  let latest;
  const next = { ...files, ...texts };
  for (const p in next) if (next[p] == null) delete next[p];
  const kept = new Set(Object.values(next).flatMap(t => [...uploadsIn(t)]));
  // 이 글에서 뺀 사진과 파일은 다른 곳에서 쓰지 않으면 함께 지운다.
  const gone = new Set(Object.keys(texts).flatMap(p => files[p] ? [...uploadsIn(files[p])] : []).filter(u => !kept.has(u)));
  const adds = uploads.filter(u => kept.has(u.path));
  if (!practice) {
    const changes = [];
    for (const [i, u] of adds.entries()) {
      onStep?.(`파일 올리는 중 ${i + 1}/${adds.length}`);
      const { sha } = await call('blob', { content: await base64(u.blob), encoding: 'base64' });
      changes.push({ path: u.path.slice(1), sha });
    }
    onStep?.('저장하는 중');
    for (const [path, text] of Object.entries(texts)) changes.push(text == null ? { path, delete: true } : { path, text });
    for (const u of gone) changes.push({ path: u.slice(1), delete: true });
    const done = await call('publish', { head, message, changes });
    saved = done.head;
    // 그사이 다른 사람이 다른 글을 고쳤으면 그것까지 다시 받아 온다.
    if (done.stale) latest = await call('content').catch(() => null); else head = saved;
  }
  adds.forEach(u => { local[u.path] ||= URL.createObjectURL(u.blob); });
  files = next; dirty = false;
  if (latest) ({ head, files } = latest);
}
function track(link) {
  if (practice) return toast('연습이라 이 화면에서만 바뀌었습니다. 실제 홈페이지는 그대로입니다.');
  toast('저장했습니다. 1~2분 뒤 홈페이지에 나옵니다.');
  const want = saved, id = ++tracker, until = Date.now() + 5 * 6e4;
  (async function look() {
    if (id !== tracker || Date.now() > until) return;
    const v = await fetch(`${SITE}/version.json?${Date.now()}`, { cache: 'no-store' }).then(r => r.json()).catch(() => ({}));
    if (v.commit === want) toast('홈페이지에 나왔습니다.', false, `${SITE + link}?v=${want.slice(0, 7)}`); else setTimeout(look, 6000);
  })();
}
async function shrink(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { throw new Error(`${file.name}은 열 수 없는 사진입니다. JPG나 PNG 사진으로 올려 주세요.`); }
  const r = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
  const c = h('canvas', { width: Math.round(bmp.width * r), height: Math.round(bmp.height * r) });
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const make = type => new Promise(ok => c.toBlob(ok, type, .82));
  let blob = await make('image/webp');
  if (blob.type !== 'image/webp') blob = await make('image/jpeg');
  const path = `/assets/uploads/${today()}-${rand()}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`;
  local[path] = URL.createObjectURL(blob);
  return { path, blob };
}

/* 틀 */
function shell(active, ...body) {
  const item = (key, label) => h('a', { href: '#/' + key, 'aria-current': active === key ? 'page' : null }, label);
  app.replaceChildren(
    practice && h('p', { className: 'practice' }, '연습 화면입니다. 무엇을 고쳐도 실제 홈페이지는 바뀌지 않습니다.') || '',
    h('header', { className: 'bar' },
      h('a', { href: '#/', className: 'brand' }, h('img', { src: 'icon.svg', alt: '' }), '샘밭성당 관리자'),
      h('span', { className: 'grow' }),
      h('a', { href: SITE + '/', target: '_blank', rel: 'noopener' }, '홈페이지'),
      practice ? !onSite && h('a', { href: location.pathname }, '로그인') : h('button', { className: 'link', onclick: logout }, '로그아웃')),
    h('div', { className: 'body' },
      h('nav', { 'aria-label': '관리 메뉴' }, item('', '처음'), ...Object.entries(TYPES).map(([k, t]) => item(k, t.menu)), item('mass', '미사 시간'), item('site', '첫 화면과 연락처'), !practice && item('password', '비밀번호 바꾸기')),
      h('main', { tabIndex: -1 }, ...body)));
  app.querySelector('nav [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  scrollTo(0, 0);
}
const field = (label, input, hint) => h('label', { className: 'field' }, h('span', {}, label), input, hint && h('small', {}, hint));
const touch = () => { dirty = true; };
function actions(label, run, ...extra) {
  const btn = h('button', { className: 'go', onclick: async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    try { await run(t => { btn.textContent = t; }); } catch (e) { if (e.status === 401) { toast('로그인이 풀렸습니다. 새 창에서 로그인한 뒤 다시 눌러 주세요.', true); } else toast(e.message, true); }
    btn.disabled = false; btn.textContent = label;
  } }, label);
  return h('div', { className: 'actions' }, btn, ...extra);
}
function ask(title, text, yes) {
  return new Promise(ok => {
    const d = h('dialog', { onclose: () => { d.remove(); ok(d.returnValue === 'yes'); } }, h('form', { method: 'dialog' }, h('h2', {}, title), h('p', {}, text),
      h('div', { className: 'actions' }, h('button', { value: 'yes', className: 'danger' }, yes), h('button', { value: 'no', className: 'plain' }, '그만두기'))));
    document.body.append(d); d.showModal();
  });
}

/* 화면 */
function home() {
  const big = (href, title, text) => h('a', { href, className: 'big' }, h('strong', {}, title), h('span', {}, text));
  const recent = ['notices', 'bulletins', 'albums'].flatMap(t => posts(t).map(p => ({ ...p, type: t }))).sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 6);
  shell('', h('h1', {}, '무엇을 하시겠어요?'),
    h('div', { className: 'bigs' },
      big('#/notices/new', '공지 쓰기', '알릴 일을 글로 씁니다'), big('#/bulletins/new', '주보 올리기', '주보 PDF 파일을 올립니다'),
      big('#/albums/new', '사진 올리기', '여러 장을 한 번에 올립니다'), big('#/mass', '미사 시간 바꾸기', '대축일 미사도 여기서 넣습니다')),
    h('h2', {}, '최근에 올린 것'), rows(recent));
}
const rows = list => list.length ? h('ul', { className: 'rows' }, list.map(p => h('li', {}, h('a', { href: `#/${p.type}/${p.slug}` }, h('span', {}, p.type !== 'intro' && h('em', {}, TYPES[p.type].menu), p.title), h('b', {}, '고치기')),
  p.date && h('time', {}, showDate(p.date))))) : h('p', { className: 'empty' }, '아직 올린 것이 없습니다.');
function list(type) {
  const t = TYPES[type];
  shell(type, h('div', { className: 'head' }, h('h1', {}, t.menu), t.add && h('a', { className: 'go', href: `#/${type}/new` }, t.add)), rows(posts(type).map(p => ({ ...p, type }))));
}
function editor(type, slug) {
  const t = TYPES[type], isNew = slug === 'new', path = isNew ? null : `_${type}/${slug}.md`;
  if (!isNew && !files[path]) return shell(type, h('h1', {}, '없는 글입니다'), h('p', {}, h('a', { href: '#/' + type }, `${t.menu} 목록으로`)));
  const post = isNew ? { title: '', date: type === 'bulletins' ? nextSunday() : today(), body: '' } : parse(path);
  const uploads = [];
  let photos = [...(post.photos || [])], file = post.file || '';
  const title = h('input', { value: post.title, className: 'title', placeholder: t.hint || '', maxLength: 100, oninput: touch });
  const date = h('input', { type: 'date', value: String(post.date || '').slice(0, 10), oninput: touch });
  const pinned = h('input', { type: 'checkbox', checked: !!post.pinned, onchange: touch });
  const summary = h('input', { value: post.summary || '', maxLength: 120, oninput: touch });
  const checked = h('input', { type: 'checkbox' });
  const parts = [field(type === 'bulletins' ? '주일 이름' : '제목', title)];

  if (type === 'bulletins') {
    const name = h('p', { className: 'filename' });
    const show = () => name.replaceChildren(file ? '파일이 들어 있습니다. ' : '아직 파일이 없습니다.', file ? h('a', { href: imgUrl(file), target: '_blank', rel: 'noopener' }, '열어 보기') : '');
    const pick = h('input', { type: 'file', accept: 'application/pdf,.pdf', onchange: () => {
      const f = pick.files[0]; if (!f) return;
      if (!/\.pdf$/i.test(f.name)) return toast('PDF 파일만 올릴 수 있습니다.', true);
      if (f.size > 14e6) return toast('파일이 너무 큽니다. 14MB보다 작은 파일을 올려 주세요.', true);
      file = `/assets/uploads/${today()}-${rand()}.pdf`; local[file] = URL.createObjectURL(f); uploads.push({ path: file, blob: f }); checked.checked = false; touch(); show();
    } });
    show();
    parts.push(field('주보 파일(PDF)', pick), name, h('label', { className: 'check warn' }, checked, h('span', {}, '헌금 낸 분의 이름과 금액, 개인 휴대전화 번호를 지운 파일입니다.')));
  }
  if (type === 'albums') {
    const grid = h('div', { className: 'photos' });
    const show = () => grid.replaceChildren(...photos.map((p, i) => h('figure', {}, h('img', { src: imgUrl(p), alt: `사진 ${i + 1}` }), h('button', { type: 'button', 'aria-label': `사진 ${i + 1} 빼기`, onclick: () => { photos.splice(i, 1); touch(); show(); } }, '빼기'))));
    const pick = h('input', { type: 'file', accept: 'image/*', multiple: true, onchange: async () => {
      const chosen = [...pick.files]; pick.value = '';
      if (photos.length + chosen.length > 60) return toast('한 번에 60장까지 올릴 수 있습니다.', true);
      for (const [i, f] of chosen.entries()) {
        toast(`사진 준비 중 ${i + 1}/${chosen.length}`);
        try { const u = await shrink(f); uploads.push(u); photos.push(u.path); touch(); show(); } catch (e) { toast(e.message, true); }
      }
    } });
    show();
    parts.push(field('사진 고르기', pick, '여러 장을 한꺼번에 고를 수 있습니다. 큰 사진은 알아서 줄입니다.'), grid,
      h('label', { className: 'check warn' }, checked, h('span', {}, '얼굴이 크게 나온 분께 허락받았습니다. 어린이는 보호자께 허락받았습니다.')));
  }
  if (type === 'intro') parts.push(field('한 줄 소개', summary));
  const area = h('div', { className: 'editor' });
  parts.push(h('div', { className: 'field' }, h('span', {}, type === 'bulletins' || type === 'albums' ? '덧붙일 말(없어도 됩니다)' : '내용'), area));
  const side = h('aside', {});
  shell(type, h('p', { className: 'crumb' }, h('a', { href: '#/' + type }, `${t.menu} 목록`)), h('h1', {}, isNew ? t.add : `${t.one} 고치기`), h('div', { className: 'edit' }, h('div', {}, parts), side));

  const ed = new ToastEditor({ el: area, height: type === 'notices' || type === 'intro' ? '460px' : '240px', initialEditType: 'wysiwyg', hideModeSwitch: true, language: 'ko-KR', usageStatistics: false, autofocus: false,
    initialValue: (post.body || '').replace(/\]\((\/assets\/uploads\/[^)\s]+)/g, (_, p) => `](${imgUrl(p)}`),
    toolbarItems: [['heading', 'bold'], ['ul', 'ol'], ['table', 'image', 'link']],
    hooks: { addImageBlobHook: async (blob, done) => { try { const u = await shrink(blob); uploads.push(u); done(local[u.path], '사진'); } catch (e) { toast(e.message, true); } } } });
  ed.on('change', touch); setTimeout(() => { dirty = false; });
  const markdown = () => {
    let md = ed.getMarkdown();
    for (const [p, u] of Object.entries(local)) md = md.split(u).join(p);
    return md.split(SITE + '/assets/').join('/assets/').trim();
  };
  const save = async step => {
    if (!title.value.trim()) { title.focus(); throw new Error(`${type === 'bulletins' ? '주일 이름' : '제목'}을 적어 주세요.`); }
    if (type !== 'intro' && !date.value) throw new Error('날짜를 골라 주세요.');
    const hasNew = uploads.length > 0;
    if (type === 'bulletins') { if (!file && !post.link) throw new Error('주보 파일을 골라 주세요.'); if (hasNew && file && !checked.checked) throw new Error('개인정보를 지웠는지 확인하고 네모 칸을 눌러 주세요.'); }
    if (type === 'albums') { if (!photos.length && !post.link) throw new Error('사진을 한 장 이상 골라 주세요.'); if (hasNew && !checked.checked) throw new Error('사진에 나온 분께 허락받았는지 확인하고 네모 칸을 눌러 주세요.'); }
    if (type === 'notices' && !markdown()) throw new Error('내용을 적어 주세요.');
    const next = { ...post, title: title.value.trim(), body: markdown() };
    if (type !== 'intro') next.date = date.value; else next.summary = summary.value.trim();
    if (type === 'notices') next.pinned = pinned.checked;
    if (type === 'bulletins' && file) { next.file = file; delete next.link; }
    if (type === 'albums') { next.photos = photos; if (photos.length) delete next.link; }
    const name = isNew ? `${date.value}-${rand()}` : slug;
    await publish(`${t.one} ${isNew ? '올림' : '고침'}: ${next.title}`, { [`_${type}/${name}.md`]: build(next) }, uploads, step);
    track(type === 'intro' ? post.permalink : `/${type}/${name}/`);
    location.hash = '#/' + type;
  };
  const remove = async () => {
    if (!await ask('이 글을 지울까요?', '홈페이지에서 사라집니다.', '지우기')) return;
    try { await publish(`${t.one} 지움: ${post.title}`, { [path]: null }, []); track(`/${type}/`); location.hash = '#/' + type; } catch (e) { toast(e.message, true); }
  };
  side.append(...[type !== 'intro' && field('날짜', date), type === 'notices' && h('label', { className: 'check' }, pinned, h('span', {}, '중요한 공지로 표시')),
    actions(isNew ? '홈페이지에 올리기' : '고친 내용 올리기', save), !isNew && type !== 'intro' && h('button', { className: 'link danger-text', onclick: remove }, '이 글 지우기')].filter(Boolean));
  if (isNew) title.focus();
}
function massPage() {
  const m = JSON.parse(files['_data/mass.json']);
  const input = (o, k, type, ph) => h('input', { type, value: o[k] || '', placeholder: ph || '', 'aria-label': ph || { time: '시각', date: '날짜' }[type], oninput: e => { o[k] = e.target.value; touch(); } });
  const del = (arr, o, draw) => h('button', { type: 'button', className: 'link danger-text', onclick: () => { arr.splice(arr.indexOf(o), 1); touch(); draw(); } }, '빼기');
  const add = (label, fn) => h('button', { type: 'button', className: 'plain', onclick: () => { fn(); touch(); } }, label);
  const special = h('div', {}), week = h('div', { className: 'week' }), mission = h('div', {}), sac = h('div', {});
  const drawSpecial = () => special.replaceChildren(...m.special.map(o => h('div', { className: 'line' }, input(o, 'date', 'date'), input(o, 'time', 'time'), input(o, 'title', 'text', '이름. 예: 주님 성탄 대축일'), input(o, 'note', 'text', '덧붙일 말(없어도 됩니다)'), del(m.special, o, drawSpecial))),
    add('날짜 넣기', () => { m.special.push({ date: today(), time: '', title: '', note: '' }); drawSpecial(); }));
  const drawWeek = () => week.replaceChildren(...DAYS.map((d, i) => h('section', {}, h('h3', {}, d + '요일'), h('div', {},
    m.church.filter(o => o.day === String(i)).map(o => h('div', { className: 'line' }, input(o, 'time', 'time'), input(o, 'name', 'text', '이름(없어도 됩니다)'),
      h('label', { className: 'check' }, h('input', { type: 'checkbox', checked: !!o.first, onchange: e => { o.first = e.target.checked; touch(); } }), h('span', {}, '매달 첫째 주만')), del(m.church, o, drawWeek))),
    add('미사 넣기', () => { m.church.push({ day: String(i), time: '10:00', name: '', first: false }); drawWeek(); })))));
  const drawMission = () => mission.replaceChildren(...m.mission.map(o => h('div', { className: 'line' }, input(o, 'time', 'time'), input(o, 'label', 'text', '기간. 예: 10월부터 4월까지'), del(m.mission, o, drawMission))), add('시간 넣기', () => { m.mission.push({ label: '', time: '18:30' }); drawMission(); }));
  const drawSac = () => sac.replaceChildren(...m.sacraments.map(o => h('div', { className: 'line' }, input(o, 'name', 'text', '이름'), input(o, 'when', 'text', '언제'), del(m.sacraments, o, drawSac))), add('성사나 교리 넣기', () => { m.sacraments.push({ name: '', when: '' }); drawSac(); }));
  drawSpecial(); drawWeek(); drawMission(); drawSac();
  const save = async step => {
    if (m.special.some(o => !o.date || !o.title.trim())) throw new Error('날짜가 정해진 미사에 날짜와 이름을 적어 주세요.');
    if ([...m.church, ...m.mission].some(o => !/^\d\d:\d\d$/.test(o.time))) throw new Error('비어 있는 미사 시각을 적어 주세요.');
    if (m.mission.some(o => !o.label.trim()) || m.sacraments.some(o => !o.name.trim() || !o.when.trim())) throw new Error('비어 있는 칸을 채워 주세요.');
    m.church.sort((a, b) => a.day - b.day || (a.time < b.time ? -1 : 1)); m.special.sort((a, b) => a.date < b.date ? -1 : 1);
    m.special = m.special.filter(o => o.date >= today());
    await publish('미사 시간 고침', { '_data/mass.json': JSON.stringify(m, null, 2) + '\n' }, [], step); track('/mass/'); massPage();
  };
  shell('mass', h('h1', {}, '미사 시간'),
    h('h2', {}, '날짜가 정해진 미사'), h('p', { className: 'help' }, '대축일처럼 하루만 다른 날을 적으세요. 그날은 평소 시간 대신 이 시간만 안내합니다. 미사가 없는 날은 시각을 비워 두세요.'), special,
    h('h2', {}, '매주 미사'), week, h('h2', {}, '발산공소 주일 미사'), mission, h('h2', {}, '성사와 교리'), sac, h('div', { className: 'sticky' }, actions('미사 시간 올리기', save)));
}
function sitePage() {
  const s = JSON.parse(files['_data/site.json']), uploads = [];
  const text = (k, label, long) => field(label, h(long ? 'textarea' : 'input', { value: s[k] || '', rows: 3, oninput: e => { s[k] = e.target.value; touch(); } }));
  const photo = (k, label, hint) => {
    const img = h('img', { src: imgUrl(s[k]), alt: '' });
    const pick = h('input', { type: 'file', accept: 'image/*', onchange: async () => { if (!pick.files[0]) return; try { const u = await shrink(pick.files[0]); uploads.push(u); s[k] = u.path; img.src = local[u.path]; touch(); } catch (e) { toast(e.message, true); } } });
    return h('div', { className: 'photo' }, img, field(label, pick, hint));
  };
  const save = async step => {
    if (['headline', 'office_phone', 'address'].some(k => !s[k].trim())) throw new Error('큰 문구, 사무실 전화, 주소는 비워 둘 수 없습니다.');
    await publish('첫 화면과 연락처 고침', { '_data/site.json': JSON.stringify(s, null, 2) + '\n' }, uploads, step); track('/'); sitePage();
  };
  shell('site', h('h1', {}, '첫 화면과 연락처'), h('div', { className: 'form' },
    h('h2', {}, '첫 화면'), text('headline', '큰 문구'), text('intro', '인사말', true), photo('hero_image', '바탕 사진 바꾸기', '모든 페이지 뒤에 깔립니다. 어둡고 가로로 긴 사진이 어울립니다.'), text('hero_alt', '바탕 사진 설명. 눈이 불편한 분께 읽어 드립니다'),
    h('h2', {}, '예비자 안내'), text('welcome_title', '제목'), text('welcome_text', '내용', true), photo('welcome_image', '사진 바꾸기'),
    h('h2', {}, '연락처'), text('office_phone', '사무실 전화'), text('rectory_phone', '주임신부 전화'), text('fax', '팩스'), text('postcode', '우편번호'), text('address', '주소')),
    h('div', { className: 'sticky' }, actions('고친 내용 올리기', save)));
}
function passwordPage() {
  const p = (label, ac) => { const i = h('input', { type: 'password', autocomplete: ac }); return [field(label, i), i]; };
  const [a, old] = p('지금 비밀번호', 'current-password'), [b, n1] = p('새 비밀번호', 'new-password'), [c, n2] = p('새 비밀번호 한 번 더', 'new-password');
  shell('password', h('h1', {}, '비밀번호 바꾸기'), h('div', { className: 'form' }, a, b, h('p', { className: 'help' }, '10자보다 길게, 다른 곳에서 쓰지 않는 비밀번호로 정해 주세요. 바꾸면 다른 컴퓨터의 로그인은 모두 풀립니다.'), c,
    actions('비밀번호 바꾸기', async () => {
      if (n1.value.length < 10) throw new Error('새 비밀번호는 10자 이상이어야 합니다.');
      if (n1.value !== n2.value) throw new Error('새 비밀번호 두 칸이 서로 다릅니다.');
      await call('password', { key: await stretch(me.id, old.value), newKey: await stretch(me.id, n1.value) });
      passwordPage(); toast('비밀번호를 바꿨습니다.');
    })));
}
function loginPage() {
  const id = h('input', { autocomplete: 'username', autocapitalize: 'none', spellcheck: false, required: true }), pw = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const msg = h('p', { className: 'error', role: 'alert' }), btn = h('button', { className: 'go' }, '로그인');
  app.replaceChildren(h('form', { className: 'login', onsubmit: async e => {
    e.preventDefault(); btn.disabled = true; btn.textContent = '확인하는 중'; msg.textContent = '';
    try { const name = id.value.trim().toLowerCase(); me = await call('login', { id: name, key: await stretch(name, pw.value) }); await start(); return; }
    catch (err) { msg.textContent = err.message; }
    btn.disabled = false; btn.textContent = '로그인';
  } }, h('img', { src: 'icon.svg', alt: '' }), h('h1', {}, '샘밭성당 관리자'), field('아이디', id), field('비밀번호', pw), msg, btn, h('a', { href: '?practice' }, '로그인 없이 연습해 보기')));
  id.focus();
}
async function logout() {
  if (dirty && !await ask('로그아웃할까요?', '아직 올리지 않은 내용은 사라집니다.', '로그아웃')) return;
  dirty = false; await call('logout', {}).catch(() => {}); location.href = '/';
}

/* 이동 */
let here = location.hash;
async function route() {
  if (location.hash === here && route.ready) return;
  if (dirty) {
    const want = location.hash; history.replaceState(null, '', here || '#/');
    if (!await ask('이 화면을 떠날까요?', '아직 올리지 않은 내용은 사라집니다.', '떠나기')) return;
    dirty = false; history.replaceState(null, '', want);
  }
  here = location.hash; route.ready = true;
  const [, a = '', b] = here.split('/');
  if (TYPES[a]) b ? editor(a, b) : list(a);
  else if (a === 'mass') massPage(); else if (a === 'site') sitePage(); else if (a === 'password' && !practice) passwordPage(); else home();
}
addEventListener('hashchange', route);
addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });

async function start() {
  if (practice) {
    const { tree } = await fetch(`https://api.github.com/repos/${REPO}/git/trees/main?recursive=1`).then(r => r.json());
    const want = tree.filter(t => /^_(notices|bulletins|albums|intro)\/.+\.md$|^_data\/(mass|site)\.json$/.test(t.path));
    await Promise.all(want.map(async t => { files[t.path] = await fetch(`https://raw.githubusercontent.com/${REPO}/main/${t.path}`).then(r => r.text()); }));
  } else ({ head, files } = await call('content'));
  route.ready = false; await route();
}
(async () => {
  try {
    if (!practice) { try { me = await call('me'); } catch (e) { if (e.status === 401) return loginPage(); throw e; } }
    await start();
  } catch (e) { app.replaceChildren(h('div', { className: 'login' }, h('h1', {}, '열지 못했습니다'), h('p', {}, practice ? '잠시 뒤 다시 열어 주세요.' : e.message), h('button', { className: 'go', onclick: () => location.reload() }, '다시 열기'))); }
})();
