// 침해대응 화면: 사고 등록, 신고·통지 기한, 대응 절차, 경과 기록, 취약점 연결, 결과 보고서.
(function (app) {
  'use strict';

  const { ui, dates } = app;
  const I = app.incident, A = app.assessment;
  const { $, esc, opts, say, store, badge, multiline } = ui;
  const view = { id: '' };
  const KIND = { '완료': 'ok', '해당 없음': '', '기한 지나 완료': 'warn', '기한 초과': 'bad', '남음': 'warn', '확인 필요': 'warn', '대응 중': 'warn', '종결': 'ok', '판단 전': 'warn', '사고 아님': '' };

  const list = () => store.state.incidents;
  const current = () => list().find(i => i.id === view.id) || list()[0] || null;
  const assetName = id => store.state.assets.find(a => a.id === id)?.name || '(삭제된 자산)';
  const update = (fn, message) => { const id = current().id; return store.commit(next => fn(next.incidents.find(i => i.id === id)), message); };

  const assetChecks = selected => store.state.assets.length
    ? `<div class="checks">${store.state.assets.map(a => `<label class="check"><input type="checkbox" name="assetIds" value="${esc(a.id)}" ${selected.includes(a.id) ? 'checked' : ''}> ${esc(a.name)}</label>`).join('')}</div>`
    : '<p class="muted">등록된 자산이 없습니다. [자산·주기] 화면에서 추가하면 진단 결과와 연결됩니다.</p>';
  const dutyChecks = chosen => `<div class="checks">${I.DUTIES.map(d => `<label class="check"><input type="checkbox" name="duty" value="${d.key}" ${chosen[d.key] ? 'checked' : ''}> ${esc(d.label)}${d.draft ? ' <small>검토 전 초안</small>' : ''}</label>`).join('')}</div>`;

  function newFormHtml() {
    const last = list()[0]?.duties || { fin: true }; // 기본값은 금융
    return `<form id="newIncident"><div class="grid">
        <label>사고명<input name="title" required maxlength="120" placeholder="예: 홈페이지 웹셸 업로드"></label>
        <label>사고 유형<select name="type">${opts(I.TYPES.map(t => [t, t]), I.TYPES[0])}</select></label>
        <label>탐지 시각 (KST)<input type="datetime-local" name="detectedAt" required value="${I.nowKst()}"></label>
        <label>사고로 판단한 시각 (KST)<input type="datetime-local" name="judgedAt"></label>
        <label>탐지 경로<input name="channel" maxlength="120" placeholder="예: 보안관제, 이용자 신고"></label>
        <label>대응 책임자<input name="lead" maxlength="80"></label></div>
      <p class="muted">탐지는 경보나 신고를 처음 받은 때, 판단은 침해사고가 맞다고 결정한 때입니다. 신고 기한은 판단한 때부터 셉니다. 아직 판단 전이면 비워 두세요.</p>
      <fieldset><legend>우리 기관에 해당하는 것 (신고 대상이 정해집니다)</legend>${dutyChecks(last)}</fieldset>
      <fieldset><legend>피해 자산</legend>${assetChecks([])}</fieldset>
      <button class="primary">사고 등록</button></form>`;
  }

  const dueHtml = n => (n.due ? `${esc(I.showTime(n.due))}<br><small>${n.hours ? `${n.hours}시간` : `${n.months}개월`} 이내${n.state === '판단 전' ? ', 탐지 시각 기준' : ''}</small>` : esc(n.word))
    + (n.early ? `<br><small>탐지 시각부터 세면 ${esc(I.showTime(n.early))}</small>` : '');
  const stateHtml = n => `${badge(n.state, KIND[n.state])}${n.auto ? `<br><small>${esc(n.auto)}</small>` : ''}${n.left !== null ? `<br><small>${I.leftText(n.left)}</small>` : ''}`;

  function noticesHtml(i) {
    const rows = I.noticesOf(i);
    if (!rows.length) return '<p class="muted">해당하는 신고·통지가 없습니다. 위에서 기관 구분과 개인정보 유출 여부를 확인하세요.</p>';
    return `<div class="scroll"><table id="noticeTable"><thead><tr><th>신고·통지</th><th>기한</th><th>상태</th><th>신고 일시</th><th>접수번호·문서</th><th>해당 없음 사유</th></tr></thead><tbody>${rows.map(n => `<tr data-notice="${n.id}">
      <td><strong>${esc(n.name)}</strong><br>${esc(n.to)}<br><small>${esc(n.basis)}</small>${n.draft ? ` ${badge('검토 전 초안')}` : ''}<details class="criteria"><summary>참고${n.clauses ? '·조문' : ''}</summary><p>${esc(n.tip)}</p>${ui.clauseHtml(n.clauses || [])}</details></td>
      <td>${dueHtml(n)}</td>
      <td class="notice-state">${stateHtml(n)}</td>
      <td><input type="datetime-local" aria-label="${esc(n.name)} 일시" data-field="at" value="${esc(n.saved.at)}"></td>
      <td><input aria-label="${esc(n.name)} 접수번호" data-field="ref" maxlength="200" value="${esc(n.saved.ref)}"></td>
      <td><input aria-label="${esc(n.name)} 해당 없음 사유" data-field="skip" maxlength="300" value="${esc(n.saved.skip)}"></td></tr>`).join('')}</tbody></table></div>`;
  }

  const orderHtml = i => { const w = I.orderWarning(i); return w ? `<div class="errors">${esc(w)}</div>` : ''; };
  const stepsHtml = i => `<div id="orderWarning">${orderHtml(i)}</div><div class="scroll"><table id="stepTable"><thead><tr><th>단계</th><th>할 일</th><th>완료 시각</th><th>담당자</th><th>내용·증적 (하지 않으면 사유)</th></tr></thead><tbody>${I.STEPS.map(s => {
    const r = { at: '', who: '', note: '', ...i.steps[s.id] };
    return `<tr data-step="${s.id}"><td>${esc(s.phase)}</td><td>${esc(s.name)}${s.tip ? `<br><small>${esc(s.tip)}</small>` : ''}<br><small>근거 ${esc(s.basis)}</small><details class="clause"><summary>다른 기준 (검토 전 초안)</summary><p>${esc(s.draft)}</p></details></td>
      <td><input type="datetime-local" aria-label="${esc(s.name)} 완료 일시" data-field="at" value="${esc(r.at)}"><button type="button" data-now="${s.id}">지금</button></td>
      <td><input aria-label="${esc(s.name)} 담당자" data-field="who" maxlength="80" value="${esc(r.who)}"></td>
      <td><textarea aria-label="${esc(s.name)} 내용" data-field="note" rows="2" maxlength="2000">${esc(r.note)}</textarea></td></tr>`;
  }).join('')}</tbody></table></div>`;

  function findingsHtml(i) {
    if (!i.assetIds.length) return '<p class="muted">피해 자산을 고르면 그 자산의 미조치 취약점이 나옵니다.</p>';
    const rows = I.openFindings(i, store.state);
    return (rows.length ? `<div class="scroll"><table id="causeTable"><thead><tr><th>원인</th><th>자산</th><th>취약점</th><th>발견 내용</th><th>조치 상태</th><th>진단</th></tr></thead><tbody>${rows.map(f => `<tr>
      <td><input type="checkbox" data-cause="${esc(f.id)}" aria-label="${esc(f.item.id)} 사고 원인" ${i.causes.includes(f.id) ? 'checked' : ''}></td><td>${esc(f.scopeName)}</td><td><strong>${esc(f.item.id)}</strong> ${esc(f.item.name)}</td>
      <td>${multiline(f.result.finding)}</td><td>${badge(f.stateName, ui.STATE_CLASS[f.stateName])}</td><td>${esc(f.assessment.title)}</td></tr>`).join('')}</tbody></table></div>`
      : '<p>피해 자산에 남아 있는 취약점이 없습니다. 진단한 적이 없는 자산일 수 있으니 진단 이력을 확인하세요.</p>')
      + '<button type="button" id="makeRetest">피해 자산 재점검 진단 만들기</button>';
  }

  const timelineHtml = i => `<form id="timelineForm" class="grid"><label>일시<input type="datetime-local" name="at" required value="${I.nowKst()}"></label><label>담당자<input name="who" maxlength="80"></label>
      <label class="grow">내용<input name="text" required maxlength="1000" placeholder="예: 웹 서버 접속 로그에서 웹셸 호출 확인"></label><label>증적<input name="evidence" maxlength="300" placeholder="파일명, 해시값, 보관 위치"></label><div><button class="primary">기록 추가</button></div></form>
      <div class="scroll"><table id="timeline"><thead><tr><th>일시</th><th>내용</th><th>담당자</th><th>증적</th><th></th></tr></thead><tbody>${i.timeline.slice().sort((a, b) => a.at.localeCompare(b.at)).map(t => `<tr><td>${esc(I.showTime(t.at))}</td><td>${esc(t.text)}</td><td>${esc(t.who)}</td><td>${esc(t.evidence)}</td><td><button type="button" class="danger" data-remove="${esc(t.id)}">삭제</button></td></tr>`).join('') || '<tr><td colspan="5">기록이 없습니다.</td></tr>'}</tbody></table></div>`;

  function reportHtml(i) {
    const causes = I.openFindings(i, store.state).filter(f => i.causes.includes(f.id));
    const time = v => esc(I.showTime(v));
    return `<h1>침해사고 대응 결과 보고서</h1><p class="muted">${esc(i.title)} · 작성일 ${dates.todayKst()} · ${esc(i.status)}</p>
      <h2>1. 사고 개요</h2><table class="kv"><tbody><tr><th>사고 유형</th><td>${esc(i.type)}</td></tr><tr><th>탐지 시각·경로</th><td>${time(i.detectedAt)} · ${esc(i.channel || '-')}</td></tr><tr><th>사고로 판단한 시각</th><td>${i.judgedAt ? time(i.judgedAt) : i.status === '사고 아님' ? '사고 아님' : '판단 전'}${i.judgeNote ? `<br>${multiline(i.judgeNote)}` : ''}</td></tr><tr><th>대응 책임자</th><td>${esc(i.lead || '-')}</td></tr>
        <tr><th>피해 자산</th><td>${i.assetIds.map(id => esc(assetName(id))).join(', ') || '-'}</td></tr><tr><th>개인정보 유출</th><td>${i.leak ? `있음 (${esc(i.leakCount || '인원 확인 중')}${i.leakCount ? '명' : ''}, ${[i.leakCredit && '개인신용정보', i.leakPersonal && '개인정보'].filter(Boolean).join('·') || '종류 확인 중'}, 안 때 ${time(i.leakKnownAt || i.judgedAt || i.detectedAt)})` : '확인되지 않음'}</td></tr><tr><th>피해 내용</th><td>${multiline(i.impact || '-')}</td></tr></tbody></table>
      <h2>2. 원인</h2><p>${multiline(i.causeText || '-')}</p>${causes.length ? `<ul>${causes.map(f => `<li>${esc(f.item.id)} ${esc(f.item.name)} (${esc(f.scopeName)}, ${esc(f.stateName)})</li>`).join('')}</ul>` : ''}
      <h2>3. 신고·통지</h2><table><thead><tr><th>구분</th><th>기관</th><th>기한</th><th>신고 일시</th><th>접수번호·문서</th><th>상태</th></tr></thead><tbody>${I.noticesOf(i).map(n => `<tr><td>${esc(n.name)}<br><small>${esc(n.basis)}</small></td><td>${esc(n.to)}</td><td>${n.due ? time(n.due) : esc(n.word)}</td><td>${time(n.saved.at)}</td><td>${esc(n.saved.ref || '-')}</td><td>${esc(n.state)}${n.saved.skip || n.auto ? `<br><small>${esc(n.saved.skip || n.auto)}</small>` : ''}</td></tr>`).join('') || '<tr><td colspan="6">해당 없음</td></tr>'}</tbody></table>
      <h2>4. 대응 경과</h2><table><thead><tr><th>일시</th><th>내용</th><th>담당자</th><th>증적</th></tr></thead><tbody>${[...i.timeline.map(t => ({ ...t })), ...I.STEPS.filter(s => i.steps[s.id]?.at).map(s => ({ at: i.steps[s.id].at, text: `[${s.phase}] ${s.name}`, who: i.steps[s.id].who || '', evidence: i.steps[s.id].note || '' }))].sort((a, b) => a.at.localeCompare(b.at)).map(t => `<tr><td>${time(t.at)}</td><td>${esc(t.text)}</td><td>${esc(t.who)}</td><td>${multiline(t.evidence)}</td></tr>`).join('') || '<tr><td colspan="4">기록 없음</td></tr>'}</tbody></table>
      <h2>5. 재발방지 대책</h2><p>${multiline(i.prevention || '-')}</p>
      <p class="muted">기관 제출용 공식 서식이 아닙니다. 신고할 때는 각 기관의 서식에 옮겨 적습니다.</p>`;
  }

  function tilesHtml(i) {
    const p = I.progress(i), n = I.noticesOf(i), late = n.filter(x => x.state === '기한 초과').length, wait = n.filter(x => ['남음', '확인 필요', '판단 전'].includes(x.state)).length;
    return `<div class="tile main"><span>대응 절차</span><strong>${p.done} / ${p.total}</strong><small>완료</small></div><div class="tile ${late ? 'bad' : ''}"><span>신고 기한 초과</span><strong id="lateNotices">${late}</strong><small>즉시 확인</small></div><div class="tile ${wait ? 'warn' : ''}"><span>신고 대기</span><strong id="waitNotices">${wait}</strong><small>기한 전·확인 필요</small></div>`;
  }

  function detailHtml(i) {
    return `<div class="no-print"><section class="card">
        <div class="head-row"><h2>${esc(i.title)} ${badge(i.status, KIND[i.status])}</h2><div class="actions"><button type="button" id="closeIncident">${i.status !== '대응 중' ? '다시 열기' : i.judgedAt ? '사고 종결' : '사고 아님으로 종결'}</button><button type="button" class="primary" id="printIncident">보고서 인쇄·PDF</button><button type="button" class="danger" id="deleteIncident">삭제</button></div></div>
        <div class="tiles" id="incidentTiles">${tilesHtml(i)}</div>
        <div id="closeErrors"></div>
        <form id="incidentForm"><div class="grid"><label>사고 유형<select name="type">${opts(I.TYPES.map(t => [t, t]), i.type)}</select></label><label>탐지 시각 (KST)<input type="datetime-local" name="detectedAt" required value="${esc(i.detectedAt)}"></label><label>사고로 판단한 시각 (KST)<input type="datetime-local" name="judgedAt" value="${esc(i.judgedAt)}"></label><label>탐지 경로<input name="channel" maxlength="120" value="${esc(i.channel)}"></label><label>대응 책임자<input name="lead" maxlength="80" value="${esc(i.lead)}"></label></div>
          <label>판단 근거<textarea name="judgeNote" rows="2" maxlength="2000" placeholder="누가 무엇을 보고 침해사고로(또는 사고가 아니라고) 판단했는지">${esc(i.judgeNote)}</textarea></label>
          <fieldset><legend>우리 기관에 해당하는 것</legend>${dutyChecks(i.duties)}</fieldset><fieldset><legend>피해 자산</legend>${assetChecks(i.assetIds)}</fieldset>
          <fieldset><legend>개인정보 유출</legend><label class="check"><input type="checkbox" name="leak" ${i.leak ? 'checked' : ''}> 유출이 확인됨</label>
            <div class="checks"><label class="check"><input type="checkbox" name="leakCredit" ${i.leakCredit ? 'checked' : ''}> 개인신용정보 포함</label><label class="check"><input type="checkbox" name="leakPersonal" ${i.leakPersonal ? 'checked' : ''}> 그 밖의 개인정보 포함</label></div><div class="grid"><label>유출을 안 때 (KST)<input type="datetime-local" name="leakKnownAt" value="${esc(i.leakKnownAt)}"></label><label>정보주체 수<input type="number" min="0" name="leakCount" value="${esc(i.leakCount)}"></label></div>
            <label class="check"><input type="checkbox" name="leakSensitive" ${i.leakSensitive ? 'checked' : ''}> 민감정보·고유식별정보 포함</label> <label class="check"><input type="checkbox" name="leakExternal" ${i.leakExternal ? 'checked' : ''}> 외부의 불법 접근</label></fieldset>
          <label>피해 내용<textarea name="impact" rows="2" maxlength="4000">${esc(i.impact)}</textarea></label><label>사고 원인<textarea name="causeText" rows="2" maxlength="4000">${esc(i.causeText)}</textarea></label><label>재발방지 대책<textarea name="prevention" rows="2" maxlength="4000">${esc(i.prevention)}</textarea></label>
          <button class="primary">사고 정보 저장</button></form></section>
      <section class="card"><h2>신고·통지</h2>${noticesHtml(i)}</section><section class="card"><h2>대응 절차</h2>${stepsHtml(i)}</section>
      <section class="card"><h2>경과 기록</h2><div id="timelineBox">${timelineHtml(i)}</div></section><section class="card"><h2>피해 자산의 미조치 취약점</h2>${findingsHtml(i)}</section></div>
      <article class="card report" id="incidentReport">${reportHtml(i)}</article>`;
  }

  function render() {
    const i = current(); if (i) view.id = i.id;
    $('tab-incident').innerHTML = `<section class="card no-print">${list().length ? `<label>사고 선택<select id="incidentSelect">${opts(list().map(x => [x.id, `${x.title} (${I.showTime(x.detectedAt)} 탐지) · ${x.status}`]), view.id)}</select></label>` : ''}
      <details id="newIncidentPanel" ${list().length ? '' : 'open'}><summary>새 사고 등록</summary>${newFormHtml()}</details></section>${i ? detailHtml(i) : ''}`;
    bind(i);
  }

  // 칸 하나를 저장할 때는 다른 칸에 쓰던 글이 지워지지 않도록 바뀌는 부분만 다시 그립니다.
  function refresh() {
    const i = current();
    $('incidentTiles').innerHTML = tilesHtml(i);
    $('incidentReport').innerHTML = reportHtml(i);
    $('orderWarning').innerHTML = orderHtml(i);
    for (const n of I.noticesOf(i)) { const cell = document.querySelector(`[data-notice="${n.id}"] .notice-state`); if (cell) cell.innerHTML = stateHtml(n); }
  }
  function redrawTimeline() { $('timelineBox').innerHTML = timelineHtml(current()); bindTimeline(); refresh(); }
  function bindTimeline() {
    $('timelineForm').onsubmit = e => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(e.target));
      if (!d.text.trim()) return;
      if (update(x => x.timeline.push({ id: ui.uid(), at: d.at, text: d.text.trim(), who: d.who.trim(), evidence: d.evidence.trim() }), '경과를 기록했습니다.')) redrawTimeline();
    };
    for (const b of document.querySelectorAll('[data-remove]')) b.onclick = () => { if (confirm('이 기록을 삭제할까요?') && update(x => { x.timeline = x.timeline.filter(t => t.id !== b.dataset.remove); }, '기록을 삭제했습니다.')) redrawTimeline(); };
  }

  const dutiesFrom = f => { const on = f.getAll('duty'); return Object.fromEntries(I.DUTIES.map(d => [d.key, on.includes(d.key)])); };

  function bind(i) {
    $('newIncident').onsubmit = e => {
      e.preventDefault();
      const f = new FormData(e.target), data = { ...Object.fromEntries(f), duties: dutiesFrom(f), assetIds: f.getAll('assetIds') };
      const error = I.newIncidentError(data); if (error) { say(error); return; }
      const made = I.build(data, ui.uid());
      if (store.commit(next => next.incidents.unshift(made), '사고를 등록했습니다. 신고 기한을 먼저 확인하세요.')) { view.id = made.id; render(); }
    };
    if (!i) return;
    $('incidentSelect').onchange = e => { view.id = e.target.value; render(); };
    $('incidentForm').onsubmit = e => {
      e.preventDefault();
      const f = new FormData(e.target), data = Object.fromEntries(f), text = k => String(data[k] || '').trim();
      const error = I.newIncidentError({ ...data, title: i.title }); if (error) { say(error); return; }
      if (data.leak && data.leakKnownAt && !I.isTime(data.leakKnownAt)) { say('유출을 안 때를 확인하세요.'); return; }
      if (update(x => Object.assign(x, { type: data.type, detectedAt: data.detectedAt, judgedAt: text('judgedAt'), judgeNote: text('judgeNote'), channel: text('channel'), lead: text('lead'), duties: dutiesFrom(f), assetIds: f.getAll('assetIds'),
        leak: Boolean(data.leak), leakCredit: Boolean(data.leakCredit), leakPersonal: Boolean(data.leakPersonal), leakKnownAt: text('leakKnownAt'), leakCount: text('leakCount'), leakSensitive: Boolean(data.leakSensitive), leakExternal: Boolean(data.leakExternal), impact: text('impact'), causeText: text('causeText'), prevention: text('prevention') }), '사고 정보를 저장했습니다.')) render();
    };
    const record = (id, key, blank) => { const t = $(id); if (t) t.addEventListener('change', e => {
      const row = e.target.closest('tr'), field = e.target.dataset.field; if (!field) return;
      const name = row.dataset[key === 'notices' ? 'notice' : 'step'];
      if (update(x => { x[key][name] = { ...blank, ...x[key][name], [field]: e.target.value.trim() }; }, '저장했습니다.')) refresh();
    }); };
    record('noticeTable', 'notices', { at: '', ref: '', skip: '' }); record('stepTable', 'steps', { at: '', who: '', note: '' });
    for (const b of document.querySelectorAll('[data-now]')) b.onclick = () => { const input = b.closest('td').querySelector('input'); input.value = I.nowKst(); input.dispatchEvent(new Event('change', { bubbles: true })); };
    bindTimeline();
    for (const c of document.querySelectorAll('[data-cause]')) c.onchange = () => { if (update(x => { x.causes = c.checked ? [...x.causes, c.dataset.cause] : x.causes.filter(k => k !== c.dataset.cause); }, '사고 원인을 저장했습니다.')) refresh(); };
    const retest = $('makeRetest');
    if (retest) retest.onclick = () => {
      const crit = store.state.criteria.at(-1), today = dates.todayKst();
      const a = A.buildAssessment({ title: `[사고 재점검] ${i.title}`, start: today, end: today }, crit, i.assetIds, ui.uid(), new Date().toISOString());
      if (store.commit(next => next.assessments.unshift(a), `재점검 진단을 만들었습니다. 적용 기준판은 ${app.criteria.label(crit)}입니다.`)) { ui.ctx.assessmentId = a.id; app.show('assess'); }
    };
    $('closeIncident').onclick = () => {
      if (i.status !== '대응 중') { if (update(x => { x.status = '대응 중'; }, '사고를 다시 열었습니다.')) render(); return; }
      const now = current(), errors = I.closeErrors(now);
      if (errors.length) { $('closeErrors').innerHTML = `<div class="errors"><strong>종결 전에 채울 내용</strong><ul>${errors.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`; say('종결에 필요한 기록이 남아 있습니다.'); return; }
      if (update(x => { x.status = now.judgedAt ? '종결' : '사고 아님'; }, now.judgedAt ? '사고를 종결했습니다.' : '사고가 아닌 것으로 종결했습니다.')) render();
    };
    $('printIncident').onclick = () => window.print();
    $('deleteIncident').onclick = () => { if (confirm(`'${i.title}' 사고 기록을 모두 삭제할까요? 되돌릴 수 없습니다.`) && store.commit(next => { next.incidents = next.incidents.filter(x => x.id !== i.id); }, '사고 기록을 삭제했습니다.')) { view.id = ''; render(); } };
  }

  ui.views.incident = { render };
})(window.SecurityChecklist);
