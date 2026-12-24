// 진단 평가 화면의 [엑셀로 나눠 점검] 칸: 점검표 내려받기, 여러 파일 합치기, 충돌 고르기, 되돌리기.
(function (app) {
  'use strict';

  const { ui, dates } = app;
  const M = app.merge;
  const { $, esc, opts, say, store, multiline } = ui;
  const view = { id: '', files: null, plan: null, undo: null };

  const recordHtml = r => r && M.FIELDS.some(k => r[k]) ? `<strong>${esc(r.verdict ? app.scoring.verdictOf(r.verdict).label : '미점검')}</strong>${r.checker ? ` · ${esc(r.checker)}` : ''}${r.method ? ` · ${esc(r.method)}` : ''}${r.finding ? `<br>${multiline(r.finding)}` : ''}${r.evidence ? `<br><small>증적 ${esc(r.evidence)}</small>` : ''}` : '<span class="muted">비어 있음</span>';

  function planHtml(p) {
    const files = p.files.map(f => `<li><strong>${esc(f.name)}</strong>: 읽은 칸 ${f.count} · 비었거나 고치지 않은 줄 ${f.skipped}${f.errors.length ? ` · <span class="warn-text">읽지 못한 줄 ${f.errors.length}</span>
      <details class="criteria"><summary>읽지 못한 이유</summary><ul>${f.errors.slice(0, 50).map(e => `<li>${esc(e)}</li>`).join('')}${f.errors.length > 50 ? `<li>그 밖에 ${f.errors.length - 50}건</li>` : ''}</ul></details>` : ''}</li>`).join('');
    const conflicts = p.conflicts.map((e, n) => `<tr><td><strong>${esc(e.item.id)}</strong> ${esc(e.item.name)}<br><small>${esc(e.name)}</small></td><td>${recordHtml(e.old)}</td>
      <td>${e.options.map(o => `<p>${recordHtml(o.record)}<br><small>${esc(o.from.join(', '))}</small></p>`).join('')}</td>
      <td><select data-conflict="${n}" aria-label="${esc(e.item.id)} ${esc(e.name)} 고르기">${opts([[-1, '지금 내용 그대로'], ...e.options.map((o, i) => [i, `${o.from.join(', ')} (${app.scoring.verdictOf(o.record.verdict).label})`])], -1)}</select></td></tr>`).join('');
    const usable = p.adds.length + p.updates.length + p.conflicts.length;
    return `<div class="preview" id="mergePlan"><h3>합치기 전 확인</h3><ul>${files}</ul>
      <p>새로 채울 칸 <strong>${p.adds.length}</strong> · 고칠 칸 <strong>${p.updates.length}</strong> · 서로 다른 칸 <strong>${p.conflicts.length}</strong> · 이미 같은 칸 ${p.same}</p>
      ${conflicts ? `<p>아래 칸은 파일끼리, 또는 지금 내용과 다릅니다. 쓸 내용을 고르세요. 고르지 않으면 그대로 둡니다.</p><div class="scroll tall"><table id="conflictTable"><thead><tr><th>항목·대상</th><th>지금 내용</th><th>파일 내용</th><th>선택</th></tr></thead><tbody>${conflicts}</tbody></table></div>` : ''}
      <button type="button" class="primary" id="applyMerge" ${usable ? '' : 'disabled'}>합치기</button> <button type="button" id="cancelMerge">취소</button></div>`;
  }

  function html(current, scopes) {
    if (view.id !== current.id) Object.assign(view, { id: current.id, plan: null });
    const logs = (current.merges || []).slice(-5).reverse();
    return `<details id="mergePanel" ${view.plan ? 'open' : ''}><summary>엑셀로 나눠 점검하고 합치기</summary>
      <p class="muted">점검표를 내려받아 나눠 주고, 채운 파일을 한꺼번에 고르면 합칩니다. 파일은 이 브라우저 안에서만 읽습니다. 암호나 문서보안(DRM)이 걸린 파일은 해제한 뒤 고르세요.</p>
      <div class="toolbar"><label>점검표에 넣을 대상<select id="sheetScope">${opts([['', '전체'], ...scopes], '')}</select></label><button type="button" id="downloadSheet">점검표 내려받기</button>
        <label>채운 점검표 고르기 (여러 개)<input type="file" id="mergeFiles" multiple accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label></div>
      ${view.plan ? planHtml(view.plan) : ''}
      ${view.undo?.id === current.id ? '<button type="button" id="undoMerge">방금 합치기 되돌리기</button>' : ''}
      ${logs.length ? `<details class="criteria"><summary>합친 기록</summary><ul>${logs.map(l => `<li>${esc(l.at.replace('T', ' '))} · 새로 ${l.added}, 고침 ${l.updated}, 골라 넣음 ${l.chosen}, 그대로 둠 ${l.left} · ${esc(l.files.join(', '))}</li>`).join('')}</ul></details>` : ''}</details>`;
  }

  function bind(current, crit, rerender) {
    const assets = ui.assetsById(), show = () => { rerender(); $('mergePanel').open = true; };
    $('downloadSheet').onclick = () => {
      const scope = $('sheetScope').value, name = scope ? assets.get(scope)?.name || '기관 공통' : '전체';
      ui.download(M.template(ui.currentAssessment(), crit, assets, scope), ui.safeFileName(`점검표_${current.title}_${name}_${dates.todayKst()}`) + '.xlsx');
      say('점검표를 내려받았습니다. 채운 뒤 아래에서 고르면 합칩니다.');
    };
    $('mergeFiles').onchange = async e => {
      const files = [...e.target.files]; e.target.value = '';
      if (!files.length) return;
      say('점검표를 읽는 중입니다…');
      const read = await Promise.all(files.map(async file => {
        try { return { name: file.name, workbook: await app.xlsx.readWorkbook(await file.arrayBuffer()) }; }
        catch { return { name: file.name, error: '엑셀(xlsx)로 읽을 수 없습니다. 암호나 문서보안(DRM)을 해제하고 xlsx로 저장한 파일인지 확인하세요' }; }
      }));
      if (ui.currentAssessment()?.id !== current.id) return;
      view.files = read; view.plan = M.plan(read, ui.currentAssessment(), crit, assets);
      show(); say('합치기 전에 내용을 확인하세요. 아직 바뀐 것은 없습니다.');
    };
    if (view.plan) {
      $('cancelMerge').onclick = () => { view.plan = null; show(); say('합치기를 취소했습니다.'); };
      $('applyMerge').onclick = () => {
        const choices = [...document.querySelectorAll('[data-conflict]')].map(s => Number(s.value)), before = structuredClone(ui.currentAssessment().results);
        // 미리보기를 띄워 둔 사이에 화면에서 고친 칸이 있으면 덮어쓰지 않고 다시 보여 줍니다.
        const fresh = M.plan(view.files, ui.currentAssessment(), crit, assets);
        if (JSON.stringify(fresh) !== JSON.stringify(view.plan)) { view.plan = fresh; show(); say('미리보기를 연 뒤에 바뀐 칸이 있어 다시 계산했습니다. 확인하고 합치기를 눌러 주세요.'); return; }
        let log;
        const ok = store.commit(next => { log = M.apply(next.assessments.find(a => a.id === current.id), view.plan, choices, app.incident.nowKst()); });
        if (!ok) return;
        view.plan = null; view.undo = { id: current.id, results: before };
        show(); say(`합쳤습니다. 새로 ${log.added}칸, 고침 ${log.updated}칸, 골라 넣음 ${log.chosen}칸.${log.left ? ` 고르지 않은 ${log.left}칸은 그대로 두었습니다.` : ''}`);
      };
    }
    const undo = $('undoMerge');
    if (undo) undo.onclick = () => {
      if (!confirm('합치기 전 판정으로 되돌릴까요? 합친 뒤에 고친 판정도 함께 되돌아갑니다.')) return;
      if (store.commit(next => { const a = next.assessments.find(x => x.id === current.id); a.results = view.undo.results; a.merges.pop(); }, '합치기 전으로 되돌렸습니다.')) { view.undo = null; show(); }
    };
  }

  ui.mergePanel = { html, bind };
})(window.SecurityChecklist);
