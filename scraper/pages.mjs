// 검색엔진용 지역별 정적 페이지 + 사이트맵 생성 (수집 때마다 갱신)
// docs/r/<광역>/index.html, docs/r/<광역>/<동네>/index.html, docs/sitemap.xml
import { mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';

const SITE = 'https://hoopguest.kro.kr';
const DOCS = new URL('../docs/', import.meta.url);
const GYM_INDEX = new URL('../data/gym-index.json', import.meta.url); // 검색에 노출 중인 체육관 장소 ID 목록
const LASTMOD = new URL('../data/lastmod.json', import.meta.url); // 페이지별 마지막으로 내용이 바뀐 날(사이트맵 lastmod용)
const HIST = new URL('../data/history.json', import.meta.url); // 지역 페이지 '최근 경향' 통계용 누적 기록(공개 안 됨)
const GA_ID = 'G-0DWSLR5007';
const KAKAO_JS_KEY = '759aec05bbf01e6fb1bc171e30d00ce5'; // 카카오톡 공유(공유 페이지 버튼) — docs/index.html의 KAKAO_JS_KEY와 같은 값. 비어 있으면 공유창·복사
const GUIDE_UPDATED = '2027-01-02'; // docs/guide/index.html(손으로 쓰는 이용 가이드)를 고친 날 — 고치면 같이 바꿀 것

export const R1 = { 서울: 'seoul', 경기: 'gyeonggi', 인천: 'incheon' };
// [표시명(데이터 region2), 슬러그, 위도, 경도]
export const DISTRICTS = {
  서울: [['강남', 'gangnam', 37.517, 127.047], ['강동', 'gangdong', 37.530, 127.124], ['강북', 'gangbuk', 37.640, 127.026], ['강서', 'gangseo', 37.551, 126.850], ['관악', 'gwanak', 37.478, 126.952], ['광진', 'gwangjin', 37.539, 127.082], ['구로', 'guro', 37.496, 126.888], ['금천', 'geumcheon', 37.457, 126.896], ['노원', 'nowon', 37.654, 127.057], ['도봉', 'dobong', 37.669, 127.047], ['동대문', 'dongdaemun', 37.574, 127.040], ['동작', 'dongjak', 37.512, 126.939], ['마포', 'mapo', 37.566, 126.902], ['서대문', 'seodaemun', 37.579, 126.937], ['서초', 'seocho', 37.484, 127.032], ['성동', 'seongdong', 37.563, 127.037], ['성북', 'seongbuk', 37.589, 127.017], ['송파', 'songpa', 37.515, 127.106], ['양천', 'yangcheon', 37.517, 126.866], ['영등포', 'yeongdeungpo', 37.526, 126.896], ['용산', 'yongsan', 37.532, 126.991], ['은평', 'eunpyeong', 37.603, 126.929], ['종로', 'jongno', 37.574, 126.979], ['중구', 'jung-gu', 37.564, 126.998], ['중랑', 'jungnang', 37.607, 127.093]],
  인천: [['부평', 'bupyeong', 37.507, 126.722], ['남동', 'namdong', 37.447, 126.731], ['연수', 'yeonsu', 37.410, 126.678], ['계양', 'gyeyang', 37.537, 126.738], ['서해', 'seohae', 37.533, 126.652], ['검단', 'geomdan', 37.598, 126.662], ['미추홀', 'michuhol', 37.464, 126.651], ['제물포', 'jemulpo', 37.474, 126.632], ['영종', 'yeongjong', 37.492, 126.530]],
  경기: [['수원', 'suwon', 37.264, 127.029], ['성남', 'seongnam', 37.420, 127.127], ['용인', 'yongin', 37.280, 127.120], ['고양', 'goyang', 37.658, 126.832], ['부천', 'bucheon', 37.503, 126.766], ['안양', 'anyang', 37.394, 126.957], ['안산', 'ansan', 37.322, 126.831], ['화성', 'hwaseong', 37.200, 126.980], ['평택', 'pyeongtaek', 36.992, 127.113], ['의정부', 'uijeongbu', 37.738, 127.034], ['남양주', 'namyangju', 37.636, 127.217], ['시흥', 'siheung', 37.380, 126.803], ['파주', 'paju', 37.760, 126.780], ['김포', 'gimpo', 37.615, 126.716], ['광명', 'gwangmyeong', 37.479, 126.865], ['군포', 'gunpo', 37.362, 126.935], ['하남', 'hanam', 37.539, 127.215], ['오산', 'osan', 37.150, 127.077], ['이천', 'icheon', 37.272, 127.435], ['안성', 'anseong', 37.008, 127.280], ['구리', 'guri', 37.594, 127.130], ['의왕', 'uiwang', 37.345, 126.968], ['양주', 'yangju', 37.785, 127.046], ['포천', 'pocheon', 37.895, 127.200], ['동두천', 'dongducheon', 37.904, 127.061], ['과천', 'gwacheon', 37.429, 126.988], ['여주', 'yeoju', 37.298, 127.637], ['양평', 'yangpyeong', 37.492, 127.488], ['가평', 'gapyeong', 37.832, 127.511], ['경기광주', 'gwangju', 37.429, 127.255]],
};
const BOARD_NAME = { guest: '게스트', pickup: '픽업게임', match: '연습경기·교류전', team: '팀원 모집' };
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// a, b = [광역, 동네, 슬러그, 위도, 경도]
const km = (a, b) => { const R = 6371, t = x => x * Math.PI / 180; const h = Math.sin(t(b[3] - a[3]) / 2) ** 2 + Math.cos(t(a[3])) * Math.cos(t(b[3])) * Math.sin(t(b[4] - a[4]) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
export const unent = s => String(s ?? '').replace(/&(amp|lt|gt|quot|#34|#39);/g, (_, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#34': '"', '#39': "'" }[k]));
const where = p => p.region2 ? label(p.region1, p.region2) : (p.region1 || '');
const label = (r1, d) => d === '경기광주' ? '경기 광주' : `${r1} ${d}`;
function dayLabel(ymd, today) {
  if (!ymd) return '날짜 미정';
  const [y, m, d] = ymd.split('-').map(Number), w = WEEK[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const t = new Date(Date.parse(today + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
  return `${ymd === today ? '오늘 · ' : ymd === t ? '내일 · ' : ''}${m}/${d} (${w})`;
}

// 같은 글을 여러 번 올린 경우(같은 날짜·시작 시각·동네에 제목이 거의 같음) 지역 페이지에는 최신 1건만
function bigrams(t) { t = String(t).replace(/[\s\[\]()]/g, ''); const r = new Set(); for (let i = 0; i < t.length - 1; i++) r.add(t.slice(i, i + 2)); return r; }
function similar(a, b) { const A = bigrams(a), B = bigrams(b); let n = 0; A.forEach(x => B.has(x) && n++); return n / Math.max(1, Math.max(A.size, B.size)); }
function dedupe(rows) {
  const newest = [...rows].sort((a, b) => Date.parse(b.posted) - Date.parse(a.posted)), drop = new Set();
  newest.forEach((p, i) => {
    if (drop.has(p.key) || !p.date || !p.start) return;
    for (const q of newest.slice(i + 1)) if (!drop.has(q.key) && q.date === p.date && q.start === p.start && (q.region2 || q.region1) === (p.region2 || p.region1) && similar(p.title, q.title) >= 0.85) drop.add(q.key);
  });
  return rows.filter(p => !drop.has(p.key));
}
// 10-27 코트 테마 — 첫 화면(docs/index.html '코트 테마')과 같은 모양: 마루 바닥·하프코트 머리·LED 전광판 시각 칸·붓글씨 제목
const FONT_LINKS = ['https://fonts.googleapis.com/css2?family=East+Sea+Dokdo&display=swap', 'https://fonts.googleapis.com/css2?family=Black+Han+Sans&family=Oswald:wght@600;700&display=swap', 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css', 'https://fonts.googleapis.com/css2?family=DotGothic16&display=swap&text=0123456789%3A~-'].map(h => `<link rel="stylesheet" href="${h}" media="print" onload="this.media='all'">`).join('');
const THEME_CSS = `
:root{--f-display:"East Sea Dokdo","Pretendard Variable",Pretendard,sans-serif;--f-body:"Pretendard Variable",Pretendard,-apple-system,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif;--f-led:"DotGothic16",var(--f-body);
  --bg:#E9D4B0;--line:#DCC7A3;--card-line:#EFEAE2;--wood-seam:rgba(105,62,15,.13);--wood-grain:rgba(120,75,25,.05);--wood-grain2:rgba(255,255,255,.07);
  --sb:#121315;--sb-edge:#2B2D31;--led:#FFB23E;--led-glow:rgba(255,150,30,.55);--led-sub:#D99A3A}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#1A160F;--line:#30291E;--wood-seam:rgba(0,0,0,.5);--wood-grain:rgba(255,210,140,.03);--wood-grain2:rgba(0,0,0,.14);--sb:#08090A;--sb-edge:#26282C}}
:root[data-theme="dark"]{--bg:#1A160F;--line:#30291E;--wood-seam:rgba(0,0,0,.5);--wood-grain:rgba(255,210,140,.03);--wood-grain2:rgba(0,0,0,.14);--sb:#08090A;--sb-edge:#26282C}
body{font-family:var(--f-body);background-image:repeating-linear-gradient(90deg,transparent 0 71px,var(--wood-seam) 71px 72px),repeating-linear-gradient(90deg,var(--wood-grain2) 0 6px,transparent 6px 17px,var(--wood-grain) 17px 21px,transparent 21px 36px)}
.hdr{background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 200'%3E%3Cg fill='none' stroke='%23fff' stroke-opacity='.2' stroke-width='4'%3E%3Cpath d='M400 30H300a70 70 0 0 0 0 140h100'/%3E%3Cpath d='M400 70h-90v60h90'/%3E%3Ccircle cx='310' cy='100' r='30'/%3E%3Cpath d='M400 -10C230 -10 190 60 190 100s40 110 210 110'/%3E%3C/g%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 10px center;background-size:auto 150%}
.hdr .brand b{font:400 32px/1 var(--f-display);letter-spacing:0}
@media (min-width:720px){.hdr .brand b{font-size:38px}}
@media (max-width:719px),(orientation:landscape) and (max-height:500px){.hdr .brand b{font-size:28px}}
h2{font:400 26px/1.2 var(--f-display);border-bottom:0;display:inline-block;box-shadow:inset 0 -3px 0 var(--btn);padding-bottom:2px} h2 small{font:500 13px var(--f-body)}
.trend h2,.links h2{font:700 16px/1.4 var(--f-body);box-shadow:none;display:block}
.past{margin:10px 0 4px}.past summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:8px;min-height:44px;padding:0 4px;font:700 14px/1.3 var(--f-body);color:var(--sub);border-top:1px dashed currentColor}
.past summary::-webkit-details-marker{display:none}.past summary::before{content:"";width:7px;height:7px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(-45deg);margin:0 2px}.past[open] summary::before{transform:rotate(45deg)}
.past summary:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
ul{display:block}
li{position:relative;display:block;padding:12px 14px 12px 92px;min-height:56px;overflow:hidden}
li .t{position:absolute;left:0;top:0;bottom:0;width:78px;display:flex;flex-direction:column;justify-content:center;align-items:center;padding:6px 4px;box-sizing:border-box;background:var(--sb);background-image:radial-gradient(circle,rgba(255,255,255,.06) .6px,transparent 1px);background-size:4px 4px;box-shadow:inset -1px 0 0 var(--sb-edge);font:400 20px/1.15 var(--f-led);color:var(--led);text-shadow:0 0 4px var(--led-glow),0 0 12px var(--led-glow);letter-spacing:.02em;padding-top:6px}
li .t i{font:400 13px/1.2 var(--f-led);font-style:normal;color:var(--led-sub);text-shadow:0 0 5px rgba(255,150,30,.3);margin-top:3px}
li .t.off{color:var(--led);text-shadow:none} li .t.off b{opacity:.35;font-weight:400} li .t.off i{font:700 11px/1.3 var(--f-body);color:#E8E1D4;text-shadow:none;white-space:nowrap}
li .t b{font-weight:400}
h2 .dn{font:800 .8em/1 var(--f-body);font-style:normal;letter-spacing:-.01em;margin:0 .05em}
li .t em{font:700 11px/1.2 var(--f-body);font-style:normal;color:#FF9B8F;text-shadow:none;margin-top:3px;white-space:nowrap}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) li .t{color:var(--led)}}
:root[data-theme="dark"] li .t{color:var(--led)}
@media (max-width:359px){li{padding-left:76px}li .t{width:64px;font-size:17px}}
.c .when{font:400 30px/1.2 var(--f-display);letter-spacing:0}

/* 11-03 첫 화면 새 디자인(맨체스터 시안)과 통일 — 농구장 색: 검정 코트·백보드 빨강·호박색 시각, 각진 모양 */
:root{--bg:#F4EFE6;--text:#17181A;--sub:#5E5A53;--line:#E2DBCF;--card:#fff;--card-line:#E2DBCF;--hero:transparent;--hero-text:#17181A;--pill:#ECE6DB;--btn:#CF3326;--btn-text:#fff;--accent:#B4231A;--time:#A0520A;--cs:none}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#121212;--text:#F2EEE6;--sub:#C9C3B8;--line:#2E2E2E;--card:#1C1C1C;--card-line:#2E2E2E;--hero-text:#F2EEE6;--pill:#2A2A2A;--btn:#CF3326;--btn-text:#fff;--accent:#FFB547;--time:#FFB547}}
:root[data-theme="dark"]{--bg:#121212;--text:#F2EEE6;--sub:#C9C3B8;--line:#2E2E2E;--card:#1C1C1C;--card-line:#2E2E2E;--hero-text:#F2EEE6;--pill:#2A2A2A;--btn:#CF3326;--btn-text:#fff;--accent:#FFB547;--time:#FFB547}
body{background-image:radial-gradient(color-mix(in srgb,var(--text) 6%,transparent) 1px,transparent 1.6px);background-size:6px 6px}
.hdr{background:transparent!important;background-image:none!important;color:var(--text)!important}
.hdr .brand b{font:400 30px/1 var(--f-display)!important}
.hdr .brand i{background:#CF3326!important;color:#fff!important}
h2{font:400 22px/1.2 "Black Han Sans",var(--f-body);box-shadow:none}
.trend h2,.links h2{font:700 16px/1.4 var(--f-body)}
li,.c,.trend,.empty,.cta,.b,.where,.nv a,.x,.notice{border-radius:0!important}
li{background:var(--card);border:1px solid var(--card-line)!important;padding:10px 12px 10px 104px}
li .t,li .t.off{left:0;top:12px;bottom:12px;width:92px;align-items:flex-start;padding:0 8px 0 14px;white-space:nowrap;background:none;box-shadow:none;border-radius:0;border-right:2px solid color-mix(in srgb,var(--text) 38%,transparent);font:700 24px/1 "Oswald",var(--f-body);color:var(--time)!important;text-shadow:none}
li .t b{font-weight:700}
li .t i,li .t.off i{font:700 12px/1.3 var(--f-body);color:var(--sub);text-shadow:none;margin-top:5px}
li .t.off b{color:var(--sub);opacity:1}
li .t em{color:var(--accent)}
.cta{background:#CF3326!important;color:#fff!important}
@media (max-width:359px){li{padding-left:92px}li .t,li .t.off{width:82px;padding-left:10px;font-size:20px}li .t i{font-size:11px}}

/* 11-19 첫 화면 새 색과 통일 — 마루 = 코트(머리: 광택 마루 + 점프볼 센터서클 + 하프라인), 빨강 = 골대, 림 주황 띠, 몸통 따뜻한 흰색 */
:root{--bg:#FAF6EF;--text:#24170C;--sub:#5A4330;--line:#E9D9BF;--card:#FFFBF4;--card-line:#EEDFC6;--pill:#F3E4CA;--btn:#C8102E;--btn-text:#fff;--accent:#C2410C;--time:#C2410C;
  --wood:#DDB27A;--wood-gloss:rgba(255,255,255,.28);--wood-seam2:rgba(120,70,20,.09);--court-line:rgba(255,255,255,.8);--hdr-ink:#24170C;--rim:#C2410C;--shadow2:0 1px 2px rgba(60,30,5,.08),0 6px 16px rgba(60,30,5,.06)}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#15110D;--text:#F4EADF;--sub:#C8B8A6;--line:#33281F;--card:#211A14;--card-line:#33281F;--pill:#2B221A;--accent:#FF7A4D;--time:#F2B36B;
  --wood:#5A3E22;--wood-gloss:rgba(255,220,170,.10);--wood-seam2:rgba(0,0,0,.25);--court-line:rgba(255,240,220,.55);--hdr-ink:#F8EEE2;--rim:#FF7A4D;--shadow2:0 1px 2px rgba(0,0,0,.3),0 6px 16px rgba(0,0,0,.25)}}
:root[data-theme="dark"]{--bg:#15110D;--text:#F4EADF;--sub:#C8B8A6;--line:#33281F;--card:#211A14;--card-line:#33281F;--pill:#2B221A;--accent:#FF7A4D;--time:#F2B36B;
  --wood:#5A3E22;--wood-gloss:rgba(255,220,170,.10);--wood-seam2:rgba(0,0,0,.25);--court-line:rgba(255,240,220,.55);--hdr-ink:#F8EEE2;--rim:#FF7A4D;--shadow2:0 1px 2px rgba(0,0,0,.3),0 6px 16px rgba(0,0,0,.25)}
body{background:var(--bg)!important;background-image:none!important;-webkit-font-smoothing:antialiased}
.hdr{position:relative;overflow:hidden;color:var(--hdr-ink)!important;padding-bottom:6px;
  background:linear-gradient(90deg,transparent calc(100% - 71.5px),var(--court-line) calc(100% - 71.5px),var(--court-line) calc(100% - 68.5px),transparent calc(100% - 68.5px)),linear-gradient(180deg,var(--wood-gloss),transparent 60%),repeating-linear-gradient(90deg,var(--wood-seam2) 0 1px,transparent 1px 58px),var(--wood)!important}
.hdr::before{content:"";position:absolute;right:22px;top:50%;width:96px;height:96px;margin-top:-48px;border-radius:50%;border:3px solid var(--court-line);pointer-events:none}
.hdr::after{content:"";position:absolute;left:0;right:0;bottom:0;height:6px;background:var(--rim)}
.hdr > *{position:relative;z-index:1}
.hdr .brand,.hdr .brand b{color:var(--hdr-ink)!important}
.hdr .brand i{background:#C8102E!important;color:#fff!important}
li{border-color:transparent!important;box-shadow:var(--shadow2)}
.cta{background:#C8102E!important;color:#fff!important}
h1,h2{text-wrap:balance}
`;
// 첫 화면 docs/index.html의 cleanTitle과 같은 정규식. 단 지역 페이지 카드엔 지역 꼬리표가 없어서 앞머리 [지역]은 남기고 날짜·시간만 뗌. 정규식을 고치면 둘 다 고칠 것
const BR=/^\s*(?:[\[(【][^\]\)】]{1,24}[\]\)】]|[\[(【][^\]\)】]{1,24}(?=\s*[\[(【]))\s*[·,/\-~]?\s*/;
const DT=/^\s*(?:(?:(?:20)?\d{2}\s*[년.\/-]\s*)?\d{1,2}\s*[\/.월-]\s*\d{1,2}(?!\s*[시:~])\s*(?:일(?!요))?\.?[\s-]*(?:\([^)]{1,6}\)|[월화수목금토일]\s*요일|[월화수목금토일](?![가-힣]))?|\d{1,2}\s*일\s*(?:\([^)]{1,6}\)|[월화수목금토일]요일|(?=\s*(?:오전|오후|저녁|\d)))|오늘|내일|모레|이번\s*주\s*[월화수목금토일]요일?|(?:이번|다음)\s*[월화수목금토일]요일?|[월화수목금토일]요일)\s*[,.·\-~/]?\s*/;
const H=String.raw`(?:(?:오전|오후|저녁|아침|낮|밤|새벽)\s*)?\d{1,2}\s*(?::\s*\d{2}(?:시(?=까지|부터|[^가-힣]|$))?|시(?!간)\s*(?:\d{1,2}\s*분|\d{2}(?!\s*시)|반)?)`;
const TM=new RegExp(String.raw`^\s*(?:${H}\s*(?:(?:~|-|–|—|ㅡ|～|부터|에서|\s)\s*${H}?\s*(?:까지)?)?|(?:오전|오후|저녁|아침|밤|새벽)?\s*\d{1,2}\s*(?:~|-|–|—|ㅡ|～|부터)\s*(?:(?:오전|오후|저녁|밤)\s*)?\d{1,2}\s*(?::\s*\d{2}(?:시(?=까지|부터|[^가-힣]|$))?|시(?!간)\s*(?:\d{1,2}\s*분|\d{2}(?!\s*시)|반)?)?\s*(?:까지)?)\s*(?:\(\s*\d+\s*시간\s*\d*분?\s*\))?\s*[,.·\-~/]?\s*`);
function cleanTitle(p) {
  const o = unent(p.title); let head = '', t = o;
  for (let i = 0; i < 3; i++) { const m = t.match(BR); if (!m || !m[0].trim()) break; head += m[0].trim() + ' '; t = t.slice(m[0].length); }
  if (p.date) for (let i = 0; i < 2; i++) { const n = t.replace(DT, ''); if (n === t) break; t = n; }
  if (p.start) t = t.replace(TM, '');
  t = t.replace(/^[\s,.·\-~/:!]+/, '').trim();
  return t.length < 5 ? o : (head + t).trim();
}
// 날짜·시작 시간이 있는 열린 글 → schema.org SportsEvent (검색 결과 '이벤트' 표시용). 장소는 제목 속 체육관 이름과 지역만(주소·좌표 저장 금지 규칙)
// 공유 미리보기 이미지: 동네·광역 페이지와 그 동네 글 공유(/p/)는 동네 이름이 크게 들어간 그림(tools/og_images.py로 만듦), 없으면 기본 그림
const OG_V = 3; // 카톡은 이미지를 오래 캐시함 — 그림을 바꾸면 올릴 것
function ogImage(path) {
  const m = (path || '').match(/^\/r\/([a-z]+)\/(?:([a-z-]+)\/)?$/);
  if (m) { const f = m[2] ? `${m[1]}-${m[2]}` : m[1]; if (existsSync(new URL(`../docs/og/${f}.jpg`, import.meta.url))) return `${SITE}/og/${f}.jpg?v=${OG_V}`; }
  return `${SITE}/og.jpg?v=${OG_V}`;
}
function regionPathOf(p) {
  const s1 = R1[p.region1]; if (!s1) return '';
  const d = (DISTRICTS[p.region1] || []).find(x => x[0] === p.region2);
  return d ? `/r/${s1}/${d[1]}/` : `/r/${s1}/`;
}
function sportsEvent(p) {
  if (!p.date || !p.start || p.closed || p.amb || !p.region1) return null;
  const t = unent(p.title), at = h => `${p.date}T${h}:00+09:00`;
  const spot = placeOf(t, p.region2) || (p.region2 ? `${p.region1} ${p.region2}` : '');
  if (!spot) return null; // 광역 지역만 아는 글은 장소가 너무 넓어 뺌
  const ev = { '@type': 'SportsEvent', name: cleanTitle(p), url: p.url, sport: 'Basketball', startDate: at(p.start),
    eventStatus: 'https://schema.org/EventScheduled', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: { '@type': 'Place', name: spot,
      address: { '@type': 'PostalAddress', addressRegion: p.region1, ...(p.region2 ? { addressLocality: p.region2 } : {}), addressCountry: 'KR' } },
    description: `${BOARD_NAME[p.board] || '게스트'} 모집 글 · ${p.src === 'naver' ? '네이버 농심카페' : '다음 BDR 동아리농구방'} 원문` };
  if (p.end && p.end > p.start) ev.endDate = at(p.end);
  // 구글 권장 항목: 이미지(사이트 대표 이미지), 주최(제목에 팀명이 있을 때만), 참가비(무료로 확인된 글만 0원)
  ev.image = [ogImage(regionPathOf(p))];
  if (p.team) ev.organizer = { '@type': 'SportsTeam', name: p.team, sport: 'Basketball' };
  if (p.free) { ev.isAccessibleForFree = true; ev.offers = { '@type': 'Offer', price: 0, priceCurrency: 'KRW', availability: 'https://schema.org/InStock', url: p.url, validFrom: p.posted }; }
  return ev;
}
// 목록 구조화 데이터: 일정이 있는 글만 SportsEvent로 각각 넣음(ItemList로 묶으면 구글이 캐러셀로 보고 '배타적 속성' 오류를 냄 — 이벤트 캐러셀은 지원 안 함)
const eventsLd = posts => posts.map(sportsEvent).filter(Boolean).slice(0, 30).map(e => ({ '@context': 'https://schema.org', ...e }));
// 하위 페이지 GA: 모집 글 링크(data-k)만 open_post, 카페 홈·가입 링크는 cafe_join, 지도 링크는 directions, 사이트 안 링크는 nav_click(spot)
// 카톡 안 브라우저로 열었고 utm이 없으면 GA에만 kakao/social 표시(첫 화면과 같은 규칙) — 카톡 링크 유입이 '직접'에 묻히지 않게
const gaScript = (pt, pid = '', head = '') => `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}let ng=0;try{ng=localStorage.getItem('bdr.noga')==='1'||(navigator.webdriver||/HeadlessChrome|bot|crawl|spider|Lighthouse/i.test(navigator.userAgent)||(screen.width==800&&screen.height==600))}catch(e){}if(!ng&&location.hostname==='hoopguest.kro.kr'){const s=document.createElement('script');s.async=1;s.src='https://www.googletagmanager.com/gtag/js?id=${GA_ID}';document.head.appendChild(s);gtag('js',new Date());var c={};try{if(/KAKAOTALK/i.test(navigator.userAgent)&&!/[?&]utm_source=/.test(location.search)&&!/(^|\\.)kakao\\.com$/.test(document.referrer?new URL(document.referrer).hostname:'')){var l=new URL(location.href);l.hash='';l.searchParams.set('utm_source','kakao');l.searchParams.set('utm_medium','social');c.page_location=l.toString()}}catch(e){}gtag('config','${GA_ID}',c);${head}var PID='${pid}';document.addEventListener('click',function(e){if(!e.target.closest)return;var b={page_type:'${pt}',transport_type:'beacon'},o=function(x){if(PID&&!x.post_id)x.post_id=PID;for(var k in b)x[k]=b[k];return x},a=e.target.closest('a[data-k]');if(a){gtag('event','open_post',o({post_id:a.dataset.k,board:a.dataset.b||'guest',region1:a.dataset.r||'기타'}));return}a=e.target.closest('a[href*="cafe.daum.net"],a[href*="cafe.naver.com"]');if(a){gtag('event','cafe_join',o({src:/naver/.test(a.href)?'naver':'daum'}));return}a=e.target.closest('a[href*="map.kakao.com"],a[href*="map.naver.com"]');if(a){gtag('event','directions',o({app:/naver/.test(a.href)?'naver':'kakao'}));return}a=e.target.closest('a[href^="/"]');if(a)gtag('event','nav_click',o({spot:a.dataset.spot||(a.closest('.bc')?'breadcrumb':a.closest('.hdr')?'logo':'link'),link_url:a.getAttribute('href')}))});}</script>`;
const CAFE_NOTE = '<p class="cm">글을 누르면 카페 원문으로 가요(카페 회원만 볼 수 있어요): <a href="https://m.cafe.daum.net/dongarry" target="_blank" rel="noopener">[BDR]동아리농구방</a> · <a href="https://m.cafe.naver.com/cornrow" target="_blank" rel="noopener">NSB 농심카페</a></p>';
// 오늘 글 중 이미 시작한 것(갱신 시각 기준). 오전·오후가 불확실한 글은 시작 안 한 것으로 둠 — 첫 화면 isLive와 같은 기준
const hmKst = updated => updated ? new Date(Date.parse(updated) + 9 * 3600e3).toISOString().slice(11, 16) : '00:00';
const started = (p, today, updated) => p.date === today && !!p.start && !p.amb && p.start <= hmKst(updated);
function page({ path, title, desc, h1, intro, posts, today, updated, crumbs, links, cta, home, trend = '', robots = '', empty = '', extra = '', place = null, about = null }) {
  const url = `${SITE}${path}`;
  const groups = new Map();
  const open = posts.filter(p => !started(p, today, updated)), past = posts.filter(p => started(p, today, updated));
  for (const p of open) { const k = p.date || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
  const ul = ps => `<ul>${ps.map(p => `<li>${p.start ? `<span class="t"><b>${esc(p.start)}</b><i>${p.end ? esc(p.end) + '까지' : ''}</i>${p.amb ? '<em title="제목에 오전·오후 표시가 없어요. 원문을 확인하세요">오전·저녁?</em>' : ''}</span>` : `<span class="t off"><b>--:--</b><i>${esc(p.slot ? p.slot + ' 미정' : '시간 미정')}</i></span>`}<a href="${esc(p.url)}" rel="nofollow noopener" target="_blank" title="${esc(unent(p.title))}" data-k="${esc(p.key)}" data-b="${esc(p.board || 'guest')}" data-r="${esc(p.region1 || '기타')}">${esc(cleanTitle(p))}</a><span class="m">${home && p.region2 !== home ? `<b class="near">근처 ${esc(where(p))}</b> · ` : ''}<b class="srcm ${p.src === 'naver' ? 'nv' : 'dm'}">${p.src === 'naver' ? '네이버 농심카페' : '다음 BDR 동아리농구방'}</b> · ${BOARD_NAME[p.board] || '게스트'}</span></li>`).join('')}</ul>`;
  // 이미 시작한 글은 접어서 오늘 목록 아래(오늘 남은 글이 없으면 맨 아래)에 둠
  const fold = past.length ? `<details class="past"><summary>오늘 이미 시작한 글 ${past.length}건</summary>${ul(past)}</details>` : '';
  const list = (open.length ? [...groups].map(([d, ps]) => `<h2>${esc(dayLabel(d, today)).replace(/(\d{1,2}\/\d{1,2})/, '<i class="dn">$1</i>')} <small>${ps.length}건</small></h2>${ul(ps)}${d === today ? fold : ''}`).join('')
    : empty || '<p class="empty">지금은 모집 글이 없어요. 가까운 지역이나 전체 목록을 확인해 보세요.</p>') + (groups.has(today) ? '' : fold);
  const ld = [{ '@context': 'https://schema.org', '@type': 'WebSite', name: '훕게스트', alternateName: ['hoopguest', '농구 게스트 모아보기'], url: SITE + '/' },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: crumbs.map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: SITE + u })) },
    ...eventsLd(open)];
  if (place) ld.push({ '@context': 'https://schema.org', '@type': 'SportsActivityLocation', ...place });
  // 페이지 요약을 description으로 — AI·검색이 '몇 월 며칠 기준 몇 건'을 그대로 인용할 수 있게
  if (about) ld.push({ '@context': 'https://schema.org', '@type': 'CollectionPage', name: h1, url, inLanguage: 'ko-KR', description: about.text, dateModified: updated, isPartOf: { '@type': 'WebSite', name: '훕게스트', url: SITE + '/' } });
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">${robots ? `<meta name="robots" content="${robots}">` : ''}
<link rel="canonical" href="${url}">
<meta property="og:type" content="website"><meta property="og:locale" content="ko_KR"><meta property="og:site_name" content="훕게스트">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${ogImage(path)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#DDB27A" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#3A2A18" media="(prefers-color-scheme: dark)"><link rel="icon" href="/ball.svg" type="image/svg+xml"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>${FONT_LINKS}
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<script>try{var t=JSON.parse(localStorage.getItem('bdr.theme')||'null');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t}catch(e){}</script>
<style>
:root{--bg:#FFFDF6;--text:#0E0E10;--sub:#4E4E55;--line:#0E0E10;--accent:#C8161B;--card:#fff}
@media (prefers-color-scheme:dark){:root{--bg:#121214;--text:#F4F1E8;--sub:#B4B0A8;--line:#F4F1E8;--accent:#FF7A6E;--card:#1C1C20}}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.6 "Noto Sans KR",-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif}
.w{max-width:720px;margin:0 auto;padding:0 16px 40px}
header{background:#E0201B;color:#fff;padding:18px 0 16px;border-bottom:3px solid #0E0E10}
header a{color:#fff;font-weight:700;text-decoration:none;display:inline-block;padding:4px 0}
nav.bc{font-size:13px;margin:14px 0 4px;color:var(--sub)} nav.bc a{color:var(--sub);display:inline-block;padding:4px 2px}
h1{font-size:24px;line-height:1.3;margin:6px 0 8px}
.intro{color:var(--sub);margin:0 0 14px}
.cta{display:inline-block;background:#C8161B;color:#fff;font-weight:700;padding:11px 16px;border:3px solid var(--line);text-decoration:none;box-shadow:4px 4px 0 var(--line);margin:4px 0 8px}
h2{font-size:17px;margin:24px 0 8px;padding-bottom:4px;border-bottom:2px solid var(--line)} h2 small{font-size:13px;color:var(--sub);font-weight:500}
ul{list-style:none;margin:0;padding:0}
li{background:var(--card);border:2px solid var(--line);padding:10px 12px;margin-bottom:8px;display:grid;grid-template-columns:auto 1fr;gap:2px 12px}
li .t{font-weight:700;grid-row:span 2;min-width:44px}
li a{color:var(--text);text-decoration:none;word-break:keep-all;overflow-wrap:anywhere} li a:hover{text-decoration:underline}
li .m{font-size:13px;color:var(--sub)} li .near{color:var(--text)}
.sum{margin:-6px 0 12px;font-size:14px;line-height:1.6;color:var(--text);word-break:keep-all;overflow-wrap:anywhere}
.qa h3{font-size:15px;line-height:1.45;margin:16px 0 4px;word-break:keep-all;overflow-wrap:anywhere} .qa p{margin:0;font-size:14px;line-height:1.65;color:var(--sub);word-break:keep-all;overflow-wrap:anywhere} .qa a{color:var(--text);font-weight:700}
.trend{margin-top:26px;padding:12px 14px;border:2px solid var(--line);background:var(--card)} .trend h2{margin-top:0;border:0;font-size:16px} .trend p{margin:0} .trend p+p{margin-top:8px;font-size:14px;color:var(--sub)} .trend p b{color:var(--text)} .trend a{color:var(--text);display:inline-block;padding:2px 0}
.mp{display:flex;flex-wrap:wrap;gap:8px;margin:2px 0 10px} .mp a{display:inline-flex;align-items:center;min-height:40px;padding:0 14px;border:1px solid var(--line);border-radius:999px;background:var(--card);color:var(--text);font-weight:700;text-decoration:none;font-size:14px}
.empty{padding:20px;border:2px dashed var(--line);background:var(--card)}
.cm{font-size:13px;color:var(--sub);margin:4px 0 0;line-height:1.6} .cm a{color:var(--text);font-weight:700}
.links{margin-top:28px} .links h2{font-size:15px} .links a{display:inline-block;margin:4px 10px 4px 0;color:var(--text)}
footer{font-size:13px;color:var(--sub);margin-top:28px;line-height:1.6} footer a{display:inline-block;padding:8px 0;margin:-8px 0}
a:focus-visible{outline:3px solid var(--accent);outline-offset:2px}

/* 10-10 디자인 개편: 밝은 화면 = 정돈된 코트, 어두운 화면 = 야간 코트 (첫 화면과 같은 색, html[data-theme]로 고정 가능) */
:root{--bg:#F6F2EC;--text:#17181A;--sub:#5E5A53;--line:#E8E2D8;--accent:#B4231A;--card:#fff;--hero:#CF3326;--hero-text:#fff;--pill:#F1EEE8;--btn:#CF3326;--btn-text:#fff;--cs:0 1px 2px rgba(70,50,20,.05),0 3px 12px rgba(70,50,20,.06);color-scheme:light}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#111316;--text:#F4F4F2;--sub:#A3A7AE;--line:#2A2E35;--accent:#FF8A33;--card:#1B1E23;--hero:#16181C;--hero-text:#F4F4F2;--pill:#262A30;--btn:#FF7A1A;--btn-text:#111316;--cs:none;color-scheme:dark}}
:root[data-theme="dark"]{--bg:#111316;--text:#F4F4F2;--sub:#A3A7AE;--line:#2A2E35;--accent:#FF8A33;--card:#1B1E23;--hero:#16181C;--hero-text:#F4F4F2;--pill:#262A30;--btn:#FF7A1A;--btn-text:#111316;--cs:none;color-scheme:dark}
body{background:var(--bg);color:var(--text)}
header{background:var(--hero);color:var(--hero-text);border-bottom:1px solid var(--line)}
header a{color:var(--hero-text);font-size:18px;font-weight:800;letter-spacing:-.01em}
h2{border-bottom:1px solid var(--line)}
.cta{background:var(--btn);color:var(--btn-text);border:0;border-radius:12px;box-shadow:none;transition:transform .12s ease}
.cta:active,.b:active{transform:scale(.98)}
li{border:1px solid var(--line);border-radius:18px;box-shadow:var(--cs,none)}
.trend{border:1px solid var(--line);border-radius:18px}
.empty{border:1px dashed var(--line);border-radius:18px}
.c{border:1px solid var(--line);border-radius:20px;box-shadow:var(--cs,none)}
.where{background:var(--pill);color:var(--text);border:0;border-radius:999px}
.x{border:1px dashed var(--line);border-radius:10px}
.b{border:1px solid var(--line);border-radius:12px;transition:transform .12s ease}
.b1{background:var(--btn);color:var(--btn-text);border-color:transparent;box-shadow:none}
.b2{background:var(--card);color:var(--text)}
.nv{border-top:1px dashed var(--line)}
.nv a{border:1px solid var(--line);border-radius:999px}
a:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
@media (prefers-reduced-motion:reduce){.cta,.b{transition:none}}
/* 10-23 디자인 QA: 제목 단어 단위 줄바꿈, 누르는 곳 32px 이상 */
h1{word-break:keep-all;overflow-wrap:anywhere}
nav.bc a{display:inline-flex;align-items:center;justify-content:center;min-height:32px;min-width:32px;padding:0 6px;box-sizing:border-box}
li a{display:block;padding:4px 0}
.trend a,.links a{display:inline-flex;align-items:center;min-height:32px}
/* 10-25 서브 페이지 머리·카드를 첫 화면과 통일 */
.hdr{background:var(--hero,#CF3326);color:var(--hero-text,#fff);padding:0;border-bottom:1px solid var(--line)}
.hdr .w{padding-top:10px;padding-bottom:10px}
.hdr .brand{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0;color:inherit;text-decoration:none}
.hdr .brand img{width:30px;height:30px;border-radius:50%;flex:none}
.hdr .brand b{font:400 23px/1.1 "Black Han Sans","Noto Sans KR",sans-serif;letter-spacing:.01em}
.hdr .brand i{font:700 11px/1 -apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif;font-style:normal;padding:4px 7px;border-radius:999px;background:rgba(0,0,0,.2)}
.hdr .brand:focus-visible{outline:3px solid var(--hero-text,#fff);outline-offset:2px}
@media (min-width:720px){.hdr .w{padding-top:14px;padding-bottom:14px}.hdr .brand img{width:36px;height:36px}.hdr .brand b{font-size:28px}}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .hdr .brand i{background:var(--pill,#262A30);color:var(--accent,#FF8A33)}}
:root[data-theme="dark"] .hdr .brand i{background:var(--pill,#262A30);color:var(--accent,#FF8A33)}
li .t{font:400 19px/1.15 "Black Han Sans","Noto Sans KR",sans-serif;letter-spacing:.01em;padding-top:2px}
li{border-color:var(--card-line,#EFEAE2);border-radius:20px;padding:12px 14px}
.srcm{font-weight:700}.srcm::before{content:"";display:inline-block;width:7px;height:7px;border-radius:50%;background:currentColor;margin-right:4px;vertical-align:1px}
.srcm.nv{color:#3E6B45}.srcm.dm{color:#8E3B2C}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) li .t{color:var(--btn)}:root:not([data-theme="light"]) .srcm.nv{color:#8FBF95}:root:not([data-theme="light"]) .srcm.dm{color:#E39A86}:root:not([data-theme="light"]) li{border-color:var(--line)}}
:root[data-theme="dark"] li .t{color:var(--btn)}:root[data-theme="dark"] .srcm.nv{color:#8FBF95}:root[data-theme="dark"] .srcm.dm{color:#E39A86}:root[data-theme="dark"] li{border-color:var(--line)}
.c .when{font:400 24px/1.25 "Black Han Sans","Noto Sans KR",sans-serif;letter-spacing:.01em}
/* 10-25 머리 압축: 폰·가로폰에서 첫 글을 위로 (첫 화면 ui-hero와 같은 방향) */
.top{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 8px}.top .mp{display:contents}.top .cta{margin:0;padding:0 16px;min-height:40px;display:inline-flex;align-items:center}
.cm{margin:0 0 4px}
@media (max-width:719px),(orientation:landscape) and (max-height:500px){
.hdr .w{padding-top:6px;padding-bottom:6px}.hdr .brand{min-height:36px}.hdr .brand img{width:26px;height:26px}.hdr .brand b{font-size:21px}
nav.bc{margin:4px 0 0}h1{font-size:22px;line-height:1.25;margin:0 0 4px}.intro{font-size:14px;line-height:1.5;margin:0 0 10px}
h2{margin-top:16px}}
.notice{position:relative;margin:12px 0 4px;padding:10px 40px 10px 12px;background:var(--sb);color:#F2EDE4;border-radius:14px;font-size:14px;line-height:1.5}.notice a{color:var(--led);font-weight:700}.noticex{position:absolute;top:2px;right:2px;width:36px;height:36px;background:none;border:0;color:#F2EDE4;font-size:16px;cursor:pointer}
${THEME_CSS}</style>
${gaScript(path.startsWith('/g/') ? 'gym' : 'region')}
</head><body>
<header class="hdr"><div class="w"><a class="brand" href="/" aria-label="훕게스트 첫 화면"><img src="/ball.svg" alt="" width="30" height="30"><b>훕게스트</b><i>모아보기</i></a></div></header>
<main class="w">
<div class="notice" id="notice" hidden></div>
<nav class="bc" aria-label="위치">${crumbs.map(([n, u], i) => i === crumbs.length - 1 ? esc(n) : `<a href="${u}">${esc(n)}</a> › `).join('')}</nav>
<h1>${esc(h1)}</h1>
<p class="intro">${esc(intro)}</p>
${about ? about.sum : ''}<div class="top">${extra}<a class="cta" href="${esc(cta)}" data-spot="cta_filter">날짜·시간 필터로 보기 →</a></div>
${posts.length ? CAFE_NOTE : ''}${list}
${trend}
${about ? about.qa : ''}<section class="links">${links.map(([t, ls]) => `<h2>${esc(t)}</h2><p>${ls.map(([n, u]) => `<a href="${u}">${esc(n)}</a>`).join('')}</p>`).join('')}</section>
<footer>다음카페 [BDR]동아리농구방과 네이버 카페 NSB 농심카페(운영진 허락)의 공개 글 제목만 모아 5분마다 확인해 갱신하는 비공식 사이트입니다. 비용·장소·연락처는 원문에서 확인하세요. 마지막 갱신: ${esc(new Date(Date.parse(updated) + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' '))} (KST) · <a href="/guide/">농구 게스트 이용 가이드</a></footer>
<script>fetch('/notice.json',{cache:'no-cache'}).then(function(r){return r.ok?r.json():null}).then(function(n){var el=document.getElementById('notice');if(!el||!n||!n.on||!n.text)return;try{if(JSON.parse(localStorage.getItem('bdr.noticeX')||'""')===n.id)return}catch(e){}var e=function(s){return String(s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};el.innerHTML='<span>'+e(n.text)+'</span>'+(n.link&&String(n.link).indexOf('https://')===0?' <a href="'+e(n.link)+'" target="_blank" rel="noopener">'+e(n.linkText||'바로가기')+'</a>':'')+'<button class="noticex" type="button" aria-label="공지 닫기">✕</button>';el.hidden=false;el.querySelector('.noticex').onclick=function(){el.hidden=true;try{localStorage.setItem('bdr.noticeX',JSON.stringify(n.id))}catch(e){}if(window.gtag)gtag('event','notice',{id:n.id,act:'close',page_type:'sub'})};var nl=el.querySelector('a');if(nl)nl.addEventListener('click',function(){if(window.gtag)gtag('event','notice',{id:n.id,act:'click',page_type:'sub',transport_type:'beacon'})});if(window.gtag)gtag('event','notice',{id:n.id,act:'view',page_type:'sub'})}).catch(function(){})</script>
</main></body></html>`;
}


// 글 하나 공유용 페이지 /p/<키>/ — 카톡 등에 링크를 보내면 미리보기에 일시·동네가 보이게
export const postSlug = key => String(key).replace(/[^A-Za-z0-9]/g, '-');
// 제목 속 체육관 이름 → 지도 검색어 (docs/index.html의 placeOf와 같은 규칙. 고치면 둘 다 고칠 것)
export function placeOf(title, region2) {
  const t = String(title).replace(/&#\d+;|&[a-z]+;/g, ' ').replace(/\[[^\]]*\]|\([^)]*\)/g, m => /체육|센터|학교|관[\])]$|(중|고|초)[\])]$|짐/.test(m) ? ' ' + m.slice(1, -1) + ' ' : ' ').replace(/\s+/g, ' ');
  const SUF = '국민체육센터|문화체육센터|생활체육관|체육센터|체육관|스포츠센터|스포츠센타|레포츠센터|청소년센터|청소년수련관|수련관|복지관|행정복지센터|복지센터|구민센터|커뮤니티센터|문화센터|회관|체육공원|아레나|농구교실|농구장|초등학교|중학교|고등학교|대학교|YMCA|짐|GYM|\\d관';
  const re = new RegExp(`(?:([가-힣A-Za-z0-9]{2,})\\s)?([가-힣A-Za-z0-9]*(?:${SUF}))(?=에서|에|으로|로|[^가-힣A-Za-z0-9]|$)`, 'i');
  let m = t.match(re), p = null;
    // 카카오맵 전수 확인(10-10): 검색어를 고쳐야 하는 곳, 지도에 없는 곳(길찾기 숨김)
    if (/컨퍼런스\s*체육관|신설\s*체육관|위플레이|김포공항\s*체육관/.test(t)) return null;
    const fix = [[/마스터욱/, '마스터욱 바스켓볼센터'], [/가좌\s*국민체육센터/, '인천 가좌국민체육센터'], [/중구\s*청소년(수련관|센터)/, region2 === '중구' ? '서울 중구청소년센터' : null], [/덕은\s*한강\s*중/, '덕은한강중학교'], [/호현\s*복합\s*청사/, '호현복합청사'], [/감일\s*복합\s*커뮤니[티키]\s*센터/, '감일복합커뮤니티센터'], [/SK\s*주니어/i, region2 === '남양주' || /별내/.test(t) ? 'SK주니어나이츠 노원별내점' : null]].find(([re]) => re.test(t));
    if (fix) return fix[1];
  if (m) {
    p = m[2];
    const bare = new RegExp(`^(${SUF})$`, 'i').test(p);
    const gen = /^(실내|보조|다목적|종합|대)?(체육관|체육센터)$/.test(p);
    if (gen && m[1] && /(학교|[가-힣]{2}(중|고|초))$/.test(m[1])) p = m[1]; // '보성여고 실내체육관' → 학교 이름으로 검색
    else if (bare || gen) p = m[1] && !/^\d/.test(m[1]) && m[1] !== region2 && !/^(국민|문화|생활|실내|보조|종합|다목적|구민|시민|청소년)$/.test(m[1]) && !(/^[가-힣]{1,3}(구|시|동)$/.test(m[1]) && !(/^[가-힣]{1,3}구$/.test(m[1]) && /^(국민|문화)체육센터$/.test(p))) && !/(역|인근|근처|주변)$/.test(m[1]) ? `${m[1]} ${p}` : null;
    else if (/^제?\d/.test(p) && m[1] && !/^\d|[시분]$|요일$|^(오늘|내일|모레|이번주|다음주)$/.test(m[1])) p = `${m[1]} ${p}`;
    if (p && /인근|근처|주변/.test(p)) p = null;
  }
  if (!p) { // '송례중', '선유중' 같은 학교 줄임말
    const s = t.match(/(?:^|\s|-)([가-힣]{2,4}(?:중|고|초))(?=\s|$|에서|으로|,|\.)/);
    if (s && !/(모집|구인|진행|구하는|최|가능|이|제)(중|고|초)$|^(오후|오전)/.test(s[1])) p = s[1];
  }
  if (!p) { // 제목에 '체육관' 같은 말 없이 이름만 쓰는 곳 (카카오맵으로 위치 확인한 곳만)
    const k = [[/스킬존/, '고양 스킬존'], [/원스포츠/, '하남 원스포츠아카데미'], [/농구연구소/, '인천 농구연구소'], [/(동백|용인)\s*kcc|kcc\s*(주니어|이지스)/i, 'KCC이지스주니어 용인점']].find(([re]) => re.test(t));
    if (k) return k[1];
  }
  if (!p) return null;
  p = p.replace(/^\d+/, '');
  if (p.length < 3) return null;
    p = p.replace(/(여)?(중|고|초)$/, (_, f, k) => (f ? '여자' : '') + { 중: '중학교', 고: '고등학교', 초: '초등학교' }[k]); // '동삭중'은 카카오맵에서 안 찾아져 정식 이름으로
  const r = /^(서해|검단|제물포|영종)$/.test(region2) ? '인천' : region2; // 새 구 이름은 카카오맵 검색어로 안 먹힘
    const q = r && !p.includes(r) && !/^(강남|강동|강북|강서|관악|광진|구로|금천|노원|도봉|동대문|동작|마포|서대문|서초|성동|성북|송파|양천|영등포|용산|은평|종로|중구|중랑|수원|성남|용인|고양|부천|안양|안산|화성|평택|의정부|남양주|시흥|파주|김포|광명|군포|하남|오산|이천|안성|구리|의왕|양주|포천|동두천|과천|여주|양평|가평|광주|인천|부평|남동|연수|계양|미추홀)/.test(p) ? `${r} ${p}` : p; // 이름이 다른 시·구로 시작하면(의왕부곡중 등) 앞에 붙이지 않음
  return q;
}

let PLACE_IDS = null; // 카카오 장소 확인 결과('검색어 → 장소 ID', places.mjs). null이면 확인 전 방식
export function setPlaceIds(m) { PLACE_IDS = m; }
const placeChecked = q => !q || !PLACE_IDS ? q : PLACE_IDS[q] ? q : null;
const OG_TPL = 1; // og-posts.mjs 그림 모양을 바꾸면 올릴 것(파일 이름이 바뀌어 다시 그려짐·카톡 캐시도 새로)
const OG_JOBS = []; // 글별 썸네일 목록 → .og-jobs.json (커밋 안 함)
function postPage(p, today) {
  const path = `/p/${postSlug(p.key)}/`, url = `${SITE}${path}`;
  const t = unent(p.title);
  const abs = ymd => { const [y, m, d] = ymd.split('-').map(Number); return `${m}/${d} (${WEEK[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`; }; // 공유 미리보기는 '오늘·내일' 대신 날짜로
  const when = [p.date ? abs(p.date) : '날짜는 원문 확인', p.start ? `${p.start}${p.end ? '~' + p.end : ''}` : ''].filter(Boolean).join(' ');
  const place = where(p) || '지역은 원문 확인';
  const kind = BOARD_NAME[p.board] || '게스트';
  const kindJob = /모집$/.test(kind) ? kind : `${kind} 모집`; // '팀원 모집 모집' 방지
  const src = p.src === 'naver' ? '네이버 농심카페' : '다음 BDR 동아리농구방';
  // 미리보기 제목: 모르는 항목은 빼고 아는 것만 (예: '🏀 13:00~16:00 · 서울 강서 게스트 모집')
  const known = [p.date ? abs(p.date) : '', p.start ? `${p.start}${p.end ? '~' + p.end : ''}` : ''].filter(Boolean).join(' ');
  const ogTitle = `🏀 ${[known, where(p)].filter(Boolean).join(' · ')} ${kindJob}`.replace(/\s+/g, ' ');
  // 카톡 카드 제목은 두 줄 안에 '모집'까지 보이게 짧게: 끝나는 시각·괄호 앞 칸 빼기 (예: '🏀 11/21(토) 12:00 · 서울 구로 게스트 모집')
  const shareTitle = `🏀 ${[[p.date ? abs(p.date).replace(' ', '') : '', p.start || ''].filter(Boolean).join(' '), where(p)].filter(Boolean).join(' · ')} ${kindJob}`.replace(/\s+/g, ' ');
  // 글별 썸네일(og/p/) 재료 — 그림은 scraper/og-posts.mjs가 그리고, 다 그려지면 이 페이지의 og:image를 바꿔 끼움
  const venue = venueOf(t);
  const card = { date: p.date ? abs(p.date) : '', time: p.start || '', area: where(p), kind: kindJob, venue: venue && venue.length <= 16 ? venue : '', closed: !!p.closed };
  const cardFile = `${postSlug(p.key)}-${createHash('sha1').update(OG_TPL + JSON.stringify(card)).digest('hex').slice(0, 8)}.jpg`;
  OG_JOBS.push({ file: cardFile, page: path, ...card });
  const desc = `${t} — ${src} 글이에요. 훕게스트에서 수도권 농구 게스트·픽업게임·교류전 모집 글을 한눈에 모아봐요.`;
  const q = new URLSearchParams();
  if (p.region1) q.set('r', p.region1);
  if (p.region2) q.set('r2', p.region2);
  if (p.date && p.date >= today && !p.closed) q.set('d', p.date); // 마감 글은 날짜까지 좁히면 0건이 되기 쉬워 지역만
  if (p.board && p.board !== 'guest') q.set('b', p.board);
  const more = `/?${q}`;
  const spot = !p.closed && !(p.date && p.date < today) ? placeChecked(placeOf(t, p.region2)) : null;
  const navHtml = spot ? `<div class="nv"><span>📍 ${esc(spot)} 길찾기</span><a href="${PLACE_IDS && PLACE_IDS[spot] ? `https://map.kakao.com/link/to/${PLACE_IDS[spot]}` : `https://map.kakao.com/link/search/${encodeURIComponent(spot)}`}" target="_blank" rel="noopener" data-app="kakao">카카오맵<span class="sr"> (새 창)</span></a><a href="https://map.naver.com/p/search/${encodeURIComponent(spot)}" target="_blank" rel="noopener" data-app="naver">네이버 지도<span class="sr"> (새 창)</span></a></div>` : '';
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(ogTitle)} | 훕게스트</title>
<meta name="description" content="${esc(desc)}"><meta name="robots" content="noindex,follow">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website"><meta property="og:locale" content="ko_KR"><meta property="og:site_name" content="훕게스트">
<meta property="og:title" content="${esc(shareTitle)}"><meta property="og:description" content="${esc(t)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${existsSync(new URL(`../docs/og/p/${cardFile}`, import.meta.url)) ? `${SITE}/og/p/${cardFile}` : ogImage(regionPathOf(p))}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#DDB27A" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#3A2A18" media="(prefers-color-scheme: dark)"><link rel="icon" href="/ball.svg" type="image/svg+xml"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>${FONT_LINKS}
<script>try{var t=JSON.parse(localStorage.getItem('bdr.theme')||'null');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t}catch(e){}</script>
<style>
:root{--bg:#FFFDF6;--text:#0E0E10;--sub:#4E4E55;--line:#0E0E10;--card:#fff}
@media (prefers-color-scheme:dark){:root{--bg:#121214;--text:#F4F1E8;--sub:#B4B0A8;--line:#F4F1E8;--card:#1C1C20}}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.6 "Noto Sans KR",-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif}
.w{max-width:720px;margin:0 auto;padding:0 16px 40px} /* 10-25: 모든 서브 페이지 본문·머리 폭 720px로 통일(로고와 본문 왼쪽 선 맞춤) */
header{background:#E0201B;color:#fff;padding:16px 0;border-bottom:3px solid #0E0E10}
header a{color:#fff;font-weight:700;text-decoration:none;display:inline-block;padding:4px 0}
.c{margin:20px 0 14px;background:var(--card);border:3px solid var(--line);box-shadow:5px 5px 0 var(--line);padding:16px}
.when{font-size:22px;font-weight:800;line-height:1.3;margin:0}
.where{display:inline-block;margin:8px 0 10px;background:#FFE14D;color:#0E0E10;font-weight:700;font-size:14px;padding:2px 8px;border:2px solid #0E0E10}
.t{font-size:16px;word-break:keep-all;overflow-wrap:anywhere;margin:0 0 6px}
.m{font-size:13px;color:var(--sub)}
.x{margin:0 0 10px;padding:6px 10px;border:2px dashed var(--line);font-weight:700}
.b{display:block;text-align:center;font-weight:700;padding:13px 16px;border:3px solid var(--line);text-decoration:none;margin:10px 0}
.b1{background:#C8161B;color:#fff;box-shadow:4px 4px 0 var(--line)}
.b2{background:var(--card);color:var(--text)}
.shb{width:100%;font:inherit;font-weight:700;cursor:pointer} /* 12-14 받은 사람도 팀 단톡에 다시 공유(입소문) */
.shb:focus-visible{outline:3px solid #E0201B;outline-offset:2px}
p.f{font-size:13px;color:var(--sub);margin-top:22px;line-height:1.6}
.cm{font-size:13px;color:var(--sub);margin:-2px 0 12px;line-height:1.6}
.cm a{color:var(--text);font-weight:700}
a:focus-visible{outline:3px solid #E0201B;outline-offset:2px}
.nv{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:12px;padding-top:12px;border-top:2px dashed var(--line);font-size:14px}
.nv>span{font-weight:700;flex-basis:100%}
.nv a{display:inline-flex;align-items:center;min-height:40px;padding:0 12px;border:2px solid var(--line);color:var(--text);font-weight:700;text-decoration:none}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}

/* 10-10 디자인 개편: 밝은 화면 = 정돈된 코트, 어두운 화면 = 야간 코트 (첫 화면과 같은 색, html[data-theme]로 고정 가능) */
:root{--bg:#F6F2EC;--text:#17181A;--sub:#5E5A53;--line:#E8E2D8;--accent:#B4231A;--card:#fff;--hero:#CF3326;--hero-text:#fff;--pill:#F1EEE8;--btn:#CF3326;--btn-text:#fff;--cs:0 1px 2px rgba(70,50,20,.05),0 3px 12px rgba(70,50,20,.06);color-scheme:light}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#111316;--text:#F4F4F2;--sub:#A3A7AE;--line:#2A2E35;--accent:#FF8A33;--card:#1B1E23;--hero:#16181C;--hero-text:#F4F4F2;--pill:#262A30;--btn:#FF7A1A;--btn-text:#111316;--cs:none;color-scheme:dark}}
:root[data-theme="dark"]{--bg:#111316;--text:#F4F4F2;--sub:#A3A7AE;--line:#2A2E35;--accent:#FF8A33;--card:#1B1E23;--hero:#16181C;--hero-text:#F4F4F2;--pill:#262A30;--btn:#FF7A1A;--btn-text:#111316;--cs:none;color-scheme:dark}
body{background:var(--bg);color:var(--text)}
header{background:var(--hero);color:var(--hero-text);border-bottom:1px solid var(--line)}
header a{color:var(--hero-text);font-size:18px;font-weight:800;letter-spacing:-.01em}
h2{border-bottom:1px solid var(--line)}
.cta{background:var(--btn);color:var(--btn-text);border:0;border-radius:12px;box-shadow:none;transition:transform .12s ease}
.cta:active,.b:active{transform:scale(.98)}
li{border:1px solid var(--line);border-radius:18px;box-shadow:var(--cs,none)}
.trend{border:1px solid var(--line);border-radius:18px}
.empty{border:1px dashed var(--line);border-radius:18px}
.c{border:1px solid var(--line);border-radius:20px;box-shadow:var(--cs,none)}
.where{background:var(--pill);color:var(--text);border:0;border-radius:999px}
.x{border:1px dashed var(--line);border-radius:10px}
.b{border:1px solid var(--line);border-radius:12px;transition:transform .12s ease}
.b1{background:var(--btn);color:var(--btn-text);border-color:transparent;box-shadow:none}
.b2{background:var(--card);color:var(--text)}
.nv{border-top:1px dashed var(--line)}
.nv a{border:1px solid var(--line);border-radius:999px}
a:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
@media (prefers-reduced-motion:reduce){.cta,.b{transition:none}}
/* 10-23 디자인 QA: 제목 단어 단위 줄바꿈, 누르는 곳 32px 이상 */
h1{word-break:keep-all;overflow-wrap:anywhere}
nav.bc a{display:inline-flex;align-items:center;justify-content:center;min-height:32px;min-width:32px;padding:0 6px;box-sizing:border-box}
li a{display:block;padding:4px 0}
.trend a,.links a{display:inline-flex;align-items:center;min-height:32px}
/* 10-25 서브 페이지 머리·카드를 첫 화면과 통일 */
.hdr{background:var(--hero,#CF3326);color:var(--hero-text,#fff);padding:0;border-bottom:1px solid var(--line)}
.hdr .w{padding-top:10px;padding-bottom:10px}
.hdr .brand{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0;color:inherit;text-decoration:none}
.hdr .brand img{width:30px;height:30px;border-radius:50%;flex:none}
.hdr .brand b{font:400 23px/1.1 "Black Han Sans","Noto Sans KR",sans-serif;letter-spacing:.01em}
.hdr .brand i{font:700 11px/1 -apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif;font-style:normal;padding:4px 7px;border-radius:999px;background:rgba(0,0,0,.2)}
.hdr .brand:focus-visible{outline:3px solid var(--hero-text,#fff);outline-offset:2px}
@media (min-width:720px){.hdr .w{padding-top:14px;padding-bottom:14px}.hdr .brand img{width:36px;height:36px}.hdr .brand b{font-size:28px}}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .hdr .brand i{background:var(--pill,#262A30);color:var(--accent,#FF8A33)}}
:root[data-theme="dark"] .hdr .brand i{background:var(--pill,#262A30);color:var(--accent,#FF8A33)}
li .t{font:400 19px/1.15 "Black Han Sans","Noto Sans KR",sans-serif;letter-spacing:.01em;padding-top:2px}
li{border-color:var(--card-line,#EFEAE2);border-radius:20px;padding:12px 14px}
.srcm{font-weight:700}.srcm::before{content:"";display:inline-block;width:7px;height:7px;border-radius:50%;background:currentColor;margin-right:4px;vertical-align:1px}
.srcm.nv{color:#3E6B45}.srcm.dm{color:#8E3B2C}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) li .t{color:var(--btn)}:root:not([data-theme="light"]) .srcm.nv{color:#8FBF95}:root:not([data-theme="light"]) .srcm.dm{color:#E39A86}:root:not([data-theme="light"]) li{border-color:var(--line)}}
:root[data-theme="dark"] li .t{color:var(--btn)}:root[data-theme="dark"] .srcm.nv{color:#8FBF95}:root[data-theme="dark"] .srcm.dm{color:#E39A86}:root[data-theme="dark"] li{border-color:var(--line)}
.c .when{font:400 24px/1.25 "Black Han Sans","Noto Sans KR",sans-serif;letter-spacing:.01em}
${THEME_CSS}</style>
${gaScript('share', esc(p.key), `gtag('event','shared_post_view',{post_id:'${esc(p.key)}'});`)}
</head><body>
<header class="hdr"><div class="w"><a class="brand" href="/" aria-label="훕게스트 첫 화면"><img src="/ball.svg" alt="" width="30" height="30"><b>훕게스트</b><i>모아보기</i></a></div></header>
<main class="w">
<div class="c">
${p.closed ? '<p class="x">마감됐다고 표시된 글이에요. 아래에서 다른 글을 찾아보세요.</p>' : p.date && p.date < today ? '<p class="x">지난 일정이에요. 아래에서 다른 글을 찾아보세요.</p>' : ''}<p class="x" id="over" hidden></p><h1 class="when">${esc(when)}</h1>
<span class="where">${esc(place)} · ${esc(kind)}</span>
<p class="t">${esc(t)}</p>
<div class="m">${esc(src)} 글 · 비용·장소·연락처는 원문에서 확인하세요</div>
${navHtml}</div>
<a class="b b1" id="go" href="${esc(p.url)}" rel="nofollow noopener" data-k="${esc(p.key)}" data-b="${esc(p.board || 'guest')}" data-r="${esc(p.region1 || '기타')}">${p.closed || (p.date && p.date < today) ? '카페 원문 보기' : '카페 원문 보고 신청하기 →'}</a>
${p.src === 'naver' ? '<p class="cm">원문은 네이버 카페 NSB 농심카페 회원만 볼 수 있어요. 회원이 아니면 <a href="https://m.cafe.naver.com/cornrow" rel="noopener">카페에 먼저 가입</a>해 주세요.</p>' : '<p class="cm">원문은 다음 카페 [BDR]동아리농구방 회원만 볼 수 있어요. 회원이 아니면 <a href="https://m.cafe.daum.net/dongarry" rel="noopener">카페에 먼저 가입</a>해 주세요.</p>'}
${p.closed || (p.date && p.date < today) ? '' : `<button class="b b2 shb" id="sh" type="button">팀 단톡에 이 글 공유</button>
<script>(function(){var b=document.getElementById('sh'),u=location.origin+location.pathname+'?utm_source=share&utm_medium=social',t='이거 같이 갈래? 🏀';function ok(m){b.textContent=m;setTimeout(function(){b.textContent='팀 단톡에 이 글 공유'},2500)}var K=${JSON.stringify(KAKAO_JS_KEY)},ko=K&&location.hostname==='hoopguest.kro.kr'&&matchMedia('(pointer:coarse)').matches;if(ko){var ks=document.createElement('script');ks.src='https://t1.kakaocdn.net/kakao_js_sdk/2.8.5/kakao.min.js';ks.crossOrigin='anonymous';ks.async=true;document.head.appendChild(ks)}b.onclick=function(){var ev={post_id:${JSON.stringify(esc(p.key))},from:'share_page',page_type:'share'};if(ko&&window.Kakao)try{if(!Kakao.isInitialized())Kakao.init(K);Kakao.Share.sendScrap({requestUrl:u});ev.method='kakao';gtag('event','share_post',ev);return}catch(e){}var sh=!!navigator.share&&matchMedia('(pointer:coarse)').matches;ev.method=sh?'share_sheet':'copy';gtag('event','share_post',ev);if(sh){navigator.share({title:'훕게스트',text:t,url:u}).catch(function(){});return}var all=t+'\\n'+u;(navigator.clipboard?navigator.clipboard.writeText(all):Promise.reject()).then(function(){ok('복사했어요. 단톡에 붙여 넣어 보내세요')},function(){ok('주소창의 링크를 복사해 주세요')})}})();</script>`}
<a class="b b2" href="${esc(more)}" data-spot="more_posts">${esc(p.region2 ? place : p.region1 || '수도권')} 다른 모집 글 더 보기</a>
<script>(function(){var d=${JSON.stringify(p.date || '')},s=${JSON.stringify(p.start || '')},e=${JSON.stringify(p.end || '')};if(!d||!s||${p.closed || (p.date && p.date < today) ? 'true' : 'false'})return;function t(hm,add){var a=d.split('-').map(Number),b=hm.split(':').map(Number);return Date.UTC(a[0],a[1]-1,a[2],b[0]+(add||0),b[1])-324e5;}var st=t(s),en=e?t(e,e<s?24:0):st+72e5,n=Date.now(),o=document.getElementById('over');if(n>=en){o.textContent='이미 끝난 일정이에요. 아래에서 다른 글을 찾아보세요.';o.hidden=false;document.getElementById('go').textContent='카페 원문 보기';}else if(n>=st){o.textContent='이미 시작한 일정이에요. 늦참이 되는지 원문에서 확인하세요.';o.hidden=false;}})();</script>
<p class="f">훕게스트는 다음카페 [BDR]동아리농구방과 네이버 NSB 농심카페(운영진 허락)의 농구 게스트·픽업게임·교류전 모집 글 제목을 모아 5분마다 확인해 갱신하는 비공식 사이트예요. 지역·날짜·시간대로 골라 보고, 새 글 알림도 받을 수 있어요.</p>
</main></body></html>`;
}

// 제목 속 장소 이름 (체육관·센터 등) — 지역 페이지 '자주 나온 장소'용
const VENUE = /([가-힣A-Za-z]{2,12}(?:다목적체육관|국민체육센터|문화체육센터|체육관|체육센터|스포츠센터|레포츠센터|청소년수련관))/;
export function venueOf(title) {
  const t = unent(title).replace(/\d+\s*(시|분|반)?|에서|부터|까지|[~\-:().,\[\]/]/g, ' ');
  const m = t.match(VENUE);
  if (!m) return null;
  const v = m[1].replace(/^(오전|오후|저녁|아침|새벽|밤|팀)/, '');
  return /^(인근|근처|주변)/.test(v) || v.length < 4 ? null : v;
}
const SLOT_WORD = { 오전: '오전', 오후: '오후', 저녁: '저녁' };
// 누적 기록 갱신: 글 키별로 지역·요일·시간대·장소만 남기고, 최근 28일만 유지
async function updateHistory(posts, today) {
  let h = {};
  try { h = JSON.parse(await readFile(HIST, 'utf8')); } catch {}
  const since = h._since || today; delete h._since;
  for (const p of posts) {
    if (!p.key || !p.region1) continue;
    const d = p.date || String(p.posted || '').slice(0, 10);
    if (!d) continue;
    const q = placeOf(unent(p.title), p.region2) || '', prev = h[p.key];
    // id = 카카오 장소 ID(확인된 곳만, 체육관 페이지 묶음 기준). 이번에 확인 못 했으면 예전에 확인한 값 유지
    const id = q && PLACE_IDS && PLACE_IDS[q] ? String(PLACE_IDS[q]) : prev && prev.q === q ? prev.id || '' : '';
    h[p.key] = { r1: p.region1, r2: p.region2 || '', d, s: p.slot || '', b: p.board || 'guest', v: venueOf(p.title) || '', q, id };
  }
  const cut = new Date(Date.parse(today + 'T00:00:00Z') - 28 * 864e5).toISOString().slice(0, 10);
  for (const k of Object.keys(h)) if (h[k].d < cut) delete h[k];
  await mkdir(new URL('.', HIST), { recursive: true });
  const rows = Object.values(h);
  await writeFile(HIST, JSON.stringify({ _since: since, ...h }));
  rows.since = since;
  return rows;
}
// 지역 '최근 경향' 문단 (글이 3건 이상 쌓였을 때만)
const hasBatchim = w => { const c = String(w).charCodeAt(String(w).length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 > 0; };
const iga = w => w + (hasBatchim(w) ? '이' : '가');
const ieyo = w => w + (hasBatchim(w) ? '이에요' : '예요');
const top = (arr, n) => Object.entries(arr.reduce((m, x) => (x && (m[x] = (m[x] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1]).slice(0, n);
// 기록에서 장소별 건수 [{n, g(체육관 페이지), v(이름)}] — 많은 순
function venueCounts(rows, gyms = []) {
  const gq = new Map(gyms.map(g => [g.id, g]));
  // 장소 이름 앞의 지역명 떼기('구로항동생활체육관' → '항동생활체육관')해서 같은 곳을 한 줄로
  const vn = v => { if (!v) return ''; for (const n of R_NAMES) if (v.startsWith(n) && v.length - n.length >= 4 && !/^(구민|구청|시민|군민|종합|국민|문화|생활|다목적|실내|청소년|체육)/.test(v.slice(n.length))) return v.slice(n.length); return v; };
  const gv = new Map(); gyms.forEach(g => { gv.set(vn(g.name.replace(/\s/g, '')), g); g.rows.forEach(r => r.v && gv.set(vn(r.v), g)); });
  const vc = new Map();
  for (const r of rows) { const v = vn(r.v); const g = (r.id && gq.get(r.id)) || (v && gv.get(v)); const k = g ? g.path : v; if (!k) continue; const e = vc.get(k) || { n: 0, g, v }; e.n++; vc.set(k, e); }
  return [...vc.values()].sort((a, b) => b.n - a.n);
}
// gyms: 체육관 페이지 연결용 [{id, path, name}] — 경향 문단의 '자주 열리는 장소'를 그 페이지로 링크
function trendHtml(rows, name, today, since, gyms = [], noVenue = false) {
  if (rows.length < 3) return '';
  const days = Math.max(1, Math.min(28, Math.round((Date.parse(today) - Date.parse(since || today)) / 864e5) + 1));
  const span = days >= 7 ? `최근 ${days}일` : '최근 모은 글';
  const wd = top(rows.map(r => WEEK[new Date(r.d + 'T00:00:00Z').getUTCDay()]), 2).map(([k]) => k + '요일');
  const sl = top(rows.map(r => SLOT_WORD[r.s]), 1).map(([k]) => k);
  const kinds = top(rows.map(r => BOARD_NAME[r.b]), 3).map(([k, n]) => `${k} ${n}건`).join(', ');
  // 요일·시간대별 건수 (그 지역만의 숫자라 페이지마다 내용이 달라짐)
  const byWd = WEEK.map((w, i) => [w, rows.filter(r => new Date(r.d + 'T00:00:00Z').getUTCDay() === i).length]);
  const bySl = ['오전', '오후', '저녁'].map(s => [s, rows.filter(r => r.s === s).length]).filter(([, n]) => n);
  const weekend = byWd[0][1] + byWd[6][1];
  // 자주 열리는 장소: 체육관 페이지가 있으면 링크, 없으면 제목에서 찾은 장소 이름
  const vs = venueCounts(rows, gyms).slice(0, 5);
  const vHtml = vs.length && !noVenue ? `<p><b>자주 열리는 장소</b> ${vs.map(e => e.g ? `<a href="${e.g.path}">${esc(e.g.name)}</a> ${e.n}건` : `${esc(e.v)} ${e.n}건`).join(' · ')}</p>` : '';
  // 10-24 고유 본문 보강: 평일·주말 시간대, 가장 많은 요일+시간대 조합, 최근 7일 변화, 글 종류별 안내 (그 지역 숫자로 만든 문장)
  const isWe = r => { const w = new Date(r.d + 'T00:00:00Z').getUTCDay(); return w === 0 || w === 6; };
  const modeSl = rs => (top(rs.map(r => r.s).filter(Boolean), 1)[0] || [])[0];
  const wdS = modeSl(rows.filter(r => !isWe(r))), weS = modeSl(rows.filter(isWe));
  const combo = top(rows.filter(r => r.s).map(r => `${WEEK[new Date(r.d + 'T00:00:00Z').getUTCDay()]}요일 ${SLOT_WORD[r.s] || r.s}`), 1)[0];
  const t7 = new Date(Date.parse(today) - 6 * 864e5).toISOString().slice(0, 10), p7 = new Date(Date.parse(today) - 13 * 864e5).toISOString().slice(0, 10);
  const n7 = rows.filter(r => r.d >= t7 && r.d <= today).length, n7p = rows.filter(r => r.d >= p7 && r.d < t7).length;
  const nb = k => rows.filter(r => r.b === k).length;
  const tips = [];
  if (wdS && weS) tips.push(wdS === weS ? `${esc(name)}에서는 평일·주말 모두 ${esc(SLOT_WORD[wdS] || wdS)} 모임이 가장 많아요.` : `${esc(name)}에서는 평일엔 ${esc(SLOT_WORD[wdS] || wdS)}, 주말엔 ${esc(SLOT_WORD[weS] || weS)} 모임이 가장 많아요.`);
  if (combo && combo[1] >= 2) tips.push(`요일과 시간대를 합쳐 보면 ${esc(combo[0])} 글이 ${combo[1]}건으로 가장 많았어요.`);
  if (days >= 14) tips.push(`최근 7일 동안 올라온 글은 ${n7}건으로, 그 전 7일(${n7p}건)보다 ${n7 > n7p ? '늘었어요' : n7 < n7p ? '줄었어요' : '비슷해요'}.`);
  if (nb('guest')) tips.push(`게스트 모집이 ${nb('guest')}건이라, 팀 없이 혼자 뛰고 싶다면 ${esc(name)} 게스트 글부터 보는 게 빨라요.`);
  if (nb('match')) tips.push(`팀 단위로 상대를 찾는다면 연습경기·교류전 글 ${nb('match')}건을 확인해 보세요.`);
  if (nb('pickup')) tips.push(`팀 없이 모여 편을 나누는 픽업게임 글도 ${nb('pickup')}건 있었어요.`);
  const tHtml = tips.length ? `<p>${tips.join(' ')}</p>` : '';
  return `<section class="trend"><h2>${esc(name)} 농구 모집 경향</h2><p>${span} 기준 ${esc(name)} 농구 모집 글은 ${rows.length}건(${esc(kinds)})이에요.${wd.length ? ` 요일은 ${esc(iga(wd.join('·')))} 가장 많았고` : ''}${sl.length ? `${wd.length ? ',' : ''} 시간대는 ${esc(iga(sl[0]))} 가장 많았어요.` : wd.length ? '요.' : ''} 주말(토·일) 글은 ${weekend}건으로 전체의 ${Math.round(weekend / rows.length * 100)}%예요.</p>
${tHtml}<p><b>요일별</b> ${byWd.map(([w, n]) => `${w} ${n}`).join(' · ')}${bySl.length ? `<br><b>시간대별</b> ${bySl.map(([s, n]) => `${s} ${n}건`).join(' · ')}` : ''}</p>${vHtml}</section>`;
}
// 12-14 AI 답변·검색 인용용: 맨 위 두 문장 요약(기준 날짜·지금 글 수·잘 열리는 때) + 아래 '자주 묻는 질문'(그 동네·체육관 숫자로 만든 답)
// ChatGPT가 동네 페이지를 직접 링크해 주고 있어, 질문에 바로 답하는 문장을 페이지 안에 둠. FAQPage 구조화 데이터는 넣지 않음(구글 리치 결과 종료)
const addDay = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const ymdKo = ymd => { const [y, m, d] = ymd.split('-').map(Number); return `${y}년 ${m}월 ${d}일`; };
const eunNeun = w => w + (hasBatchim(w) ? '은' : '는');
function aboutBlocks({ name, short = name, mine, rows, today, since, updated = '', gyms = [], noVenue = false, near = [] }) {
  const tmr = addDay(today, 1), wk = addDay(today, 6);
  const nT = mine.filter(p => p.date === today).length, nM = mine.filter(p => p.date === tmr).length, nW = mine.filter(p => p.date && p.date <= wk).length;
  const span = spanWord(today, since);
  const wdOf = r => WEEK[new Date(r.d + 'T00:00:00Z').getUTCDay()];
  const combo = top(rows.filter(r => r.s).map(r => `${wdOf(r)}요일 ${SLOT_WORD[r.s] || r.s}`), 1)[0];
  const wd2 = top(rows.map(r => wdOf(r) + '요일'), 2).map(([k]) => k);
  const sl = (top(rows.map(r => SLOT_WORD[r.s]), 1)[0] || [])[0];
  const weekend = rows.filter(r => /[일토]/.test(wdOf(r))).length;
  const vs = noVenue ? [] : venueCounts(rows, gyms).slice(0, 3);
  const dayBits = [nT && `오늘 ${nT}건`, nM && `내일 ${nM}건`].filter(Boolean).join(', ');
  // 요약(글자만 — 구조화 데이터 description에도 그대로 씀)
  const s1 = `${ymdKo(today)} 기준 ${name}에서 모집 중인 농구 게스트·픽업게임·교류전 글은 ${mine.length ? `${mine.length}건${dayBits ? `(${dayBits})` : ''}이에요.` : '없어요.'}`;
  const s2 = rows.length >= 3 ? ` ${span} 동안 ${rows.length}건이 올라왔고${combo && combo[1] >= 2 ? `, ${combo[0]}(${combo[1]}건)에 가장 많이 열렸어요.` : wd2.length ? `, ${iga(wd2[0])} 가장 많았어요.` : '요.'}`
    : !mine.length && near.length ? ` 가까운 ${near.slice(0, 2).map(([l, , n]) => `${l} ${n}건`).join(', ')}을 함께 볼 수 있어요.` : '';
  const text = s1 + s2;
  const sum = `<p class="sum">${esc(text)}</p>`;
  // 자주 묻는 질문
  const nowHm = hmKst(updated); // 갱신 시각(KST) 이후에 시작하는 일정만
  const next = mine.find(p => p.date && p.start && (p.date > today || (p.date === today && p.start > nowHm)));
  const nearA = near.slice(0, 3).map(([l, u, n]) => `<a href="${u}">${esc(l)}</a> ${n}건`).join(', ');
  const qs = [];
  qs.push([`지금 ${short}에서 뛸 수 있는 농구 게스트 자리가 있나요?`,
    mine.length ? `${esc(ymdKo(today))} 기준 ${mine.length}건이 모집 중이에요${dayBits ? `(${esc(dayBits)})` : ''}.${nW && nW !== mine.length ? ` 그중 이번 주(7일 안) 일정은 ${nW}건이에요.` : ''}${next ? ` 가장 가까운 일정은 ${esc(dayLabel(next.date, today).replace(' · ', ' '))} ${esc(next.start)} ${esc(BOARD_NAME[next.board] || '게스트')} 글이에요.` : ''} 위 목록에서 제목을 누르면 카페 원문으로 가요.${nearA ? ` 가까운 동네도 보세요: ${nearA}.` : ''}`
      : `지금은 ${esc(short)} 모집 글이 없어요.${nearA ? ` 가까운 동네에 글이 있어요: ${nearA}.` : ''} 새 글은 5분마다 확인해 이 페이지에 바로 반영돼요.`]);
  if (rows.length >= 3) qs.push([`${short}에서 농구 게스트는 언제 많이 구하나요?`,
    `${esc(span)} 동안 올라온 ${rows.length}건을 보면 ${wd2.length ? `${esc(iga(wd2.join('·')))} 많고` : ''}${sl ? `${wd2.length ? ', ' : ''}시간대는 ${esc(iga(sl))} 가장 많아요.` : '요.'}${combo && combo[1] >= 2 ? ` 요일과 시간대를 합치면 ${esc(combo[0])}${hasBatchim(combo[0]) ? '이' : '가'} ${combo[1]}건으로 가장 많았어요.` : ''}${weekend ? ` 주말(토·일) 글은 전체의 ${Math.round(weekend / rows.length * 100)}%예요.` : ' 주말(토·일) 글은 없었어요.'}`]);
  if (vs.length) qs.push([`${short}에서 농구 모집이 자주 열리는 체육관은 어디인가요?`,
    `${esc(span)} 기록 기준으로 ${vs.map(e => e.g ? `<a href="${e.g.path}">${esc(e.g.name)}</a>(${e.n}건)` : `${esc(e.v)}(${e.n}건)`).join(', ')} 순으로 많이 나왔어요. 장소 이름은 글 제목에서 찾은 것이라, 정확한 위치는 원문에서 확인하세요.`]);
  qs.push(['게스트비와 신청 방법은 어떻게 되나요?',
    `훕게스트는 카페 글 제목만 모아 보여줘서 게스트비·연락처는 원문에서 확인해야 해요. 다음카페 [BDR]동아리농구방이나 네이버 NSB 농심카페에 가입한 뒤 원문 안내대로 문자·카톡·댓글로 신청하면 돼요. 처음이라면 <a href="/guide/">농구 게스트 이용 가이드</a>를 먼저 읽어 보세요.`]);
  const qa = `<section class="qa"><h2>${esc(name)} 농구 게스트 자주 묻는 질문</h2>${qs.map(([q, a]) => `<h3>${esc(q)}</h3><p>${a}</p>`).join('')}</section>`;
  return { sum, qa, text };
}
// 첫 화면(docs/index.html)에 오늘·내일 글 목록을 미리 심어 둠 — 검색 로봇이 스크립트 없이도 내용을 읽도록
function ssrList(live, today, gyms = []) {
  const rows = live.filter(p => p.date && p.date >= today && p.board !== 'team').slice(0, 80); // 팀원 모집 글은 '게스트·픽업' 목록에서 뺌
  const gl = gyms.filter(g => !gymThin(g)).slice(0, 12);
  const tail = `<section class="ssr"><h2>농구 게스트 처음이라면</h2><p><a href="/guide/">농구 게스트 구인 글 찾는 법 · 비용 · 매너 정리</a></p>${gl.length ? `<h2>자주 열리는 체육관</h2><p>${gl.map(g => `<a href="${g.path}">${esc(g.name)}</a>`).join(' · ')}</p>` : ''}</section>`;
  if (!rows.length) return '<p class="ssr-empty">지금은 모집 글이 없어요.</p>' + tail;
  const groups = new Map();
  for (const p of rows) { if (!groups.has(p.date)) groups.set(p.date, []); groups.get(p.date).push(p); }
  const r2url = p => { const s1 = R1[p.region1]; const d = s1 && (DISTRICTS[p.region1] || []).find(x => x[0] === p.region2); return d ? `/r/${s1}/${d[1]}/` : s1 ? `/r/${s1}/` : ''; };
  return [...groups].map(([d, ps]) => `<section class="ssr"><h2>${esc(dayLabel(d, '1970-01-01'))} 수도권 농구 게스트·픽업 모집 ${ps.length}건</h2><ul>${ps.map(p => { const u = r2url(p); const w = where(p); return `<li><b>${esc(p.start || p.slot || '시간 미정')}</b> ${w ? (u ? `<a href="${u}">${esc(w)}</a>` : esc(w)) : ''} ${esc(BOARD_NAME[p.board] || '게스트')} · <a href="${esc(p.url)}" rel="nofollow noopener" target="_blank">${esc(unent(p.title))}</a></li>`; }).join('')}</ul></section>`).join('') + tail;
}
const GYM_MIN = 5; // 체육관 페이지를 만드는 최소 글 수(최근 28일) — 얇은 페이지 방지
const spanWord = (today, since) => { const d = Math.max(1, Math.min(28, Math.round((Date.parse(today) - Date.parse(since || today)) / 864e5) + 1)); return d >= 7 ? `최근 ${d}일` : '최근'; };
// 검색 수요가 거의 없는 학교 체육관, 동네를 정하지 못한 체육관은 검색 노출 안 함(페이지는 유지) — 10-24
// 글이 GYM_INDEX_MIN건 미만인 체육관도 noindex·사이트맵 제외 — 구글이 '발견됨-색인 안 됨'으로 쌓아 두는 얇은 페이지를 줄여 크롤을 지역 페이지에 집중(11-10)
const GYM_INDEX_MIN = 20;
// 한 번 노출한 체육관은 GYM_INDEX_KEEP건 아래로 줄 때만 뺌 — 20건 안팎에서 색인이 들락날락하지 않게(12-28)
const GYM_INDEX_KEEP = 10;
// data/gym-index.json이 아직 없을 때만 쓰는 첫 목록: 11-10 이후 사이트맵에 있다가 20건 미만으로 빠진 체육관
const GYM_INDEX_SEED = ['543562762', '1105575081', '1170227581', '1353276895', '169437843', '1964653607', '7831830', '910011958'];
let gymOn = new Set();
async function updateGymIndex(gyms) {
  let prev = GYM_INDEX_SEED;
  try { prev = JSON.parse(await readFile(GYM_INDEX, 'utf8')); } catch {}
  const was = new Set(prev);
  gymOn = new Set(gyms.filter(g => g.rows.length >= (was.has(g.id) ? GYM_INDEX_KEEP : GYM_INDEX_MIN)).map(g => g.id));
  await mkdir(new URL('.', GYM_INDEX), { recursive: true });
  await writeFile(GYM_INDEX, JSON.stringify([...gymOn].sort()));
}
const gymThin = g => !g.r2 || !gymOn.has(g.id) || /(초등학교|중학교|고등학교|초|중|고|여중|여고)$/.test(g.name.replace(/\s/g, ''));
const R_NAMES = new Set(['서울', '인천', '경기', ...Object.values(DISTRICTS).flat().map(d => d[0])]);
// 기록(hist)의 카카오 장소 ID로 체육관 묶기. 이름은 가장 많이 쓴 검색어에서 앞의 지역명을 뺀 것
function gymList(hist, live) {
  const by = new Map();
  for (const r of hist) if (r.id) { if (!by.has(r.id)) by.set(r.id, []); by.get(r.id).push(r); }
  const gyms = [];
  for (const [id, rows] of by) {
    if (rows.length < GYM_MIN) continue;
    const q = top(rows.map(r => r.q), 1)[0][0];
    let r1 = top(rows.map(r => r.r1), 1)[0][0], r2 = (top(rows.map(r => r.r2), 1)[0] || [''])[0];
    // 검색어 앞의 지역명('인천 농구연구소', '고양 스킬존')이 글의 지역 태그보다 정확함 — 하나로 모이면 그걸 쓰고, 서로 다르면 동네를 표시하지 않음
    const pre = [...new Set(rows.map(r => (String(r.q).match(/^(\S+)\s/) || [])[1]).filter(x => x && R_NAMES.has(x)))].map(x => R1[x] ? [x, ''] : [(Object.entries(DISTRICTS).find(([, ds]) => ds.some(d => d[0] === x)) || [''])[0], x]).filter(([a]) => a);
    if (pre.length === 1) [r1, r2] = pre[0];
    else if (pre.length > 1) { const s1 = new Set(pre.map(([a]) => a)); r1 = s1.size === 1 ? pre[0][0] : ''; r2 = ''; }
    let name = q; const m = q.match(/^(\S+)\s+(.+)$/);
    if (m && R_NAMES.has(m[1])) name = m[2];
    if (!/^\d+$/.test(id)) continue;
    gyms.push({ id, q, qs: new Set(rows.map(r => r.q)), name, r1, r2, rows, path: `/g/${id}/` });
  }
  return gyms.sort((a, b) => b.rows.length - a.rows.length);
}
export async function buildPages(data) {
  const today = data.today, updated = data.updated;
  const live = dedupe(data.posts.filter(p => !p.closed && (p.date ? p.date >= today : (Date.parse(updated) - Date.parse(p.posted)) / 864e5 <= 2)))
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.start || '99').localeCompare(b.start || '99'));
  const isOpen = p => !started(p, today, updated);
  const ymdK = today.replace(/-/g, '.');
  // 검색 결과 설명 앞머리: '오늘 n건 · 내일 m건' (클릭률용 — 0이면 뺌)
  const tmr = new Date(Date.parse(today + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
  const dayLead = ps => { const a = ps.filter(p => p.date === today).length, b = ps.filter(p => p.date === tmr).length; const t = [a && `오늘 ${a}건`, b && `내일 ${b}건`].filter(Boolean).join(' · '); return t ? t + ' — ' : ''; };
  const hist = await updateHistory(data.posts, today);
  const out = []; // [path, html]
  const all = Object.entries(DISTRICTS).flatMap(([r1, ds]) => ds.map(d => [r1, ...d]));
  const r1Links = Object.entries(R1).map(([r, s]) => [`${r} 농구 게스트`, `/r/${s}/`]);
  const gyms = gymList(hist, live);
  await updateGymIndex(gyms);
  const dUrl = (r1, n) => { const d = (DISTRICTS[r1] || []).find(x => x[0] === n); return d ? `/r/${R1[r1]}/${d[1]}/` : R1[r1] ? `/r/${R1[r1]}/` : '/'; };
  for (const [r1, s1] of Object.entries(R1)) {
    const ps = live.filter(p => p.region1 === r1), op = ps.filter(isOpen); // 건수는 아직 시작 안 한 글만
    const byD = DISTRICTS[r1].map(([n, s]) => [`${n === '경기광주' ? '광주' : n} (${op.filter(p => p.region2 === n).length})`, `/r/${s1}/${s}/`]);
    out.push([`/r/${s1}/`, page({
      path: `/r/${s1}/`, today, updated,
      title: `${r1} 농구 게스트 구인·구함 · 픽업게임 · 교류전 | 훕게스트`,
      desc: `${dayLead(op)}${r1} 농구 게스트 구인·구함, 픽업게임, 연습경기·교류전 모집 글 ${op.length}건을 동네·날짜·시간대별로 정리했어요. 농구 카페 글을 5분마다 모아 보여줘요.`,
      h1: `${r1} 농구 게스트 · 픽업게임 · 교류전`,
      intro: `${r1} 지역에서 지금 올라온 농구 게스트 구함, 픽업게임, 연습경기 모집 글이에요. 제목을 누르면 카페 원문으로 이동해요.`,
      posts: ps, crumbs: [['홈', '/'], [`${r1}`, `/r/${s1}/`]],
      links: [[`${r1} 동네별`, byD], ...(gyms.some(g => g.r1 === r1 && !gymThin(g)) ? [[`${r1} 자주 열리는 체육관`, gyms.filter(g => g.r1 === r1 && !gymThin(g)).slice(0, 20).map(g => [g.name, g.path])]] : []), ['다른 지역', r1Links.filter(([, u]) => u !== `/r/${s1}/`)]],
      cta: `/?r=${encodeURIComponent(r1)}`,
      trend: trendHtml(hist.filter(h => h.r1 === r1), r1, today, hist.since, gyms),
      about: aboutBlocks({ name: r1, mine: op, rows: hist.filter(h => h.r1 === r1), today, since: hist.since, updated, gyms }),
    })]);
    for (const [n, s, la, lo] of DISTRICTS[r1]) {
      const me = [r1, n, s, la, lo];
      const near = all.filter(d => d[1] !== n).map(d => [d, km(me, d)]).sort((a, b) => a[1] - b[1]).slice(0, 8);
      const nearNames = new Set([n, ...near.slice(0, 5).map(([d]) => d[1])]);
      const local = live.filter(p => p.region1 === r1 && p.region2 === n), mine = local.filter(isOpen), past = local.filter(p => !isOpen(p));
      const nearRank = new Map(near.map(([d], i) => [d[1], i]));
      // 근처 글은 가까운 동네 순(같은 거리면 날짜순) — 이웃 페이지마다 보여 주는 글이 달라지게
      const nearby = live.filter(p => isOpen(p) && p.region2 && nearNames.has(p.region2) && !(p.region1 === r1 && p.region2 === n))
        .map((p, i) => [p, i]).sort((x, y) => (nearRank.get(x[0].region2) ?? 99) - (nearRank.get(y[0].region2) ?? 99) || x[1] - y[1]).map(([p]) => p);
      const nm = label(r1, n);
      const hRows = hist.filter(h => h.r1 === r1 && h.r2 === n);
      // 자기 지역 글이 지금 없고 최근 28일 기록도 3건 미만이면 근처 글만 보여 주는 얇은 페이지 → 검색 노출 안 함(사이트맵·RSS 제외)
      const thin = !local.length && hRows.length < 3;
      const gymLinks = gyms.filter(g => g.r1 === r1 && g.r2 === n).map(g => [g.name, g.path]);
      out.push([`/r/${s1}/${s}/`, page({ robots: thin ? 'noindex,follow' : '',
        path: `/r/${s1}/${s}/`, today, updated,
        title: `${nm} 농구 게스트 구인·구함 · 픽업게임 · 교류전 | 훕게스트`,
        desc: `${dayLead(mine)}${nm} 농구 게스트 구인·구함·픽업게임·교류전 모집 글을 날짜·시간순으로 모아봐요.${mine.length ? ` 지금 ${mine.length}건` : ''}${mine.length < 3 && nearby.length ? `${mine.length ? ',' : ' 지금'} 근처 지역 ${Math.min(nearby.length, 10)}건` : ''}. 5분마다 확인해 갱신.`,
        h1: `${nm} 농구 게스트 · 픽업게임`,
        intro: mine.length >= 3 ? `${nm}에서 지금 모집 중인 농구 게스트·픽업게임·교류전 글 ${mine.length}건이에요.` : mine.length ? `${nm} 글 ${mine.length}건과 가까운 지역 글을 함께 보여 드려요.` : `${nm}에는 지금 모집 글이 없어요. 가까운 지역 글을 대신 보여 드려요.`,
        posts: mine.length >= 3 ? local : [...past, ...mine, ...nearby.slice(0, 10).sort((x, y) => (x.date || '9999').localeCompare(y.date || '9999') || (x.start || '99').localeCompare(y.start || '99'))], // 근처 글은 10건까지만(이웃 지역 페이지끼리 내용이 겹치지 않게)
        crumbs: [['홈', '/'], [r1, `/r/${s1}/`], [nm, `/r/${s1}/${s}/`]],
        links: [...(gymLinks.length ? [[`${nm} 체육관별 모집`, gymLinks]] : []), ['가까운 지역', near.map(([d]) => [label(d[0], d[1]), `/r/${R1[d[0]]}/${d[2]}/`])], ['광역 지역', r1Links]],
        cta: `/?r=${encodeURIComponent('내 근처')}&h=${encodeURIComponent(n)}&km=10`, home: n,
        trend: trendHtml(hRows, nm, today, hist.since, gyms),
        about: aboutBlocks({ name: nm, short: n === '경기광주' ? '경기 광주' : n, mine, rows: hRows, today, since: hist.since, updated, gyms,
          near: near.map(([d]) => [label(d[0], d[1]), `/r/${R1[d[0]]}/${d[2]}/`, live.filter(p => isOpen(p) && p.region1 === d[0] && p.region2 === d[1]).length]).filter(x => x[2]) }),
      }), thin]);
    }
  }
  // 체육관별 페이지 /g/<카카오 장소 ID>/ — 최근 28일 글이 GYM_MIN건 이상인 확인된 장소만
  for (const g of gyms) {
    const area = g.r2 ? label(g.r1, g.r2) : g.r1 || '수도권';
    const here = live.filter(p => g.qs.has(placeOf(unent(p.title), p.region2) || '')), mine = here.filter(isOpen);
    const others = gyms.filter(x => x !== g && x.r1 === g.r1 && x.r2 === g.r2).map(x => [x.name, x.path]);
    const reg = dUrl(g.r1, g.r2);
    const gThin = gymThin(g);
    out.push([g.path, page({ robots: gThin ? 'noindex,follow' : '',
      path: g.path, today, updated,
      title: `${g.name} 농구 게스트 · 픽업게임 (${area}) | 훕게스트`,
      desc: `${area} ${g.name}에서 열리는 농구 게스트 구함·픽업게임·교류전 모집 글을 모아봐요. ${spanWord(today, hist.since)} ${g.rows.length}건${mine.length ? `, 지금 ${mine.length}건 모집 중` : ''}. 5분마다 확인해 갱신.`,
      h1: `${g.name} 농구 게스트 · 픽업게임`,
      intro: `${area} ${g.name}에서 열리는 농구 게스트·픽업게임·교류전 모집 글이에요.`, // 최근 건수는 바로 아래 요약 문장(aboutBlocks)에 있어 반복하지 않음
      posts: here,
      empty: `<p class="empty">지금 ${esc(g.name)} 모집 글은 없어요. <a href="${reg}">${esc(area)} 전체 모집 글</a>을 확인해 보세요.</p>`,
      extra: `<div class="mp"><a href="https://map.kakao.com/link/to/${g.id}" target="_blank" rel="noopener">카카오맵 길찾기</a><a href="https://map.naver.com/p/search/${encodeURIComponent(g.q)}" target="_blank" rel="noopener">네이버 지도</a></div>`,
      place: { name: g.name, url: SITE + g.path, hasMap: `https://map.kakao.com/link/map/${g.id}`, sport: 'Basketball', containedInPlace: { '@type': 'AdministrativeArea', name: area } },
      crumbs: [['홈', '/'], ...(R1[g.r1] ? [[g.r1, `/r/${R1[g.r1]}/`]] : []), ...(g.r2 ? [[area, reg]] : []), [g.name, g.path]],
      links: [...(others.length && g.r1 ? [[`${area} 다른 체육관`, others]] : []), ...(R1[g.r1] ? [[`${area} 농구 게스트`, [[`${area} 전체 모집 글`, reg]]]] : []), ['광역 지역', r1Links]],
      cta: g.r2 ? `/?r=${encodeURIComponent('내 근처')}&h=${encodeURIComponent(g.r2)}&km=10` : g.r1 ? `/?r=${encodeURIComponent(g.r1)}` : '/', home: g.r2,
      trend: trendHtml(g.rows, g.name, today, hist.since, [], true),
      about: aboutBlocks({ name: g.name, mine, rows: g.rows, today, since: hist.since, updated, noVenue: true }),
    }), gThin]);
  }
  await rm(new URL('r/', DOCS), { recursive: true, force: true });
  await rm(new URL('g/', DOCS), { recursive: true, force: true });
  // 글별 공유 페이지 (검색 노출 안 함, 사이트맵 제외)
  await rm(new URL('p/', DOCS), { recursive: true, force: true });
  OG_JOBS.length = 0;
  for (const p of data.posts) {
    if (!p.key) continue;
    const dir = new URL(`p/${postSlug(p.key)}/`, DOCS);
    await mkdir(dir, { recursive: true });
    await writeFile(new URL('index.html', dir), postPage(p, today));
  }
  await writeFile(new URL('../.og-jobs.json', DOCS), JSON.stringify(OG_JOBS));
  for (const [path, html] of out) {
    const dir = new URL('.' + path, DOCS);
    await mkdir(dir, { recursive: true });
    await writeFile(new URL('index.html', dir), html);
  }
  const lastmod = updated.slice(0, 10);
  // lastmod: 페이지 내용(갱신 시각 문구 제외)이 실제로 바뀐 날만 기록 — 매번 모든 페이지를 오늘로 찍으면 검색엔진이 lastmod를 믿지 않음
  let lm = {};
  try { lm = JSON.parse(await readFile(LASTMOD, 'utf8')); } catch {}
  const lmNext = {};
  for (const [p, html] of out) {
    const h = createHash('sha1').update(html.replace(/마지막 갱신: [^<]*/, '').replace(/"numberOfItems":\d+/, '').replace(/"dateModified":"[^"]*"/, '')).digest('hex').slice(0, 12);
    lmNext[p] = lm[p] && lm[p][0] === h ? lm[p] : [h, lastmod];
  }
  await mkdir(new URL('.', LASTMOD), { recursive: true });
  await writeFile(LASTMOD, JSON.stringify(lmNext));
  const sm = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${SITE}/</loc><lastmod>${lastmod}</lastmod></url>\n  <url><loc>${SITE}/guide/</loc><lastmod>${GUIDE_UPDATED}</lastmod></url>\n${out.filter(([, , thin]) => !thin).map(([p]) => `  <url><loc>${SITE}${p}</loc><lastmod>${lmNext[p][1]}</lastmod></url>`).join('\n')}\n</urlset>\n`;
  await writeFile(new URL('sitemap.xml', DOCS), sm);
  // RSS: 오늘 모집 글이 있는 지역 페이지 목록 (네이버 서치어드바이저 RSS 제출용)
  const pub = new Date(updated).toUTCString();
  const items = [[`훕게스트 — 오늘 수도권 농구 모집 ${live.filter(p => p.date === today).length}건`, '/', '서울·경기·인천 농구 게스트·픽업게임·교류전 모집 글 모아보기']];
  for (const [r1, s1] of Object.entries(R1)) for (const [n, s] of DISTRICTS[r1]) {
    const k = live.filter(p => p.region1 === r1 && p.region2 === n).length;
    if (k) items.push([`${label(r1, n)} 농구 게스트 모집 ${k}건 (${ymdK})`, `/r/${s1}/${s}/`, `${label(r1, n)} 농구 게스트 구함·픽업게임·교류전 모집 글 ${k}건`]);
  }
  const rss = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>훕게스트 — 수도권 농구 게스트 모아보기</title><link>${SITE}/</link><description>서울·경기·인천 농구 게스트 구함·픽업게임·교류전 모집 글을 지역·날짜·시간대별로 모아봐요</description><language>ko</language><lastBuildDate>${pub}</lastBuildDate>\n${items.map(([t, u, d]) => `<item><title>${esc(t)}</title><link>${SITE}${u}</link><guid isPermaLink="false">${SITE}${u}#${today}</guid><description>${esc(d)}</description><pubDate>${pub}</pubDate></item>`).join('\n')}\n</channel></rss>\n`;
  await writeFile(new URL('rss.xml', DOCS), rss);
  // 첫 화면에 글 목록 심기 (<!--ssr--> … <!--/ssr--> 사이만 교체)
  try {
    const idxUrl = new URL('index.html', DOCS);
    const idx = await readFile(idxUrl, 'utf8');
    const a = idx.indexOf('<!--ssr-->'), b = idx.indexOf('<!--/ssr-->');
    if (a > 0 && b > a) await writeFile(idxUrl, idx.slice(0, a + 10) + ssrList(live, today, gyms) + idx.slice(b));
  } catch {}
  // 마이페이지(/my/)는 첫 화면과 같은 코드를 씀 — 매번 복사(글 목록은 비우고 검색 노출 안 함)
  try {
    const { mkdir } = await import('node:fs/promises');
    const cur = await readFile(new URL('index.html', DOCS), 'utf8');
    const a = cur.indexOf('<!--ssr-->'), b = cur.indexOf('<!--/ssr-->');
    let my = a > 0 && b > a ? cur.slice(0, a + 10) + cur.slice(b) : cur;
    my = my.replace(/<title>[^<]*<\/title>/, '<title>마이페이지 · 훕게스트</title>').replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex">');
    await mkdir(new URL('my/', DOCS), { recursive: true });
    await writeFile(new URL('my/index.html', DOCS), my);
  } catch {}
  return out.length;
}
