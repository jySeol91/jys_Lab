// 악성코드 분석: 분석 보고서의 공격 흐름, 차단 목록(침해지표), 대응 방안.
//   { id, title, type, source, flow: [문장], iocs: [{ value, desc, at, note }], actions: [문장] }
//   at: 차단한 시각(KST). 비어 있으면 차단 전. note: 차단한 곳이나 사유
(function (app) {
  'use strict';

  const TYPES = ['피싱', '악성코드', '랜섬웨어', '기타'];
  const lines = text => String(text || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);

  // 실수로 접속하지 않도록 웹 주소는 hxxp, [.] 표기로 바꿉니다.
  function defang(value) {
    const m = value.match(/^(https?|hxxps?):\/\/([^/?#]*)(.*)$/i);
    return m ? `${m[1].replace(/^http/i, 'hxxp')}://${m[2].replace(/\[\.\]|\./g, '[.]')}${m[3]}` : value;
  }

  // 여러 줄 칸은 한 줄에 하나씩, 차단 목록은 '값 | 설명'. 고칠 때 값이 같으면 차단 기록을 그대로 둡니다.
  function fromForm(data, old, newId) {
    const iocs = new Map();
    for (const line of lines(data.iocs)) {
      const [first, ...rest] = line.split('|'), value = defang(first.trim());
      if (!value || iocs.has(value)) continue;
      const { at = '', note = '' } = old?.iocs.find(x => x.value === value) || {};
      iocs.set(value, { value, desc: rest.join('|').trim(), at, note });
    }
    return {
      id: old?.id || newId, title: String(data.title || '').trim(), type: TYPES.includes(data.type) ? data.type : '기타', source: String(data.source || '').trim(),
      flow: lines(data.flow), iocs: [...iocs.values()], actions: lines(data.actions)
    };
  }
  const iocLine = x => (x.desc ? `${x.value} | ${x.desc}` : x.value);
  const left = a => a.iocs.filter(x => !x.at).length;

  const text = (o, keys) => o && typeof o === 'object' && keys.every(k => typeof o[k] === 'string');
  const isValid = a => text(a, ['id', 'title', 'type', 'source']) && [a.flow, a.actions].every(x => Array.isArray(x) && x.every(s => typeof s === 'string'))
    && Array.isArray(a.iocs) && a.iocs.every(x => text(x, ['value', 'desc', 'at', 'note']));

  app.analysis = { TYPES, fromForm, iocLine, left, isValid };
})(window.SecurityChecklist = window.SecurityChecklist || {});
