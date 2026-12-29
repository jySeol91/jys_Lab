// 악성코드 분석 화면: 보고서마다 공격 흐름, 차단 목록, 대응 방안을 카드 한 장으로 보여 줍니다.
(function (app) {
  'use strict';

  const { ui } = app;
  const A = app.analysis;
  const { $, esc, opts, say, store, badge } = ui;
  const NEW = 'new';
  let editing = ''; // 쓰고 있는 양식: 보고서 id 또는 NEW

  const list = () => store.state.analyses;
  const update = (id, fn, message) => store.commit(next => fn(next.analyses.find(a => a.id === id)), message);

  const tilesHtml = () => {
    const total = list().reduce((n, a) => n + a.iocs.length, 0), left = list().reduce((n, a) => n + A.left(a), 0);
    return `<div class="tile main"><span>분석 보고서</span><strong>${list().length}</strong><small>건</small></div><div class="tile"><span>차단 대상</span><strong>${total}</strong><small>주소·파일</small></div><div class="tile ${left ? 'warn' : ''}"><span>차단 전</span><strong id="blocksLeft">${left}</strong><small>차단하면 체크</small></div>`;
  };

  const blockHtml = (x, n) => `<li class="${x.at ? 'done' : ''}"><label class="check"><input type="checkbox" data-block="${n}" aria-label="${esc(x.value)} 차단" ${x.at ? 'checked' : ''}><span><code>${esc(x.value)}</code>${x.desc ? `<br><small>${esc(x.desc)}</small>` : ''}</span></label>${x.at
    ? `<div class="block-note"><small>${esc(app.incident.showTime(x.at))} 차단</small><input data-note="${n}" aria-label="${esc(x.value)} 차단한 곳" maxlength="200" placeholder="차단한 곳" value="${esc(x.note)}"></div>` : ''}</li>`;

  const cardHtml = a => (editing === a.id ? formHtml(a) : `<div class="head-row"><h2>${badge(a.type, 'info')} ${esc(a.title)}</h2>
        <div class="actions">${/^https?:\/\//i.test(a.source) ? `<a href="${esc(a.source)}" target="_blank" rel="noopener noreferrer">원문 보고서</a>` : a.source ? `<span class="muted">원문 ${esc(a.source)}</span>` : ''}<button type="button" class="no-print" data-edit>수정</button><button type="button" class="danger no-print" data-delete>삭제</button></div></div>
      <ol class="flow">${a.flow.map((s, n) => `<li${n && n === a.flow.length - 1 ? ' class="end"' : ''}>${esc(s)}</li>`).join('')}</ol>
      <div class="two"><div><h3>차단 목록 <small>${a.iocs.length - A.left(a)} / ${a.iocs.length} 차단</small></h3><ul class="blocks">${a.iocs.map(blockHtml).join('') || '<li class="muted">차단할 대상이 없습니다.</li>'}</ul></div>
        <div><h3>대응 방안</h3><ul class="advice">${a.actions.map(x => `<li>${esc(x)}</li>`).join('') || '<li class="muted">적은 내용이 없습니다.</li>'}</ul></div></div>`);

  function formHtml(a) {
    const area = (name, label, value, hint) => `<label>${label}<textarea name="${name}" rows="5" maxlength="8000" placeholder="${hint}">${esc(value)}</textarea></label>`;
    return `<form data-form="${esc(a?.id || NEW)}"><h2>${a ? '보고서 수정' : '보고서 추가'}</h2>
      <div class="grid"><label>제목<input name="title" required maxlength="120" value="${esc(a?.title)}"></label><label>유형<select name="type">${opts(A.TYPES.map(t => [t, t]), a?.type || A.TYPES[0])}</select></label><label>원문 보고서 (주소나 문서번호)<input name="source" maxlength="500" value="${esc(a?.source)}"></label></div>
      <p class="muted">아래 칸은 한 줄에 하나씩 적습니다. 웹 주소는 접속되지 않도록 hxxp, [.] 표기로 바꿔 저장합니다.</p>
      <div class="grid">${area('flow', '공격 흐름', a?.flow.join('\n'), '첨부파일 실행')}${area('iocs', '차단 목록 (값 | 설명)', a?.iocs.map(A.iocLine).join('\n'), 'evil[.]example | 가짜 로그인')}${area('actions', '대응 방안', a?.actions.join('\n'), '첨부파일을 샌드박스에서 검사한다.')}</div>
      <div class="actions"><button class="primary">저장</button><button type="button" data-cancel>취소</button></div></form>`;
  }

  function render() {
    const root = $('tab-analysis');
    root.innerHTML = `<section class="card"><div class="head-row"><h2>악성코드 분석</h2><div class="actions no-print"><button type="button" id="printAnalysis">인쇄·PDF</button><button type="button" class="primary" id="addAnalysis">보고서 추가</button></div></div>
        <p class="muted">분석 보고서에서 확인한 공격 흐름과 차단할 대상을 모아 봅니다.</p><div class="tiles" id="analysisTiles">${tilesHtml()}</div></section>
      <section class="card no-print" id="newAnalysis" ${editing === NEW ? '' : 'hidden'}>${editing === NEW ? formHtml() : ''}</section>
      ${list().map(a => `<article class="card analysis" data-id="${esc(a.id)}">${cardHtml(a)}</article>`).join('')}`;
    const idOf = el => el.closest('[data-id]')?.dataset.id, find = id => list().find(a => a.id === id);
    // 다른 카드에서 쓰던 글이 지워지지 않도록 바뀐 카드만 다시 그립니다.
    const redraw = id => { root.querySelector(`[data-id="${CSS.escape(id)}"]`).innerHTML = cardHtml(find(id)); $('analysisTiles').innerHTML = tilesHtml(); };

    $('printAnalysis').onclick = () => window.print();
    $('addAnalysis').onclick = () => { editing = NEW; render(); $('newAnalysis').querySelector('[name=title]').focus(); };
    root.onchange = e => {
      const { block, note } = e.target.dataset, id = idOf(e.target);
      if (block !== undefined && update(id, a => { a.iocs[block].at = e.target.checked ? app.incident.nowKst() : ''; }, e.target.checked ? '차단한 것으로 기록했습니다.' : '차단 전으로 되돌렸습니다.')) redraw(id);
      if (note !== undefined) update(id, a => { a.iocs[note].note = e.target.value.trim(); }, '저장했습니다.');
    };
    root.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.edit !== undefined) { editing = idOf(b); render(); }
      if (b.dataset.cancel !== undefined) { editing = ''; render(); }
      if (b.dataset.delete !== undefined) {
        const a = find(idOf(b));
        if (confirm(`'${a.title}' 보고서를 목록에서 삭제할까요? 원문은 지워지지 않습니다.`) && store.commit(next => { next.analyses = next.analyses.filter(x => x.id !== a.id); }, '보고서를 삭제했습니다.')) render();
      }
    };
    root.onsubmit = e => {
      e.preventDefault();
      const old = find(e.target.dataset.form), made = A.fromForm(Object.fromEntries(new FormData(e.target)), old, ui.uid());
      if (!made.title) { say('제목을 입력하세요.'); return; }
      if (store.commit(next => { if (old) next.analyses = next.analyses.map(x => (x.id === old.id ? made : x)); else next.analyses.unshift(made); }, old ? '보고서를 수정했습니다.' : '보고서를 추가했습니다.')) { editing = ''; render(); }
    };
  }

  ui.views.analysis = { render };
})(window.SecurityChecklist);
