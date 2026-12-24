const { test, expect } = require('@playwright/test');
const fs = require('fs');

const KEY = 'security-assessment-ko-v1';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const stored = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
const message = page => page.locator('#message');

// 자산 두 개로 진단을 만들고 진단 평가 화면을 연 상태
async function setup(page) {
  await page.clock.setFixedTime(new Date('2026-03-02T00:30:00Z'));
  await page.goto('/index.html');
  await page.evaluate(key => {
    const app = window.SecurityChecklist, s = app.schema.fresh();
    s.assets = ['홈페이지', '뱅킹'].map((name, n) => ({ id: 'a' + n, name, type: '웹 서비스', homepage: false, note: '' }));
    s.assessments = [app.assessment.buildAssessment({ title: '상반기 진단', start: '2026-03-02', end: '2026-03-02' }, s.criteria[0], ['a0', 'a1'], 'as1', '')];
    localStorage.setItem(key, JSON.stringify(s));
  }, KEY);
  await page.reload();
  await page.locator('#mergePanel > summary').click();
}
async function sheet(page, scope) {
  await page.locator('#sheetScope').selectOption(scope);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '점검표 내려받기' }).click()]);
  return { name: file.suggestedFilename(), buffer: fs.readFileSync(await file.path()) };
}
// 점검표의 칸을 채웁니다: { 'WEB-SER-001': ['취약', '내용', '증적', '확인 방법', '점검자'] }
async function fill(page, buffer, rows) {
  const b64 = await page.evaluate(async ([input, values]) => {
    const app = window.SecurityChecklist, wb = await app.xlsx.readWorkbook(Uint8Array.from(atob(input), c => c.charCodeAt(0)).buffer);
    const s = wb.sheets[0], at = s.rows[0].indexOf('판정'), id = s.rows[0].indexOf('항목ID');
    for (const r of s.rows.slice(1)) if (values[r[id]]) values[r[id]].forEach((v, n) => { r[at + n] = v; });
    let out = ''; for (const b of new Uint8Array(await app.xlsx.writeWorkbook(wb.sheets).arrayBuffer())) out += String.fromCharCode(b);
    return btoa(out);
  }, [buffer.toString('base64'), rows]);
  return Buffer.from(b64, 'base64');
}
async function book(page, sheets) {
  const b64 = await page.evaluate(async s => { let out = ''; for (const b of new Uint8Array(await window.SecurityChecklist.xlsx.writeWorkbook(s).arrayBuffer())) out += String.fromCharCode(b); return btoa(out); }, sheets);
  return Buffer.from(b64, 'base64');
}
const load = (page, ...files) => page.locator('#mergeFiles').setInputFiles(files.map(([name, buffer]) => ({ name, mimeType: XLSX, buffer })));
const counts = page => page.locator('#mergePlan > p').first().innerText();

test('합치기: 두 사람이 채운 파일을 합치고, 다르게 적은 칸은 고른 내용으로 넣고, 되돌릴 수 있다', async ({ page }) => {
  await setup(page);
  const blank = await sheet(page, 'a0');
  expect(blank.name).toBe('점검표_상반기 진단_홈페이지_2026-03-02.xlsx');
  const a = await fill(page, blank.buffer, { 'WEB-SER-001': ['취약', '검색창에서 확인', 'A-01', '모의해킹', '가'], 'WEB-SER-002': ['양호', '', '', '수동점검', '가'] });
  const b = await fill(page, blank.buffer, { 'WEB-SER-002': ['취약', 'jsp 업로드됨', 'B-01', '모의해킹', '나'], 'WEB-SER-003': ['해당 없음', '로그인 없음', '', '', '나'] });
  await load(page, ['가.xlsx', a], ['나.xlsx', b]);
  expect(await counts(page)).toBe('새로 채울 칸 2 · 고칠 칸 0 · 서로 다른 칸 1 · 이미 같은 칸 0');
  expect((await stored(page)).assessments[0].results).toEqual({}); // 확인 전에는 바뀌지 않음
  await page.locator('[data-conflict="0"]').selectOption({ label: '나.xlsx (취약)' });
  await page.getByRole('button', { name: '합치기', exact: true }).click();
  await expect(message(page)).toHaveText('합쳤습니다. 새로 2칸, 고침 0칸, 골라 넣음 1칸.');
  let as = (await stored(page)).assessments[0];
  expect(as.results['WEB-SER-002'].a0).toEqual({ verdict: 'fail', finding: 'jsp 업로드됨', evidence: 'B-01', method: '모의해킹', checker: '나' });
  expect(as.results['WEB-SER-003'].a0.verdict).toBe('na');
  expect(as.merges).toEqual([{ at: '2026-03-02T09:30', files: ['가.xlsx', '나.xlsx'], added: 2, updated: 0, chosen: 1, left: 0 }]);
  await expect(page.locator('#findingCount')).toHaveText('2');
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: '방금 합치기 되돌리기' }).click();
  as = (await stored(page)).assessments[0];
  expect([as.results, as.merges]).toEqual([{}, []]);
});

test('확인값: 고치지 않은 줄은 건너뛰고, 내려받은 뒤 도구에서 바뀐 칸은 덮어쓰지 않고 묻는다', async ({ page }) => {
  await setup(page);
  for (const id of ['WEB-SER-001', 'WEB-SER-002', 'WEB-SER-003']) { await page.getByLabel(`${id} 판정`).selectOption('pass'); await expect(message(page)).toHaveText(`${id} 저장됨`); }
  const old = await sheet(page, 'a0');
  const edited = await fill(page, old.buffer, { 'WEB-SER-001': ['취약', '다시 보니 취약'], 'WEB-SER-002': ['취약', '업로드됨'] });
  await page.getByLabel('WEB-SER-002 판정').selectOption('na'); // 파일을 나눠 준 뒤 도구에서 고침
  await expect(message(page)).toHaveText('WEB-SER-002 저장됨');
  await load(page, ['다.xlsx', edited]);
  expect(await counts(page)).toBe('새로 채울 칸 0 · 고칠 칸 1 · 서로 다른 칸 1 · 이미 같은 칸 0');
  await page.getByRole('button', { name: '합치기', exact: true }).click();
  await expect(message(page)).toHaveText('합쳤습니다. 새로 0칸, 고침 1칸, 골라 넣음 0칸. 고르지 않은 1칸은 그대로 두었습니다.');
  const r = (await stored(page)).assessments[0].results;
  expect([r['WEB-SER-001'].a0.verdict, r['WEB-SER-002'].a0.verdict, r['WEB-SER-003'].a0.verdict]).toEqual(['fail', 'na', 'pass']);
});

test('미리보기 뒤 수정: 합치기 전에 화면에서 고친 칸은 덮어쓰지 않고 다시 확인한다', async ({ page }) => {
  await setup(page);
  const file = await fill(page, (await sheet(page, 'a0')).buffer, { 'WEB-SER-001': ['취약', '파일 내용'] });
  await load(page, ['가.xlsx', file]);
  expect(await counts(page)).toBe('새로 채울 칸 1 · 고칠 칸 0 · 서로 다른 칸 0 · 이미 같은 칸 0');
  await page.getByLabel('WEB-SER-001 판정').selectOption('pass');
  await expect(message(page)).toHaveText('WEB-SER-001 저장됨');
  await page.getByRole('button', { name: '합치기', exact: true }).click();
  await expect(message(page)).toContainText('다시 계산했습니다');
  expect(await counts(page)).toBe('새로 채울 칸 0 · 고칠 칸 0 · 서로 다른 칸 1 · 이미 같은 칸 0');
  expect((await stored(page)).assessments[0].results['WEB-SER-001'].a0.verdict).toBe('pass');
});

test('직접 만든 엑셀: 열 이름과 시트 구성이 달라도 읽고, 읽지 못한 줄은 이유를 알려 준다', async ({ page }) => {
  await setup(page);
  const mine = await book(page, [
    { name: '홈페이지', rows: [['1분기 점검'], ['점검 결과', '항목 코드', '취약 내용', '담당자'], ['취약 (○)', 'WEB-SER-001', '인젝션', '라'], ['O', 'WEB-SER-002', '', '라'], ['', 'WEB-SER-003', '확인 필요', '라'], ['양호', 'WEB-XXX', '', '라'], ['', 'WEB-SER-004', '', '']] },
    { name: '모음', rows: [['대상', '항목ID', '판정'], ['뱅킹', 'WEB-SER-001', '부분조치'], ['없는 서버', 'WEB-SER-001', '양호']] }
  ]);
  await load(page, ['직접.xlsx', mine]);
  expect(await counts(page)).toBe('새로 채울 칸 2 · 고칠 칸 0 · 서로 다른 칸 0 · 이미 같은 칸 0');
  const errors = page.locator('#mergePlan li li');
  await expect(errors).toHaveCount(4);
  for (const text of ["홈페이지 4행 WEB-SER-002: 판정 'O'은(는) 뜻이 갈려", '홈페이지 5행 WEB-SER-003: 내용은 있는데 판정이', '홈페이지 6행 WEB-XXX: 이 대상에서', "모음 3행 WEB-SER-001: 대상 '없는 서버'"]) await expect(errors.filter({ hasText: text })).toHaveCount(1);
  await page.getByRole('button', { name: '합치기', exact: true }).click();
  const r = (await stored(page)).assessments[0].results['WEB-SER-001'];
  expect([r.a0.verdict, r.a1.verdict]).toEqual(['fail', 'partial']);
});

test('잘못된 파일: 다른 진단의 점검표와 읽을 수 없는 파일은 합치지 않는다', async ({ page }) => {
  await setup(page);
  const other = await book(page, [{ name: '점검결과', rows: [['대상', '항목ID', '판정'], ['홈페이지', 'WEB-SER-001', '양호']] }, { name: '진단정보', rows: [['항목', '값'], ['진단ID', 'as9'], ['진단명', '작년 진단']] }]);
  await load(page, ['작년.xlsx', other], ['잠김.xlsx', Buffer.from('DRM 으로 잠긴 파일')]);
  await expect(page.locator('#mergePlan')).toContainText('다른 진단의 점검표입니다: 작년 진단');
  await expect(page.locator('#mergePlan')).toContainText('문서보안(DRM)을 해제');
  await expect(page.getByRole('button', { name: '합치기', exact: true })).toBeDisabled();
});
