// 침해대응: 신고·통지 기한, 대응 절차, 종결 조건.
// 기한은 법령에 적힌 시간만 씁니다. 근거는 docs/evaluation-criteria.md 8장.
(function (app) {
  'use strict';

  const TYPES = ['웹 해킹', '악성코드 감염', '랜섬웨어', '계정 탈취', '정보 유출', '서비스 거부(DDoS)', '내부자 행위', '기타'];
  const STATUS = ['대응 중', '종결'];

  // 우리 기관에 해당하는 것을 고르면 신고 대상이 정해집니다.
  const DUTIES = [
    { key: 'isp', label: '정보통신서비스 제공자' },
    { key: 'fin', label: '금융회사·전자금융업자' },
    { key: 'pub', label: '공공기관(국가 사이버보안 기본지침 적용)' },
    { key: 'cii', label: '주요정보통신기반시설 관리기관' }
  ];

  // hours 가 null 이면 법령에 시간이 정해져 있지 않은 것. from: 기한을 세는 시점
  const NOTICES = [
    { id: 'kisa', name: '침해사고 신고', to: '과학기술정보통신부 또는 한국인터넷진흥원', hours: 24, from: 'detectedAt', when: i => i.duties.isp,
      basis: '정보통신망법 제48조의3제1항', tip: '다른 법률에 따라 이미 신고했으면 신고한 것으로 봅니다. 추가로 확인된 사실은 확인한 때부터 24시간 이내에 다시 신고합니다(시행령 제58조의8제2항).' },
    { id: 'fsc', name: '침해사고 통지 보고', to: '금융위원회', hours: 24, from: 'detectedAt', when: i => i.duties.fin,
      basis: '전자금융감독규정 제37조의4', tip: '감독규정 별지 제7호서식을 씁니다.' },
    { id: 'fss', name: '정보기술부문 사고보고(최초보고)', to: '금융감독원', hours: 24, from: 'detectedAt', when: i => i.duties.fin,
      basis: '전자금융감독규정시행세칙 제7조의4', tip: '전자금융사고대응시스템(EFARS)으로 보고합니다. 보고 대상과 제외 대상은 제1항·제2항에서 확인합니다.' },
    { id: 'nis', name: '업무자료 유출 통보', to: '국가정보원', hours: null, word: '즉시', from: 'detectedAt', when: i => i.duties.pub,
      basis: '국가 사이버보안 기본지침 제141조제2항', tip: '기밀등급 업무자료나, 국가안보와 관련된 민감등급 업무자료가 유출된 경우입니다. 해당하지 않으면 사유를 적습니다.' },
    { id: 'cii', name: '기반시설 침해사고 통지', to: '관계 행정기관, 수사기관 또는 한국인터넷진흥원', hours: null, word: '시한 규정 없음', from: 'detectedAt', when: i => i.duties.cii,
      basis: '정보통신기반 보호법 제13조제1항', tip: '기반시설이 교란·마비·파괴된 사실을 안 때 통지합니다.' },
    { id: 'subject', name: '개인정보 유출 통지', to: '정보주체', hours: 72, from: 'leakKnownAt', when: i => i.leak,
      basis: '개인정보 보호법 제34조제1항, 시행령 제39조', tip: '확인되지 않은 내용이 있으면 확인된 것부터 먼저 알립니다.' },
    { id: 'pipc', name: '개인정보 유출 신고', to: '개인정보보호위원회 또는 한국인터넷진흥원', hours: 72, from: 'leakKnownAt', when: i => i.leak && (Number(i.leakCount) >= 1000 || i.leakSensitive || i.leakExternal),
      basis: '개인정보 보호법 제34조제3항, 시행령 제40조', tip: '1천명 이상, 민감정보·고유식별정보, 외부의 불법 접근 중 하나에 해당하면 신고합니다.' }
  ];

  const STEPS = [
    { phase: '인지·보고', id: 'report', name: '내부 보고와 대응반 소집', basis: '기반시설 A-105, A-107' },
    { phase: '초동조치', id: 'block', name: '공격 IP와 경유지 차단', basis: '국가 사이버보안 기본지침 제135조제1항제1호' },
    { phase: '초동조치', id: 'isolate', name: '피해 시스템 망 분리 또는 악성프로그램 정지', basis: '국가 사이버보안 기본지침 제135조제1항제2호' },
    { phase: '증거 보전', id: 'preserve', name: '로그, 메모리, 디스크 이미지 확보. 원인을 밝힐 때까지 삭제·포맷 금지', basis: '국가 사이버보안 기본지침 제135조제1항제3호, 제140조제4항. 기반시설 A-113' },
    { phase: '분석', id: 'cause', name: '침투 경로와 원인 분석', basis: '기반시설 A-110' },
    { phase: '분석', id: 'scope', name: '피해 범위와 같은 취약점이 있는 다른 자산 확인', basis: '기반시설 A-110, A-111' },
    { phase: '복구', id: 'eradicate', name: '악성코드·백도어 제거, 취약점 조치, 유출 계정 초기화', basis: '기반시설 A-111. ISMS-P 2.11.5' },
    { phase: '복구', id: 'restore', name: '백업 복구와 정상 동작 확인', basis: 'ISMS-P 2.9.3, 2.11.5' },
    { phase: '재발방지', id: 'retest', name: '원인이 된 취약점 재점검', basis: 'ISMS-P 2.11.2' },
    { phase: '재발방지', id: 'prevent', name: '재발방지 대책 수립·이행', basis: '기반시설 A-112. 국가 사이버보안 기본지침 제142조제2항' }
  ];

  // ── 시각(KST) ──────────────────────────────────────────
  const isTime = v => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) && !Number.isNaN(toMs(v));
  const toMs = v => Date.parse(v + ':00+09:00');
  const toKst = ms => new Date(ms + 9 * 3600000).toISOString().slice(0, 16);
  const nowKst = () => toKst(Date.now());
  const showTime = v => v ? v.replace('T', ' ') : '-';

  function newIncidentError(data) {
    if (!String(data.title || '').trim()) return '사고명을 입력하세요.';
    if (!isTime(data.detectedAt || '')) return '인지 일시를 입력하세요.';
    if (toMs(data.detectedAt) > Date.now() + 60000) return '인지 일시는 지금보다 늦을 수 없습니다.';
    return '';
  }

  const build = (data, id) => ({
    id, title: data.title.trim(), type: data.type || '기타', detectedAt: data.detectedAt, channel: (data.channel || '').trim(), lead: (data.lead || '').trim(),
    status: STATUS[0], duties: Object.fromEntries(DUTIES.map(d => [d.key, Boolean(data.duties?.[d.key])])), assetIds: [...(data.assetIds || [])],
    leak: false, leakKnownAt: '', leakCount: '', leakSensitive: false, leakExternal: false,
    notices: {}, steps: {}, timeline: [], causes: [], causeText: '', impact: '', prevention: ''
  });

  // 해당하는 신고·통지와 남은 시간
  function noticesOf(i, now = Date.now()) {
    return NOTICES.filter(n => n.when(i)).map(n => {
      const saved = { at: '', ref: '', skip: '', ...i.notices[n.id] };
      const start = i[n.from] || i.detectedAt;
      const due = n.hours ? toKst(toMs(start) + n.hours * 3600000) : '';
      let state, left = null;
      if (saved.skip.trim()) state = '해당 없음';
      else if (saved.at) state = due && saved.at > due ? '기한 지나 완료' : '완료';
      else if (!due) state = '확인 필요';
      else { left = toMs(due) - now; state = left < 0 ? '기한 초과' : '남음'; }
      return { ...n, saved, due, left, state };
    });
  }

  function leftText(ms) {
    const m = Math.floor(Math.abs(ms) / 60000), text = `${Math.floor(m / 60)}시간 ${m % 60}분`;
    return ms < 0 ? text + ' 지남' : text + ' 남음';
  }

  const progress = i => ({ done: STEPS.filter(s => i.steps[s.id]?.at).length, total: STEPS.length });

  // 종결하려면 필요한 기록
  function closeErrors(i) {
    const errors = [];
    const open = STEPS.filter(s => !i.steps[s.id]?.at && !i.steps[s.id]?.note?.trim());
    if (open.length) errors.push(`대응 절차 ${open.length}개가 완료 일시도 사유도 없습니다.`);
    const wait = noticesOf(i).filter(n => ['남음', '기한 초과', '확인 필요'].includes(n.state));
    if (wait.length) errors.push(`신고·통지 기록이 없습니다: ${wait.map(n => n.name).join(', ')}`);
    if (!i.causeText.trim()) errors.push('사고 원인을 적으세요.');
    if (!i.prevention.trim()) errors.push('재발방지 대책을 적으세요.');
    return errors;
  }

  // 사고 대상 자산에 남아 있는 취약점(조치 완료 제외). 최근 진단부터.
  function openFindings(i, state) {
    const assets = new Map(state.assets.map(a => [a.id, a])), seen = new Set(), list = [];
    for (const a of state.assessments.slice().sort((x, y) => y.end.localeCompare(x.end))) {
      const crit = state.criteria.find(c => c.id === a.criteriaId);
      for (const f of app.assessment.findingsOf(crit, a, assets, state.settings)) {
        if (!i.assetIds.includes(f.scope) || seen.has(f.key)) continue;
        seen.add(f.key);
        const stateName = app.assessment.actionState(f.action);
        const id = a.id + '|' + f.key;
        if (stateName !== '조치 완료' || i.causes.includes(id)) list.push({ ...f, id, assessment: a, stateName });
      }
    }
    return list;
  }

  function isValid(i) {
    const text = ['id', 'title', 'type', 'detectedAt', 'channel', 'lead', 'status', 'leakKnownAt', 'leakCount', 'causeText', 'impact', 'prevention'];
    const obj = v => v && typeof v === 'object' && !Array.isArray(v);
    return obj(i) && text.every(k => typeof i[k] === 'string') && isTime(i.detectedAt) && STATUS.includes(i.status)
      && obj(i.duties) && obj(i.notices) && obj(i.steps) && ['assetIds', 'timeline', 'causes'].every(k => Array.isArray(i[k]))
      && i.timeline.every(t => ['at', 'text', 'who', 'evidence'].every(k => typeof t[k] === 'string'));
  }

  app.incident = { TYPES, STATUS, DUTIES, STEPS, isTime, nowKst, showTime, newIncidentError, build, noticesOf, leftText, progress, closeErrors, openFindings, isValid };
})(window.SecurityChecklist = window.SecurityChecklist || {});
