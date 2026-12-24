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
async function addIncident(page, { title = '웹셸 업로드', at = '2026-03-01T10:00', judged = at, duties = [], assets = [] } = {}) {
  await tab(page, '침해대응');
  const form = page.locator('#newIncident');
  await form.getByLabel('사고명').fill(title);
  await form.getByLabel('탐지 시각').fill(at);
  if (judged) await form.getByLabel('사고로 판단한 시각').fill(judged);
  for (const box of await form.locator('[name=duty]').all()) await box.uncheck();
  for (const name of [...duties, ...assets]) await form.getByLabel(name).check();
  await form.getByRole('button', { name: '사고 등록' }).click();
  await expect(message(page)).toHaveText('사고를 등록했습니다. 신고 기한을 먼저 확인하세요.');
}
const notice = (page, id) => page.locator(`[data-notice=${id}]`);

test('신고 기한: 사고로 판단한 때부터 24시간을 KST로 세고, 탐지 시각 기준 기한도 함께 보여 준다', async ({ page }) => {
  await open(page);
  await addIncident(page, { at: '2026-03-01T08:00', judged: '2026-03-01T10:00', duties: ['정보통신서비스 제공자', '금융회사·전자금융업자'] });
  await expect(page.locator('#noticeTable tbody tr')).toHaveCount(5);
  await expect(notice(page, 'fsc')).toContainText('2026-03-02 10:00');
  await expect(notice(page, 'fsc')).toContainText('탐지 시각부터 세면 2026-03-02 08:00');
  await expect(notice(page, 'fsc').locator('.notice-state')).toHaveText('남음0시간 30분 남음');
  await expect(notice(page, 'fssMid')).toContainText('2026-05-01 23:59');
  await expect(notice(page, 'fsc')).not.toContainText('검토 전 초안');
  await expect(notice(page, 'kisa')).toContainText('검토 전 초안');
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
  // 2개월 안에 종결보고를 하면 중간보고는 생략할 수 있음
  await notice(page, 'fssFinal').getByLabel('일시').fill('2026-03-02T10:00');
  await notice(page, 'fssFinal').getByLabel('일시').blur();
  await expect(notice(page, 'fssMid').locator('.notice-state')).toContainText('해당 없음');
});

test('판단 전: 탐지 시각 기준 기한을 미리 보여 주고, 사고가 아니면 이유를 적어 종결한다', async ({ page }) => {
  await open(page);
  await addIncident(page, { title: '로그인 실패 급증', at: '2026-03-02T08:00', judged: '', duties: ['금융회사·전자금융업자'] });
  await expect(notice(page, 'fsc')).toContainText('2026-03-03 08:00');
  await expect(notice(page, 'fsc')).toContainText('탐지 시각 기준');
  await expect(notice(page, 'fsc').locator('.notice-state')).toContainText('판단 전');
  const form = page.locator('#incidentForm'), save = form.getByRole('button', { name: '사고 정보 저장' });
  await form.getByLabel('사고로 판단한 시각').fill('2026-03-02T07:59');
  await save.click();
  await expect(message(page)).toHaveText('사고로 판단한 시각은 탐지 시각보다 빠를 수 없습니다.');
  await form.getByLabel('사고로 판단한 시각').fill('');
  await page.getByRole('button', { name: '사고 아님으로 종결' }).click();
  await expect(page.locator('#closeErrors')).toContainText('사고가 아니라고 본 이유');
  await form.getByLabel('판단 근거').fill('배치 계정의 비밀번호 만료로 확인');
  await save.click();
  await page.getByRole('button', { name: '사고 아님으로 종결' }).click();
  await expect(message(page)).toHaveText('사고가 아닌 것으로 종결했습니다.');
  await expect(page.locator('#noticeTable')).toHaveCount(0);
});

test('절차 순서: 메모리 확보가 악성프로그램 정지보다 앞이고, 거꾸로 적으면 알린다', async ({ page }) => {
  await open(page);
  await addIncident(page);
  const ids = await page.locator('#stepTable tr[data-step]').evaluateAll(rows => rows.map(r => r.dataset.step));
  expect(ids.indexOf('memory')).toBeLessThan(ids.indexOf('stop'));
  const at = async (id, value) => { const input = page.locator(`[data-step=${id}] [data-field=at]`); await input.fill(value); await input.blur(); };
  await at('stop', '2026-03-01T11:00');
  await expect(page.locator('#orderWarning')).toContainText('메모리 확보 기록이 없습니다');
  await at('memory', '2026-03-01T11:30');
  await expect(page.locator('#orderWarning')).toContainText('확보하기 전에 악성프로그램을 정지');
  await at('memory', '2026-03-01T10:40');
  await expect(page.locator('#orderWarning')).toBeEmpty();
});

test('개인신용정보 누설: 통지는 늘, 신고는 1만명 이상일 때 나온다', async ({ page }) => {
  await open(page);
  await addIncident(page);
  const form = page.locator('#incidentForm');
  await form.getByLabel('유출이 확인됨').check();
  await form.getByLabel('개인신용정보 포함').check();
  await form.getByLabel('그 밖의 개인정보 포함').uncheck();
  for (const [n, rows] of [['9999', 0], ['10000', 1]]) {
    await form.getByLabel('정보주체 수').fill(n);
    await form.getByRole('button', { name: '사고 정보 저장' }).click();
    await expect(notice(page, 'creditSubject')).toContainText('지체 없이');
    await expect(notice(page, 'creditReport')).toHaveCount(rows);
    await expect(notice(page, 'pipc')).toHaveCount(0);
  }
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
  await row.getByText('점검 기준·근거 보기').click();
  await expect(row).toContainText('직접 전자금융감독규정 제17조제4호');
  await expect(row).toContainText('위ㆍ변조를 방지하기 위한 보안조치');
  await expect(row).toContainText('다른 기준 (검토 전 초안)');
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

test('금융 심의·보고: 결과 제출 기한은 진단 종료일부터 30일이다', async ({ page }) => {
  await open(page);
  const states = await page.evaluate(() => {
    const A = window.SecurityChecklist.assessment, fsc = (a, today) => { const f = A.filingOf(a, today).find(x => x.key === 'fsc'); return [f.due, f.state]; };
    const a = { end: '2026-01-31' };
    return [fsc(a, '2026-03-02'), fsc(a, '2026-03-03'), fsc({ ...a, filing: { fscAt: '2026-03-02' } }, '2026-03-05'), fsc({ ...a, filing: { fscAt: '2026-03-03' } }, '2026-03-05')];
  });
  expect(states).toEqual([['2026-03-02', '0일 남음'], ['2026-03-02', '기한 초과'], ['2026-03-02', '완료'], ['2026-03-02', '기한 지나 완료']]);
});

test('이전 기록: 침해대응이 없던 때와 시각을 하나만 적던 때의 기록도 그대로 열린다', async ({ page }) => {
  await open(page);
  await addAsset(page, '기존 자산');
  await page.evaluate(key => { const s = JSON.parse(localStorage.getItem(key)); delete s.incidents; s.assets = s.assets.map(({ id, name, type, homepage, note }) => ({ id, name, type, homepage, note })); localStorage.setItem(key, JSON.stringify(s)); }, KEY);
  await page.reload();
  await expect(message(page)).toHaveText('');
  await tab(page, '자산·주기');
  await expect(page.locator('#assetRows').getByLabel('자산명')).toHaveValue('기존 자산');
  await addIncident(page, { duties: ['금융회사·전자금융업자'] });
  await page.evaluate(key => {
    const s = JSON.parse(localStorage.getItem(key)), i = s.incidents[0];
    for (const k of ['judgedAt', 'judgeNote', 'leakCredit', 'leakPersonal']) delete i[k];
    i.steps = { isolate: { at: '2026-03-01T10:20', who: 'A', note: '' }, preserve: { at: '2026-03-01T10:50', who: 'B', note: '' } };
    localStorage.setItem(key, JSON.stringify(s));
  }, KEY);
  await page.reload();
  await expect(message(page)).toHaveText('');
  await tab(page, '침해대응');
  await expect(page.locator('#incidentForm').getByLabel('사고로 판단한 시각')).toHaveValue('2026-03-01T10:00');
  await expect(notice(page, 'fsc')).toContainText('2026-03-02 10:00');
  await expect(page.locator('[data-step=memory] [data-field=at]')).toHaveValue('2026-03-01T10:50');
  await expect(page.locator('#orderWarning')).toBeEmpty();
});
