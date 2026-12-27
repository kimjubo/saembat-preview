// 샘밭성당 관리자 서버. 아이디와 비밀번호를 확인하고, 통과한 사람의 글만 GitHub 저장소에 올린다.
// 비밀값: SESSION_SECRET(세션 서명과 비밀번호 해시), GITHUB_TOKEN(이 저장소 Contents 쓰기만 가능한 토큰)
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
const fail = (status, error) => json({ error }, status);
const DAY = 86400;

async function hmac(env, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}
function same(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
// 브라우저가 비밀번호를 PBKDF2로 60만 번 늘인 값(key)을 보낸다. 서버는 그 값을 다시 해시해 둔다.
const validKey = k => typeof k === 'string' && /^[0-9a-f]{64}$/.test(k);
const validId = id => typeof id === 'string' && /^[a-z0-9]{3,20}$/.test(id);
const passHash = (env, id, key) => hmac(env, `password:${id}:${key}`);

const findUser = (env, id) => env.DB.prepare('SELECT name, hash FROM users WHERE id = ?').bind(id).first();

async function cookie(env, id, hash) {
  const body = `${id}.${Math.floor(Date.now() / 1000) + 14 * DAY}`;
  return `__Host-session=${body}.${await hmac(env, `session:${body}:${hash}`)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${14 * DAY}`;
}
async function session(req, env) {
  const m = (req.headers.get('cookie') || '').match(/__Host-session=([a-z0-9]+)\.(\d+)\.([0-9a-f]{64})/);
  if (!m || +m[2] < Date.now() / 1000) return null;
  const user = await findUser(env, m[1]);
  // 서명에 비밀번호 해시가 들어가므로 비밀번호를 바꾸면 이전 로그인은 모두 풀린다.
  if (!user || !same(m[3], await hmac(env, `session:${m[1]}.${m[2]}:${user.hash}`))) return null;
  return { id: m[1], ...user };
}

async function gh(env, path, init = {}) {
  const res = await fetch(`${env.GITHUB_API || 'https://api.github.com'}${path}`, {
    ...init, headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'saembat-admin', 'content-type': 'application/json' }
  });
  if (!res.ok) { const e = new Error(`GitHub ${res.status}`); e.status = res.status; throw e; }
  return res.json();
}
const FOLDERS = ['_notices', '_bulletins', '_albums', '_intro', '_data'];
const POST = /^_(notices|bulletins|albums)\/[a-z0-9-]{1,80}\.md$/;
const INTRO = /^_intro\/(about|balsan|building)\.md$/;
const DATA = /^_data\/(mass|site)\.json$/;
const UPLOAD = /^assets\/uploads\/[a-z0-9-]{1,80}\.(webp|jpg|png|pdf)$/;

async function content(env) {
  const [owner, name] = env.REPO.split('/');
  const parts = FOLDERS.map(f => `${f}: object(expression: "${env.BRANCH}:${f}") { ... on Tree { entries { name object { ... on Blob { text } } } } }`).join('\n');
  const { data } = await gh(env, '/graphql', { method: 'POST', body: JSON.stringify({ query: `query($owner:String!,$name:String!){repository(owner:$owner,name:$name){ref(qualifiedName:"refs/heads/${env.BRANCH}"){target{oid}} ${parts}}}`, variables: { owner, name } }) });
  const files = {};
  for (const f of FOLDERS) for (const e of data.repository[f]?.entries || []) if (e.object?.text != null) files[`${f}/${e.name}`] = e.object.text;
  return { head: data.repository.ref.target.oid, files };
}

async function publish(env, user, { head, message, changes }) {
  if (!/^[0-9a-f]{40}$/.test(head) || !Array.isArray(changes) || !changes.length || changes.length > 120) return fail(400, '저장할 내용이 올바르지 않습니다.');
  const tree = [];
  for (const c of changes) {
    const p = String(c.path), item = { path: p, mode: '100644', type: 'blob' };
    if (c.delete) {
      if (!POST.test(p) && !UPLOAD.test(p)) return fail(400, '지울 수 없는 파일입니다.');
      tree.push({ ...item, sha: null });
    } else if (c.sha) {
      if (!UPLOAD.test(p) || !/^[0-9a-f]{40}$/.test(c.sha)) return fail(400, '올릴 수 없는 파일입니다.');
      tree.push({ ...item, sha: c.sha });
    } else {
      if (!(POST.test(p) || INTRO.test(p) || DATA.test(p)) || typeof c.text !== 'string' || c.text.length > 200000) return fail(400, '저장할 수 없는 글입니다.');
      if (DATA.test(p)) try { JSON.parse(c.text); } catch { return fail(400, '저장할 내용이 올바르지 않습니다.'); }
      tree.push({ ...item, content: c.text });
    }
  }
  const repo = `/repos/${env.REPO}/git`;
  const now = (await gh(env, `${repo}/ref/heads/${env.BRANCH}`)).object.sha;
  const moved = '그사이 다른 사람이 같은 내용을 고쳤습니다. 쓰던 글을 복사해 두고, 화면을 새로 고친 뒤 다시 해 주세요.';
  if (now !== head) {
    // 그사이 다른 글이 바뀐 것은 괜찮다. 같은 파일이 바뀌었을 때만 멈춘다.
    const { status, files = [] } = await gh(env, `/repos/${env.REPO}/compare/${head}...${now}`).catch(() => ({}));
    const touched = new Set(files.flatMap(f => [f.filename, f.previous_filename]));
    if (status !== 'ahead' || files.length >= 300 || tree.some(t => touched.has(t.path))) return fail(409, moved);
  }
  const base = await gh(env, `${repo}/commits/${now}`);
  const made = await gh(env, `${repo}/trees`, { method: 'POST', body: JSON.stringify({ base_tree: base.tree.sha, tree }) });
  const text = String(message || '홈페이지 고침').replace(/\s+/g, ' ').slice(0, 100);
  const commit = await gh(env, `${repo}/commits`, { method: 'POST', body: JSON.stringify({ message: `${text}\n\n관리자: ${user.id}`, tree: made.sha, parents: [now] }) });
  try { await gh(env, `${repo}/refs/heads/${env.BRANCH}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) }); }
  catch (e) { if (e.status === 422 || e.status === 409) return fail(409, moved); throw e; }
  return json({ head: commit.sha, stale: now !== head });
}

async function api(req, env, path) {
  if (req.method === 'POST') {
    if (req.headers.get('origin') !== new URL(req.url).origin) return fail(403, '허용되지 않은 요청입니다.');
    if (path === '/api/login') {
      const { id, key } = await req.json();
      const { success } = await env.LOGIN_LIMIT.limit({ key: req.headers.get('cf-connecting-ip') || 'local' });
      if (!success) return fail(429, '너무 여러 번 시도했습니다. 1분 뒤에 다시 해 주세요.');
      const user = validId(id) && await findUser(env, id);
      if (!user || !validKey(key) || !same(user.hash, await passHash(env, id, key))) return fail(401, '아이디나 비밀번호가 맞지 않습니다.');
      return json({ id, name: user.name }, 200, { 'set-cookie': await cookie(env, id, user.hash) });
    }
    if (path === '/api/logout') return json({}, 200, { 'set-cookie': '__Host-session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0' });
  }
  const user = await session(req, env);
  if (!user) return fail(401, '로그인해 주세요.');
  if (req.method === 'GET' && path === '/api/me') return json({ id: user.id, name: user.name });
  if (req.method === 'POST' && path === '/api/password') {
    const { key, newKey } = await req.json();
    const { success } = await env.LOGIN_LIMIT.limit({ key: `password:${user.id}` });
    if (!success) return fail(429, '너무 여러 번 시도했습니다. 1분 뒤에 다시 해 주세요.');
    if (!validKey(key) || !validKey(newKey) || !same(user.hash, await passHash(env, user.id, key))) return fail(400, '지금 비밀번호가 맞지 않습니다.');
    const hash = await passHash(env, user.id, newKey);
    await env.DB.prepare('UPDATE users SET hash = ? WHERE id = ?').bind(hash, user.id).run();
    return json({}, 200, { 'set-cookie': await cookie(env, user.id, hash) });
  }
  if (!env.GITHUB_TOKEN) return fail(503, '저장소 연결이 아직 끝나지 않았습니다. 홈페이지를 만든 분에게 알려 주세요.');
  if (req.method === 'GET' && path === '/api/content') return json(await content(env));
  if (req.method === 'POST' && path === '/api/blob') {
    if (+(req.headers.get('content-length') || Infinity) > 20e6) return fail(413, '파일이 너무 큽니다. 14MB보다 작은 파일을 올려 주세요.');
    const { sha } = await gh(env, `/repos/${env.REPO}/git/blobs`, { method: 'POST', body: await req.arrayBuffer() });
    return json({ sha });
  }
  if (req.method === 'POST' && path === '/api/publish') return publish(env, user, await req.json());
  return fail(404, '없는 주소입니다.');
}

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    if (!pathname.startsWith('/api/')) return env.ASSETS ? env.ASSETS.fetch(req) : new Response('Not found', { status: 404 });
    try { return await api(req, env, pathname); }
    catch (e) {
      console.error(e.message);
      if (e instanceof SyntaxError) return fail(400, '요청을 읽지 못했습니다.');
      if (e.status === 401 || e.status === 403) return fail(502, '저장소 연결이 끊겼습니다. 홈페이지를 만든 분에게 알려 주세요.');
      return fail(502, '저장소가 응답하지 않습니다. 잠시 뒤 다시 해 주세요.');
    }
  }
};
