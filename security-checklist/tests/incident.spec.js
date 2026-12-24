const { test, expect } = require('@playwright/test');

const KEY = 'security-assessment-ko-v1';
const NOW = Date.parse('2026-03-02T00:30:00Z'); // KST 2026-03-02 09:30
const stored = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
const message = page => page.locator('#message');
const tab = (page, name) => page.getByRole('navigation').getByRole('button', { name, exact: true }).click();

async function open(page, now = NOW) {
  await page.clock.setFixedTime(new Date(now));
  await page.goto('/index.html');
}
async function addAsset(page, name) {
  await tab(page, '자산·주기');
  await page.locator('#newAsset').getByLabel('자산명').fill(name);
  await page.locator('#newAsset').getByRole('button', { name: '자산 추가' }).click();
}
async function addIncident(page, { title = '웹셸 업로드', at = '2026-03-01T10:00', duties = [], assets = [] } = {}) {
  await tab(page, '침해대응');
  const form = page.locator('#newIncident');
  await form.getByLabel('사고명').fill(title);
  await form.getByLabel('인지 일시').fill(at);
  for (const name of [...duties, ...assets]) await form.getByLabel(name).check();
  await form.getByRole('button', { name: '사고 등록' }).click();
  await expect(message(page)).toHaveText('사고를 등록했습니다. 신고 기한을 먼저 확인하세요.');
}
const notice = (page, id) => page.locator(`[data-notice=${id}]`);

test('신고 기한: 인지 후 24시간을 KST로 계산하고, 기관 구분에 맞는 신고만 보여 준다', async ({ page }) => {
  await open(page);
  await addIncident(page, { duties: ['정보통신서비스 제공자', '금융회사·전자금융업자'] });
  await expect(page.locator('#noticeTable tbody tr')).toHaveCount(3);
  await expect(notice(page, 'kisa')).toContainText('2026-03-02 10:00');
  await expect(notice(page, 'kisa').locator('.notice-state')).toHaveText('남음0시간 30분 남음');
  await notice(page, 'fsc').getByLabel('일시').fill('2026-03-02T09:00');
  await notice(page, 'fsc').getByLabel('일시').blur();
  await expect(notice(page, 'fsc').locator('.notice-state')).toHaveText('완료');

  await page.clock.setFixedTime(new Date(NOW + 31 * 60000));
  await page.reload();
  await tab(page, '침해대응');
  await expect(notice(page, 'kisa').locator('.notice-state')).toContainText('기한 초과');
  await expect(page.locator('#lateNotices')).toHaveText('2');
  await notice(page, 'kisa').getByLabel('일시').fill('2026-03-02T10:01');
  await notice(page, 'kisa').getByLabel('일시').blur();
  await expect(notice(page, 'kisa').locator('.notice-state')).toHaveText('기한 지나 완료');
});

test('개인정보 유출: 통지는 72시간, 신고는 1천명 이상 등 조건에 해당할 때만 나온다', async ({ page }) => {
  await open(page);
  await addIncident(page);
  const form = page.locator('#incidentForm');
  const save = () => form.getByRole('button', { name: '사고 정보 저장' }).click();
  await form.getByLabel('유출이 확인됨').check();
  await form.getByLabel('유출을 안 때').fill('2026-03-01T15:00');
  await form.getByLabel('정보주체 수').fill('999');
  await save();
  await expect(notice(page, 'subject')).toContainText('2026-03-04 15:00');
  await expect(notice(page, 'pipc')).toHaveCount(0);
  await form.getByLabel('정보주체 수').fill('1000');
  await save();
  await expect(notice(page, 'pipc')).toContainText('2026-03-04 15:00');
  await form.getByLabel('정보주체 수').fill('1');
  await form.getByLabel('외부의 불법 접근').check();
  await save();
  await expect(notice(page, 'pipc')).toHaveCount(1);
});

test('종결: 절차, 신고, 원인, 재발방지 기록이 없으면 막고, 다른 칸을 저장해도 쓰던 글이 남는다', async ({ page }) => {
  await open(page);
  await addIncident(page, { duties: ['주요정보통신기반시설 관리기관'] });
  await page.getByRole('button', { name: '사고 종결' }).click();
  await expect(page.locator('#closeErrors li')).toHaveCount(4);

  const form = page.locator('#incidentForm');
  await form.getByLabel('사고 원인').fill('파일 업로드 검증 누락');
  await form.getByLabel('재발방지 대책').fill('확장자 검증, 업로드 경로 실행 차단');
  for (const button of await page.locator('[data-now]').all()) await button.click();
  await notice(page, 'cii').getByLabel('해당 없음 사유').fill('기반시설 영향 없음');
  await notice(page, 'cii').getByLabel('해당 없음 사유').blur();
  await expect(form.getByLabel('사고 원인')).toHaveValue('파일 업로드 검증 누락');
  await form.getByRole('button', { name: '사고 정보 저장' }).click();
  await page.locator('#timelineForm').getByLabel('내용').fill('접속 로그에서 웹셸 호출 확인');
  await page.locator('#timelineForm').getByRole('button', { name: '기록 추가' }).click();
  await expect(page.locator('#timeline tbody')).toContainText('웹셸 호출 확인');
  await page.getByRole('button', { name: '사고 종결' }).click();
  await expect(message(page)).toHaveText('사고를 종결했습니다.');
  const report = page.locator('#incidentReport');
  for (const text of ['파일 업로드 검증 누락', '웹셸 호출 확인', '기반시설 영향 없음', '확장자 검증']) await expect(report).toContainText(text);
  expect((await stored(page)).incidents[0].status).toBe('종결');
});

test('취약점 연결: 피해 자산의 미조치 취약점을 원인으로 고르고 재점검 진단을 만든다', async ({ page }) => {
  await open(page);
  await addAsset(page, '홈페이지'); await addAsset(page, '다른 서버');
  await tab(page, '진단 평가');
  const form = page.locator('#newAssessment');
  await form.getByLabel('진단명').fill('상반기 진단');
  await form.getByLabel('홈페이지').check(); await form.getByLabel('다른 서버').check();
  await form.getByRole('button', { name: '진단 만들기' }).click();
  const row = page.locator('tr[data-item="WEB-SER-002"]');
  await row.getByText('점검 기준 보기').click();
  await expect(row).toContainText('ISMS-P 2.8.2 보안 요구사항 검토 및 시험');
  await expect(row).toContainText('제36조제1항');
  await row.getByLabel('판정').selectOption('fail');
  await row.getByLabel('발견 내용').fill('jsp 업로드 가능');
  await row.getByLabel('확인 방법').selectOption('모의해킹');
  await row.getByLabel('점검자').fill('담당자A'); await row.getByLabel('점검자').blur();

  await addIncident(page, { assets: ['홈페이지'] });
  await expect(page.locator('#causeTable tbody tr')).toHaveCount(1);
  await page.getByLabel('WEB-SER-002 사고 원인').check();
  await expect(page.locator('#incidentReport')).toContainText('WEB-SER-002 악성파일 업로드 (홈페이지');
  await page.getByRole('button', { name: '피해 자산 재점검 진단 만들기' }).click();
  await expect(page.locator('#assessDetail h2')).toHaveText('[사고 재점검] 웹셸 업로드');
  const state = await stored(page);
  expect(state.assessments).toHaveLength(2);
  const result = Object.values(state.assessments[1].results['WEB-SER-002'])[0];
  expect(result).toMatchObject({ verdict: 'fail', method: '모의해킹', checker: '담당자A' });
});

test('재점검: 조치 미흡이면 조치율에서 빠지고 확인자와 날짜가 있어야 저장된다', async ({ page }) => {
  await open(page);
  const check = extra => page.evaluate(x => {
    const A = window.SecurityChecklist.assessment;
    const action = { ...A.emptyAction(), status: '조치 완료', plan: '패치', doneAt: '2026-03-02', evidence: '변경 1', ...x };
    return { error: A.actionError(action, { start: '2026-03-01' }, '2026-03-05'), state: A.actionState(action, '2026-03-05'), rate: A.remediationSummary([{ action }], '2026-03-05').rate };
  }, extra);
  expect((await check({ retestResult: '조치 확인' })).error).toContain('재점검일과 확인자');
  expect((await check({ retestResult: '조치 확인', retestAt: '2026-03-01', retestBy: 'B' })).error).toContain('완료일부터');
  expect(await check({ retestResult: '조치 확인', retestAt: '2026-03-03', retestBy: 'B' })).toEqual({ error: '', state: '조치 완료', rate: 100 });
  expect(await check({ retestResult: '조치 미흡', retestAt: '2026-03-03', retestBy: 'B' })).toEqual({ error: '', state: '재조치 필요', rate: 0 });
});

test('이전 기록: 침해대응이 없던 때 저장한 내용도 그대로 열린다', async ({ page }) => {
  await open(page);
  await addAsset(page, '기존 자산');
  await page.evaluate(key => { const s = JSON.parse(localStorage.getItem(key)); delete s.incidents; s.assets = s.assets.map(({ id, name, type, homepage, note }) => ({ id, name, type, homepage, note })); localStorage.setItem(key, JSON.stringify(s)); }, KEY);
  await page.reload();
  await expect(message(page)).toHaveText('');
  await tab(page, '자산·주기');
  await expect(page.locator('#assetRows').getByLabel('자산명')).toHaveValue('기존 자산');
  await addIncident(page);
  expect((await stored(page)).incidents).toHaveLength(1);
});
