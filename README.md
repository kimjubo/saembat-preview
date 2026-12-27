# 샘밭성당 홈페이지 시안

천주교 춘천교구 샘밭성당에 제안하려고 만든 **비공식 시안**입니다. 공식 홈페이지는 http://saembat.org 입니다.

- 보기: https://kimjubo.github.io/saembat-preview/
- 편집 연습(로그인 없음): https://kimjubo.github.io/saembat-preview/admin/practice/
- 관리자: https://kimjubo.github.io/saembat-preview/admin/

## 구조

GitHub Pages가 Jekyll로 직접 빌드합니다. 별도 서버와 빌드 스크립트가 없습니다.

| 위치 | 내용 |
|---|---|
| `_notices`, `_bulletins`, `_albums`, `_pages` | 글(마크다운) |
| `_data/mass.json`, `_data/site.json` | 미사 시간, 첫 화면 문구, 연락처 |
| `admin/` | Sveltia CMS 편집기. 설정은 `_includes/cms-config.yml` |

## 정식 공개할 때

1. 성당의 서면 동의를 받는다.
2. `_config.yml`에서 `url`, `baseurl`, `repository`를 바꾸고 `demo: false`로 둔다.
3. 도메인을 연결하고 Pages 설정에서 HTTPS 강제를 켠다.

## 출처

- 디자인: [awesome-design-md](https://github.com/VoltAgent/awesome-design-md)(MIT)의 Starbucks DESIGN.md에서 색 역할과 단추, 카드 규칙을 참고했습니다. Starbucks와 관계없으며 로고와 전용 글꼴은 쓰지 않았습니다.
- 편집기: [Sveltia CMS](https://github.com/sveltia/sveltia-cms)(MIT), 글꼴: [Pretendard](https://github.com/orioncactus/pretendard)(OFL)
- 사진: Adobe Stock 539006970, 329335303. 샘밭성당 사진이 아니며, 이 저장소에서 따로 내려받아 다시 쓸 수 없습니다.
