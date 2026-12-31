# 샘밭성당 홈페이지 시안

천주교 춘천교구 샘밭성당에 제안하려고 만든 **비공식 시안**입니다. 공식 홈페이지는 http://saembat.org 입니다.

- 보기: https://kimjubo.github.io/saembat-preview/
- 관리자 로그인: https://saembat-admin.kimjubo-407.workers.dev/
- 관리자 연습 화면(로그인 없음): https://kimjubo.github.io/saembat-preview/admin/

## 구조

홈페이지는 GitHub Pages가 Jekyll로 직접 빌드합니다. 관리자 로그인만 Cloudflare Worker가 맡습니다.

| 위치 | 내용 |
|---|---|
| `_notices`, `_bulletins`, `_albums`, `_intro` | 글(마크다운) |
| `_data/mass.json`, `_data/site.json` | 미사 시간, 첫 화면 문구, 연락처 |
| `admin/` | 관리자 화면. GitHub Pages에서는 연습 화면으로, Worker에서는 로그인 화면으로 열린다 |
| `server/` | 로그인 서버. 아이디와 비밀번호를 확인하고 정해진 글과 사진만 저장소에 올린다 |

## 로그인 서버 올리기

`server` 폴더에서 한다. 토큰은 명령이 물을 때만 붙여 넣고 파일이나 메신저에 남기지 않는다.

1. `npx wrangler d1 create saembat-admin` 결과의 id를 `wrangler.jsonc`의 `database_id`에 넣는다.
2. `npx wrangler d1 execute saembat-admin --remote --file schema.sql`
3. `npx wrangler deploy` 결과의 주소를 `server/.admin-url`과 `_config.yml`의 `admin_url`에 넣는다(끝에 `/`).
4. 이 저장소의 Contents 쓰기만 되는 GitHub 토큰을 만들어 `npx wrangler secret put GITHUB_TOKEN`에 붙여 넣는다.
5. `node issue.mjs 아이디 이름`으로 계정을 만든다. 비밀번호를 잊었을 때도 같다.

`admin/`이나 `server/`를 고친 뒤에는 `npx wrangler deploy`를 다시 한다. GitHub 토큰은 기한이 끝나기 전에 새로 만들어 4번을 다시 한다.

## 정식 공개할 때

1. 성당의 서면 동의를 받는다.
2. `_config.yml`에서 `url`, `baseurl`, `repository`를 바꾸고 `demo: false`로 둔다.
3. 도메인을 연결하고 Pages 설정에서 HTTPS 강제를 켠다.

## 출처

- 디자인: [awesome-design-md](https://github.com/VoltAgent/awesome-design-md)(MIT)의 Starbucks DESIGN.md에서 색 역할과 단추, 카드 규칙을 참고했습니다. Starbucks와 관계없으며 로고와 전용 글꼴은 쓰지 않았습니다.
- 글쓰기 칸: [TOAST UI Editor](https://github.com/nhn/tui.editor)(MIT), 글꼴: [Pretendard](https://github.com/orioncactus/pretendard)(OFL)
- 사진: Adobe Stock 495121611(경주 소나무 숲, 녹색을 입힘), 329335303. 샘밭성당 사진이 아니며, 이 저장소에서 따로 내려받아 다시 쓸 수 없습니다.
