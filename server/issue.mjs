// 관리자 아이디와 비밀번호를 새로 만든다. 비밀번호를 잊었을 때도 이것을 다시 돌린다.
// 사용법: node issue.mjs [아이디] [이름]   시험용: node issue.mjs --local
import { execFileSync } from 'node:child_process';
import { createHmac, pbkdf2Sync, randomBytes, randomInt } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
const local = process.argv.includes('--local'), args = process.argv.slice(2).filter(a => a !== '--local');
const id = args[0] || 'saembat', name = args[1] || '샘밭성당';
if (!/^[a-z0-9]{3,20}$/.test(id) || /['"\\]/.test(name)) throw new Error('아이디는 영문 소문자와 숫자 3~20자입니다.');
const wrangler = (a, input) => execFileSync('npx --yes wrangler ' + a, { shell: true, input, stdio: ['pipe', 'pipe', 'inherit'], encoding: 'utf8' });

// 주소를 먼저 읽는다. 없으면 계정을 바꾸기 전에 멈춘다.
const address = local ? 'http://localhost:8787' : process.env.ADMIN_URL || readFileSync('.admin-url', 'utf8').trim();

const store = local ? '.secret.local' : '.secret';
if (!existsSync(store)) {
  const value = randomBytes(32).toString('hex');
  if (local) writeFileSync('.dev.vars', `SESSION_SECRET=${value}\nGITHUB_TOKEN=mock\nGITHUB_API=http://127.0.0.1:8799\n`);
  else { wrangler('secret put SESSION_SECRET', value); console.log('서명용 비밀값을 새로 만들었습니다. 이전에 만든 다른 아이디는 다시 발급해야 합니다.'); }
  writeFileSync(store, value);
}
const secret = readFileSync(store, 'utf8');
const abc = 'abcdefghjkmnpqrstuvwxyz23456789', word = () => Array.from({ length: 4 }, () => abc[randomInt(abc.length)]).join('');
const password = [word(), word(), word()].join('-');
const key = pbkdf2Sync(password, `saembat-admin:${id}`, 600000, 32, 'sha256').toString('hex');
const hash = createHmac('sha256', secret).update(`password:${id}:${key}`).digest('hex');
writeFileSync('.issue.sql', `INSERT INTO users (id, name, hash) VALUES ('${id}', '${name}', '${hash}') ON CONFLICT(id) DO UPDATE SET name = excluded.name, hash = excluded.hash;`);
try { wrangler(`d1 execute saembat-admin ${local ? `--local --persist-to ${process.env.PERSIST} -c wrangler.local.jsonc` : '--remote'} --yes --file .issue.sql`); } finally { rmSync('.issue.sql'); }
const out = local ? '.account.local.txt' : '../../샘밭성당_관리자_계정.txt';
writeFileSync(out, `샘밭성당 홈페이지 관리자\n\n주소: ${address}\n아이디: ${id}\n비밀번호: ${password}\n\n처음 들어가면 왼쪽 메뉴의 "비밀번호 바꾸기"에서 새 비밀번호로 바꿔 주세요.\n`);
console.log('계정 파일을 만들었습니다:', out);
