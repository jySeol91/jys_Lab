// 여러 명이 엑셀로 채운 점검표를 읽어 한 진단으로 합칩니다.
// 점검표의 '확인값'은 내려받을 때의 내용을 짧게 줄인 값입니다. 받은 사람이 고친 줄과 그대로 둔 줄을 가리는 데 씁니다.
(function (app) {
  'use strict';

  const { RULES, scoring } = app;
  const FIELDS = ['verdict', 'finding', 'evidence', 'method', 'checker'];
  const LABELS = { verdict: '판정', finding: '발견 내용·사유', evidence: '증적 참조', method: '확인 방법', checker: '점검자' };
  const INFO = '진단정보', ORG_NAME = '기관 공통';
  const norm = text => String(text ?? '').replace(/[\s·ㆍ・/()_-]+/g, '').toLowerCase();
  const scopeKey = name => String(name ?? '').trim().replace(/\s+/g, ' '); // 자산 이름은 기호까지 같아야 같은 대상
  const HEADERS = {
    id: ['항목id', '항목코드', '점검항목id', '코드'], scope: ['대상', '대상자산', '점검대상', '자산명', '자산'], verdict: ['판정', '점검결과', '진단결과', '결과'],
    finding: ['발견내용사유', '발견내용', '취약내용', '현황'], evidence: ['증적참조', '증적자료', '증적', '증빙'], method: ['확인방법', '점검방법'], checker: ['점검자', '진단자', '담당자'], base: ['확인값']
  };
  const VERDICTS = { 양호: 'pass', 취약: 'fail', 부분조치: 'partial', 부분: 'partial', 해당없음: 'na', na: 'na', 미점검: '', '': '' };

  const pick = r => Object.fromEntries(FIELDS.map(k => [k, String(r?.[k] ?? '').replace(/\r\n?/g, '\n').trim()]));
  const print = r => 'v' + app.zip.crc32(new TextEncoder().encode(FIELDS.map(k => r[k]).join('\u0001'))).toString(16);
  const isEmpty = r => FIELDS.every(k => !r[k]);

  // 이 진단에서 점검하는 칸: '대상 이름|항목ID' → { item, scope }
  function cellMap(current, crit, assets) {
    const map = new Map(), names = new Map();
    for (const { item, scope } of scoring.cellsOf(crit, current, assets)) {
      const name = scope === scoring.ORG ? ORG_NAME : assets.get(scope)?.name || '';
      map.set(scopeKey(name) + '|' + item.id, { item, scope, name }); names.set(scopeKey(name), name);
    }
    return { map, names };
  }

  // ── 점검표 만들기 ───────────────────────────────────────
  function template(current, crit, assets, only = '') {
    const cells = scoring.cellsOf(crit, current, assets).filter(c => !only || c.scope === only);
    const extra = [['content', '점검 내용', 36], ['criteria', '판단 기준', 40]].filter(([k]) => cells.some(c => c.item[k]));
    const head = ['대상', '항목ID', '항목명', '등급', ...extra.map(e => e[1]), ...FIELDS.map(k => LABELS[k]), '확인값'];
    const rows = cells.map(({ item, scope }) => {
      const r = pick(scoring.resultOf(current, item.id, scope)), v = scoring.verdictOf(r.verdict);
      return [scope === scoring.ORG ? ORG_NAME : assets.get(scope)?.name || '', item.id, item.name, item.level, ...extra.map(([k]) => item[k]), r.verdict ? v.label : '', r.finding, r.evidence, r.method, r.checker, print(r)];
    });
    const at = head.indexOf('판정');
    return app.xlsx.writeWorkbook([
      { name: '점검결과', widths: [18, 14, 36, 7, ...extra.map(e => e[2]), 12, 44, 24, 13, 12, 11], rows: [head, ...rows],
        validations: [{ column: at, values: RULES.VERDICTS.filter(v => v.code).map(v => v.label) }, { column: at + 3, values: RULES.METHODS }] },
      { name: INFO, widths: [16, 90], rows: [['항목', '값'], ['진단ID', current.id], ['진단명', current.title], ['', ''],
        ['작성 방법', '[점검결과] 시트의 판정부터 점검자까지 채웁니다. 판정과 확인 방법은 목록에서 고릅니다.'],
        ['', '점검하지 않은 줄은 비워 둡니다. 비어 있는 줄은 합칠 때 건너뜁니다.'],
        ['', '줄을 지우거나 순서를 바꿔도 됩니다. 대상, 항목ID, 확인값은 고치지 마세요.'],
        ['', '취약, 부분 조치, 해당 없음에는 발견 내용이나 사유를 적습니다.']] }
    ]);
  }

  // ── 점검표 읽기 ────────────────────────────────────────
  function readVerdict(text) {
    const raw = String(text ?? '').trim();
    if (/^[oxㅇ○×]$/i.test(raw)) return { error: `판정 '${raw}'은(는) 뜻이 갈려 읽지 않습니다. 양호 또는 취약으로 적으세요` };
    const key = norm(raw.replace(/\([^)]*\)\s*$/, '')) || norm(raw), code = Object.hasOwn(VERDICTS, key) ? VERDICTS[key] : undefined;
    return code === undefined ? { error: `판정 '${raw}'을(를) 알 수 없습니다. ${RULES.VERDICTS.filter(v => v.code).map(v => v.label).join(', ')} 중 하나로 적으세요` } : { code };
  }

  function readWorkbook(workbook, current, cells) {
    const errors = [], rows = [];
    const info = workbook.sheets.find(s => norm(s.name) === norm(INFO));
    const id = info?.rows.find(r => norm(r[0]) === '진단id')?.[1];
    if (id && id !== current.id) {
      const name = info.rows.find(r => norm(r[0]) === '진단명')?.[1] || '';
      return { rows, errors: [`다른 진단의 점검표입니다${name ? `: ${name}` : ''}. 읽지 않았습니다`], skipped: 0 };
    }
    let found = false, skipped = 0;
    for (const sheet of workbook.sheets) {
      if (sheet === info) continue;
      const top = sheet.rows.slice(0, 15).findIndex(r => r.some(c => HEADERS.id.includes(norm(c))) && r.some(c => HEADERS.verdict.includes(norm(c))));
      if (top < 0) continue;
      found = true;
      const col = Object.fromEntries(Object.entries(HEADERS).map(([k, names]) => [k, names.map(n => sheet.rows[top].findIndex(c => norm(c) === n)).find(i => i >= 0) ?? -1]));
      sheet.rows.slice(top + 1).forEach((row, n) => {
        const get = k => col[k] < 0 ? '' : String(row[col[k]] ?? '').trim();
        const where = `${sheet.name} ${top + n + 2}행`, itemId = get('id');
        const r = pick({ finding: get('finding'), evidence: get('evidence'), method: get('method'), checker: get('checker') });
        if (!itemId) { if (get('verdict') || !isEmpty(r)) errors.push(`${where}: 항목ID가 없습니다`); return; }
        const v = readVerdict(get('verdict'));
        if (v.error) { errors.push(`${where} ${itemId}: ${v.error}`); return; }
        r.verdict = v.code;
        if (isEmpty(r)) { skipped++; return; }
        // 대상 열이 없으면 시트 이름, 그것도 아니면 대상이 하나뿐일 때 그 대상으로 봅니다.
        const scope = get('scope') || (cells.names.has(scopeKey(sheet.name)) ? sheet.name : cells.names.size === 1 ? [...cells.names.values()][0] : '');
        const cell = cells.map.get(scopeKey(scope) + '|' + itemId);
        if (!cell) {
          errors.push(`${where} ${itemId}: ${!scope ? '대상이 비어 있습니다' : !cells.names.has(scopeKey(scope)) ? `대상 '${scope}'이(가) 이 진단에 없습니다` : '이 대상에서 점검하지 않는 항목ID입니다'}`);
          return;
        }
        const base = get('base');
        if (base && base === print(r)) { skipped++; return; } // 받은 뒤 고치지 않은 줄
        if (!r.verdict) { errors.push(`${where} ${itemId}: 내용은 있는데 판정이 비어 있습니다`); return; }
        rows.push({ ...cell, record: r, base, where });
      });
    }
    if (!found) errors.push("'항목ID'와 '판정' 열이 있는 시트를 찾지 못했습니다");
    return { rows, errors, skipped };
  }

  // files: [{ name, workbook } | { name, error }] → 합칠 계획
  function plan(files, current, crit, assets) {
    const cells = cellMap(current, crit, assets), byCell = new Map(), result = { files: [], adds: [], updates: [], conflicts: [], same: 0 };
    for (const file of files) {
      const read = file.error ? { rows: [], errors: [file.error], skipped: 0 } : readWorkbook(file.workbook, current, cells);
      result.files.push({ name: file.name, count: read.rows.length, skipped: read.skipped, errors: read.errors });
      for (const row of read.rows) {
        const key = row.item.id + '|' + row.scope;
        if (!byCell.has(key)) byCell.set(key, { item: row.item, scope: row.scope, name: row.name, found: new Map() });
        const found = byCell.get(key).found, id = print(row.record);
        if (!found.has(id)) found.set(id, { record: row.record, bases: new Set(), from: [] });
        found.get(id).bases.add(row.base); found.get(id).from.push(file.name);
      }
    }
    for (const cell of byCell.values()) {
      const old = pick(scoring.resultOf(current, cell.item.id, cell.scope)), oldId = print(old);
      const options = [...cell.found].filter(([id]) => id !== oldId).map(([, o]) => ({ record: o.record, from: [...new Set(o.from)], base: [...o.bases] }));
      const blank = isEmpty(old), entry = { item: cell.item, scope: cell.scope, name: cell.name, old: blank ? null : old, options };
      if (!options.length) result.same++;
      else if (options.length === 1 && blank) result.adds.push(entry);
      else if (options.length === 1 && options[0].base.includes(oldId)) result.updates.push(entry); // 내려받은 뒤 도구에서 바뀌지 않은 칸
      else result.conflicts.push(entry);
    }
    return result;
  }

  // choices: 충돌 순서대로 고른 번호(-1 = 그대로 둠). 진단을 바로 고칩니다.
  function apply(assessment, p, choices, at) {
    const set = (e, o) => app.assessment.setResult(assessment, e.item.id, e.scope, { ...o.record });
    for (const e of [...p.adds, ...p.updates]) set(e, e.options[0]);
    let chosen = 0;
    p.conflicts.forEach((e, n) => { const o = e.options[choices[n] ?? -1]; if (o) { set(e, o); chosen++; } });
    const log = { at, files: p.files.filter(f => f.count).map(f => f.name), added: p.adds.length, updated: p.updates.length, chosen, left: p.conflicts.length - chosen };
    (assessment.merges ||= []).push(log);
    return log;
  }

  app.merge = { template, plan, apply, FIELDS, LABELS };
})(window.SecurityChecklist = window.SecurityChecklist || {});
