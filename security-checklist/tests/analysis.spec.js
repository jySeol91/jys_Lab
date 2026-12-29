const { test, expect } = require('@playwright/test');

const KEY = 'security-assessment-ko-v1';
const stored = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
const message = page => page.locator('#message');
const tab = (page, name) => page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
const card = (page, text) => page.locator('.analysis').filter({ hasText: text });

async function open(page) {
  await page.clock.setFixedTime(new Date('2026-03-02T00:30:00Z')); // KST 2026-03-02 09:30
  await page.goto('/index.html');
  await tab(page, '악성코드 분석');
}

test('기본 보고서 3건: 공격 흐름, 차단 목록, 원문 링크가 바로 보이고 가상 값이 없다', async ({ page }) => {
  await open(page);
  await expect(page.locator('.analysis')).toHaveCount(3);
  await expect(page.locator('.analysis .flow')).toHaveCount(3);
  await expect(page.locator('#blocksLeft')).toHaveText('8');
  await expect(page.locator('#tab-analysis')).not.toContainText('가상');
  for (const file of ['EX_Malware_Analysis_Report_1.md', 'EX_Malware_Analysis_Report_2.md', 'MSV_Malware_Analysis_Report.md']) await expect(page.locator(`.analysis a[href$="/${file}"]`)).toHaveCount(1);
});

test('차단 기록: 체크하면 시각과 차단한 곳이 남고, 풀면 차단 전으로 돌아간다', async ({ page }) => {
  await open(page);
  const cloudflare = card(page, 'Cloudflare');
  await cloudflare.getByLabel('buetlmann[.]com 차단', { exact: true }).check();
  await expect(message(page)).toHaveText('차단한 것으로 기록했습니다.');
  await expect(cloudflare).toContainText('1 / 4 차단');
  await expect(cloudflare).toContainText('2026-03-02 09:30 차단');
  await expect(page.locator('#blocksLeft')).toHaveText('7');
  await cloudflare.getByLabel('buetlmann[.]com 차단한 곳').fill('방화벽');
  await cloudflare.getByLabel('buetlmann[.]com 차단한 곳').blur();
  await page.reload();
  await tab(page, '악성코드 분석');
  await expect(card(page, 'Cloudflare').getByLabel('buetlmann[.]com 차단한 곳')).toHaveValue('방화벽');
  await card(page, 'Cloudflare').getByLabel('buetlmann[.]com 차단', { exact: true }).uncheck();
  await expect(page.locator('#blocksLeft')).toHaveText('8');
});

test('보고서 추가·수정·삭제: 주소는 접속되지 않게 바꾸고, 고쳐도 차단 기록이 남는다', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: '보고서 추가' }).click();
  const form = page.locator('#newAnalysis form');
  await form.getByLabel('제목').fill('<b>새</b> 보고서');
  await form.getByLabel('원문 보고서').fill('javascript:alert(1)');
  await form.getByLabel('공격 흐름').fill('메일 수신\n\n비밀번호 탈취');
  await form.getByLabel('차단 목록').fill('https://a.example.com/x.js?v=1.2 | 스크립트\nevil.dll\nevil.dll | 중복');
  await form.getByLabel('대응 방안').fill('첨부파일을 검사한다.');
  await form.getByRole('button', { name: '저장' }).click();
  await expect(message(page)).toHaveText('보고서를 추가했습니다.');
  const made = page.locator('.analysis').first();
  await expect(made.locator('h2')).toContainText('<b>새</b> 보고서');
  await expect(made.locator('a')).toHaveCount(0);
  await expect(made.locator('.flow li')).toHaveText(['메일 수신', '비밀번호 탈취']);
  await expect(made.locator('.blocks code')).toHaveText(['hxxps://a[.]example[.]com/x.js?v=1.2', 'evil.dll']);

  await made.getByLabel('evil.dll 차단', { exact: true }).check();
  await made.getByRole('button', { name: '수정' }).click();
  await expect(made.getByLabel('차단 목록')).toHaveValue('hxxps://a[.]example[.]com/x.js?v=1.2 | 스크립트\nevil.dll');
  await made.getByLabel('차단 목록').fill('evil.dll | 악성 DLL\nnew.exe');
  await made.getByRole('button', { name: '저장' }).click();
  await expect(made).toContainText('1 / 2 차단');
  expect((await stored(page)).analyses[0].iocs.map(x => [x.value, x.desc, x.at])).toEqual([['evil.dll', '악성 DLL', '2026-03-02T09:30'], ['new.exe', '', '']]);

  page.on('dialog', d => d.accept());
  while (await page.locator('.analysis').count()) await page.locator('.analysis').first().getByRole('button', { name: '삭제' }).click();
  await page.reload();
  await tab(page, '악성코드 분석');
  await expect(page.locator('.analysis')).toHaveCount(0);
});

test('이전 기록: 악성코드 분석이 없던 때의 기록도 열리고 다른 기록은 그대로다', async ({ page }) => {
  await open(page);
  await tab(page, '자산·주기');
  await page.locator('#newAsset').getByLabel('자산명').fill('기존 자산');
  await page.locator('#newAsset').getByRole('button', { name: '자산 추가' }).click();
  await page.evaluate(key => { const s = JSON.parse(localStorage.getItem(key)); delete s.analyses; localStorage.setItem(key, JSON.stringify(s)); }, KEY);
  await page.reload();
  await expect(message(page)).toHaveText('');
  await tab(page, '악성코드 분석');
  await expect(page.locator('.analysis')).toHaveCount(3);
  await tab(page, '자산·주기');
  await expect(page.locator('#assetRows').getByLabel('자산명')).toHaveValue('기존 자산');
});
