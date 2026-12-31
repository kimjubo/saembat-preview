const root = document.documentElement;
const size = document.querySelector('.size');
const showSize = () => size.setAttribute('aria-pressed', root.classList.contains('big'));
size.onclick = () => { root.classList.toggle('big'); localStorage.setItem('saembat-big', root.classList.contains('big') ? '1' : '0'); showSize(); };
showSize();
const menu = document.querySelector('.menu');
menu.onclick = () => menu.setAttribute('aria-expanded', document.body.classList.toggle('open'));

// 한국 시각으로 다음 미사를 찾는다. 날짜가 정해진 미사가 있는 날은 평소 시간 대신 그 시간을 쓴다.
const mass = JSON.parse(document.getElementById('mass').textContent);
const DAY = 864e5, names = '일월화수목금토';
function nextMass(now) {
  const kst = new Date(now + 9 * 36e5);
  const midnight = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate());
  const clock = kst.toISOString().slice(11, 16);
  for (let i = 0; i < 14; i++) {
    const d = new Date(midnight + i * DAY), iso = d.toISOString().slice(0, 10);
    const fixed = (mass.special || []).filter(s => s.date === iso);
    const list = fixed.length ? fixed.filter(s => s.time).map(s => ({ time: s.time, name: s.title }))
      : mass.church.filter(m => +m.day === d.getUTCDay() && (!m.first || d.getUTCDate() <= 7));
    const hit = list.filter(m => i || m.time > clock).sort((a, b) => a.time < b.time ? -1 : 1)[0];
    if (hit) return { ...hit, d, i };
  }
}
function korean(t) {
  const [h, m] = t.split(':').map(Number);
  return `${h < 12 ? '오전' : h < 18 ? '오후' : '저녁'} ${h > 12 ? h - 12 : h}시${m ? ` ${m}분` : ''}`;
}
const now = Date.now(), n = nextMass(now), box = document.querySelector('.next');
if (box && n) {
  const day = ['오늘', '내일'][n.i] || `${n.d.getUTCMonth() + 1}월 ${n.d.getUTCDate()}일 ${names[n.d.getUTCDay()]}요일`;
  box.querySelector('strong').textContent = `${day} ${korean(n.time)}`;
  box.querySelector('em').textContent = n.name || '';
  box.hidden = false;
}
const today = new Date(now + 9 * 36e5);
const todayFixed = (mass.special || []).filter(s => s.date === today.toISOString().slice(0, 10));
document.querySelectorAll(`.week [data-day="${today.getUTCDay()}"]`).forEach(e => {
  e.classList.add('today'); e.setAttribute('aria-current', 'date');
  if (!todayFixed.length) return;
  e.querySelectorAll('p').forEach(p => p.remove());
  todayFixed.forEach(s => {
    const p = document.createElement('p'), b = document.createElement('strong'), t = document.createElement('small');
    b.textContent = s.time ? korean(s.time) : '미사 없음'; t.textContent = `${s.title} (오늘만)`; p.append(b, t); e.append(p);
  });
});
// 지난 행사 미사는 숨긴다.
document.querySelectorAll('.special').forEach(ul => {
  ul.querySelectorAll('[data-date]').forEach(li => { if (li.dataset.date < today.toISOString().slice(0, 10)) li.remove(); });
  if (!ul.children.length) ul.innerHTML = '<li><span>예정된 날짜가 없습니다. 평소 시간대로 봉헌합니다.</span></li>';
});

// 브라우저는 한 번 본 페이지를 10분쯤 그대로 보여 준다. 새로 올라온 내용이 있으면 한 번만 다시 받는다.
async function refresh() {
  const { commit } = await fetch(`${document.querySelector('.brand').pathname}version.json?${Date.now()}`, { cache: 'no-store' }).then(r => r.json());
  const key = `saembat-${location.pathname}`;
  if (!commit || commit === document.querySelector('meta[name=build]').content || sessionStorage.getItem(key) === commit) return;
  sessionStorage.setItem(key, commit);
  await fetch(location.href, { cache: 'reload' });
  location.reload();
}
const check = () => refresh().catch(() => {});
check();
addEventListener('pageshow', e => { if (e.persisted) check(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });

// 바탕 숲을 스크롤보다 훨씬 느리게 밀어 올린다. 동작 줄이기를 켠 사람에게는 움직이지 않는다.
const forest = document.querySelector('.forest img');
if (forest && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  let busy = false;
  const drift = () => { busy = false; forest.style.transform = `translate3d(0,${-Math.min(scrollY * .1, forest.offsetHeight * .2)}px,0)`; };
  addEventListener('scroll', () => { if (!busy) { busy = true; requestAnimationFrame(drift); } }, { passive: true });
  drift();
}
