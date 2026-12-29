// 침해대응: 탐지·판단 시각, 신고 기한, 대응 절차, 종결 조건.
// 금융 의무는 조항까지 맞췄고(draft 없음), 나머지 기관의 의무와 조항은 검토 전 초안(draft)입니다.
// 근거는 docs/evaluation-criteria.md 8장.
(function (app) {
  'use strict';

  const TYPES = ['웹 해킹', '악성코드 감염', '랜섬웨어', '피싱', '계정 탈취', '정보 유출', '서비스 거부(DDoS)', '내부자 행위', '기타'];
  const STATUS = ['대응 중', '종결', '사고 아님'];

  const DUTIES = [
    { key: 'fin', label: '금융회사·전자금융업자' },
    { key: 'isp', label: '정보통신서비스 제공자', draft: true },
    { key: 'pub', label: '공공기관(국가 사이버보안 기본지침 적용)', draft: true },
    { key: 'cii', label: '주요정보통신기반시설 관리기관', draft: true }
  ];

  const credit = i => i.leak && i.leakCredit;
  const personal = i => i.leak && i.leakPersonal;
  const count = i => Number(i.leakCount) || 0;

  // from: 기한을 세는 시점. judgedAt = 사고로 판단한 때, leakKnownAt = 유출을 안 때
  // hours·months 가 없으면 법령에 시간이 정해져 있지 않은 것. auto: 하지 않아도 되는 경우의 이유
  const NOTICES = [
    { id: 'fsc', name: '침해사고 통지', to: '금융위원회', hours: 24, from: 'judgedAt', when: i => i.duties.fin,
      basis: '전자금융거래법 제21조의5제1항, 전자금융감독규정 제37조의4', clauses: ['전자금융거래법 제21조의5제1항', '전자금융감독규정 제37조의4'],
      tip: '전자적 침해행위로 전자금융기반시설이 교란·마비되는 등의 사고일 때 알립니다. 감독규정 별지 제7호서식을 씁니다.' },
    { id: 'fss', name: '사고보고: 최초보고', to: '금융감독원', hours: 24, from: 'judgedAt', when: i => i.duties.fin,
      basis: '전자금융감독규정시행세칙 제7조의4제3항·제4항제1호', clauses: ['전자금융감독규정시행세칙 제7조의4제1항', '전자금융감독규정시행세칙 제7조의4제2항', '전자금융감독규정시행세칙 제7조의4제3항'],
      tip: '전자금융사고대응시스템(EFARS)으로 보고합니다. "인지 또는 발견한 때"부터 세므로 탐지 시각과 차이가 크면 탐지 기준 기한도 확인합니다. 보고 대상과 제외 대상은 제1항·제2항을 봅니다.' },
    { id: 'fssMid', name: '사고보고: 중간보고', to: '금융감독원', months: 2, from: 'judgedAt', when: i => i.duties.fin,
      auto: (i, due) => i.notices.fssFinal?.at && i.notices.fssFinal.at < due ? '2개월 안에 조치를 마쳐 생략할 수 있음' : '',
      basis: '전자금융감독규정시행세칙 제7조의4제4항제2호', clauses: ['전자금융감독규정시행세칙 제7조의4제4항'],
      tip: '보완할 내용이 있으면 즉시 하고, 조치가 2개월 넘게 걸리면 인지·발견일부터 2개월 이내, 그 뒤로는 종결할 때까지 6개월마다 합니다.' },
    { id: 'fssFinal', name: '사고보고: 종결보고', to: '금융감독원', word: '조치가 끝났을 때', from: 'judgedAt', when: i => i.duties.fin,
      basis: '전자금융감독규정시행세칙 제7조의4제4항제3호', clauses: ['전자금융감독규정시행세칙 제7조의4제4항'],
      tip: '원인 파악과 조치, 재발방지 대책까지 끝나 정상 업무로 돌아왔을 때 합니다. 최초보고 때 이미 조치가 끝났으면 생략할 수 있습니다.' },
    { id: 'creditSubject', name: '개인신용정보 누설 통지', to: '신용정보주체', word: '지체 없이', from: 'leakKnownAt', when: credit,
      basis: '신용정보법 제39조의4제1항', clauses: ['신용정보법 제39조의4제1항', '신용정보법 시행령 제34조의4제2항'],
      tip: '1만명 이상이면 홈페이지 게시(15일) 등으로 널리 알리는 조치도 해야 합니다(시행령 제34조의4제2항, 신용정보업감독규정 제43조의5).' },
    { id: 'creditReport', name: '개인신용정보 누설 신고', to: '금융위원회 또는 금융감독원', word: '지체 없이', from: 'leakKnownAt', when: i => credit(i) && count(i) >= 10000,
      basis: '신용정보법 제39조의4제3항, 시행령 제34조의4제4항·제6항', clauses: ['신용정보법 제39조의4제3항', '신용정보법 시행령 제34조의4제4항', '신용정보법 시행령 제34조의4제6항'],
      tip: '1만명 이상일 때 신고합니다. 신용정보업감독규정 별지 제18호서식을 씁니다.' },
    { id: 'subject', name: '개인정보 유출 통지', to: '정보주체', hours: 72, from: 'leakKnownAt', when: personal,
      basis: '개인정보 보호법 제34조제1항, 시행령 제39조', tip: '확인되지 않은 내용이 있으면 확인된 것부터 먼저 알립니다.' },
    { id: 'pipc', name: '개인정보 유출 신고', to: '개인정보보호위원회 또는 한국인터넷진흥원', hours: 72, from: 'leakKnownAt', when: i => personal(i) && (count(i) >= 1000 || i.leakSensitive || i.leakExternal),
      basis: '개인정보 보호법 제34조제3항, 시행령 제40조', tip: '1천명 이상, 민감정보·고유식별정보, 외부의 불법 접근 중 하나에 해당하면 신고합니다.' },
    { id: 'kisa', name: '침해사고 신고', to: '과학기술정보통신부 또는 한국인터넷진흥원', hours: 24, from: 'judgedAt', when: i => i.duties.isp, draft: true,
      basis: '정보통신망법 제48조의3제1항', tip: '다른 법률에 따라 이미 신고했으면 신고한 것으로 봅니다. 그때는 해당 없음 사유에 적습니다. 추가로 확인된 사실은 24시간 이내에 다시 신고합니다(시행령 제58조의8제2항).' },
    { id: 'nis', name: '업무자료 유출 통보', to: '국가정보원', word: '즉시', from: 'judgedAt', when: i => i.duties.pub, draft: true,
      basis: '국가 사이버보안 기본지침 제141조제2항', tip: '기밀등급 업무자료나, 국가안보와 관련된 민감등급 업무자료가 유출된 경우입니다.' },
    { id: 'cii', name: '기반시설 침해사고 통지', to: '관계 행정기관, 수사기관 또는 한국인터넷진흥원', word: '시한 규정 없음', from: 'judgedAt', when: i => i.duties.cii, draft: true,
      basis: '정보통신기반 보호법 제13조제1항', tip: '기반시설이 교란·마비·파괴된 사실을 안 때 통지합니다.' }
  ];

  // 메모리는 전원을 끄거나 프로세스를 끝내면 사라지므로 악성프로그램 정지보다 먼저 확보합니다(순서는 이 도구의 적용안).
  const ACT = '전자금융거래법 제21조의5제2항', RULE = '전자금융감독규정 ';
  const STEPS = [
    { phase: '인지·보고', id: 'report', name: '내부 보고와 대응반 소집', basis: RULE + '제37조의5제1항제1호', draft: '기반시설 A-105, A-107' },
    { phase: '확산 차단', id: 'block', name: '공격 IP와 경유지 차단', basis: ACT, draft: '국가 사이버보안 기본지침 제135조제1항제1호' },
    { phase: '확산 차단', id: 'isolate', name: '피해 시스템 망 분리. 전원은 끄지 않음', basis: ACT, draft: '국가 사이버보안 기본지침 제135조제1항제2호', tip: '가능하면 랜선을 빼기 전에 연결 중인 네트워크 정보부터 저장합니다.' },
    { phase: '증거 보전', id: 'memory', name: '메모리와 실행 중인 프로세스, 네트워크 연결 정보 확보', basis: ACT, draft: '국가 사이버보안 기본지침 제135조제1항제3호', tip: '악성프로그램을 정지하거나 재부팅하면 사라집니다. 반드시 다음 단계보다 먼저 합니다.' },
    { phase: '확산 차단', id: 'stop', name: '악성프로그램 정지', basis: ACT, draft: '국가 사이버보안 기본지침 제135조제1항제2호' },
    { phase: '증거 보전', id: 'preserve', name: '로그와 디스크 이미지 확보. 원인을 밝힐 때까지 삭제·포맷 금지', basis: RULE + '제13조제1항제9호, 제18조', draft: '국가 사이버보안 기본지침 제135조제1항제3호, 제140조제4항. 기반시설 A-113' },
    { phase: '분석', id: 'cause', name: '침투 경로와 원인 분석', basis: ACT, draft: '기반시설 A-110' },
    { phase: '분석', id: 'scope', name: '피해 범위와 같은 취약점이 있는 다른 자산 확인', basis: ACT, draft: '기반시설 A-110, A-111' },
    { phase: '복구', id: 'eradicate', name: '악성코드·백도어 제거, 취약점 조치, 유출 계정 초기화', basis: RULE + '제16조, 제15조제4항', draft: '기반시설 A-111' },
    { phase: '복구', id: 'restore', name: '백업 복구와 정상 동작 확인', basis: RULE + '제13조제1항제6호·제7호, 제15조제4항', draft: 'ISMS-P 2.9.3' },
    { phase: '재발방지', id: 'retest', name: '원인이 된 취약점 재점검', basis: '전자금융거래법 시행령 제11조의6제2항제1호', draft: 'ISMS-P 2.11.2', tip: '침해사고로 긴급한 조치가 필요하면 정기 주기와 관계없이 지체 없이 취약점 분석·평가를 해야 합니다.' },
    { phase: '재발방지', id: 'prevent', name: '재발방지 대책 수립·이행', basis: '전자금융감독규정시행세칙 제7조의4제4항제3호', draft: '기반시설 A-112. 국가 사이버보안 기본지침 제142조제2항' }
  ];

  // ── 시각(KST) ──────────────────────────────────────────
  const toMs = v => Date.parse(v + ':00+09:00');
  const isTime = v => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) && !Number.isNaN(toMs(v));
  const toKst = ms => new Date(ms + 9 * 3600000).toISOString().slice(0, 16);
  const nowKst = () => toKst(Date.now());
  const showTime = v => v ? v.replace('T', ' ') : '-';

  function timeError(data) {
    if (!isTime(data.detectedAt || '')) return '탐지 시각을 입력하세요.';
    const limit = Date.now() + 60000;
    if (toMs(data.detectedAt) > limit) return '탐지 시각은 지금보다 늦을 수 없습니다.';
    if (!data.judgedAt) return '';
    if (!isTime(data.judgedAt)) return '사고로 판단한 시각을 확인하세요.';
    if (data.judgedAt < data.detectedAt) return '사고로 판단한 시각은 탐지 시각보다 빠를 수 없습니다.';
    return toMs(data.judgedAt) > limit ? '사고로 판단한 시각은 지금보다 늦을 수 없습니다.' : '';
  }
  const newIncidentError = data => String(data.title || '').trim() ? timeError(data) : '사고명을 입력하세요.';

  const build = (data, id) => ({
    id, title: data.title.trim(), type: data.type || '기타', detectedAt: data.detectedAt, judgedAt: data.judgedAt || '', judgeNote: (data.judgeNote || '').trim(),
    channel: (data.channel || '').trim(), lead: (data.lead || '').trim(),
    status: STATUS[0], duties: Object.fromEntries(DUTIES.map(d => [d.key, Boolean(data.duties?.[d.key])])), assetIds: [...(data.assetIds || [])],
    leak: false, leakCredit: false, leakPersonal: true, leakKnownAt: '', leakCount: '', leakSensitive: false, leakExternal: false,
    notices: {}, steps: {}, timeline: [], causes: [], causeText: '', impact: '', prevention: ''
  });

  // 탐지·판단 시각을 나누기 전 기록: '인지 일시' 하나만 있었으므로 둘 다 그 시각으로 봅니다.
  function upgrade(i) {
    if (!i || i.judgedAt !== undefined) return i;
    const steps = { ...i.steps };
    if (steps.preserve?.at && !steps.memory) steps.memory = { ...steps.preserve, note: '이전 기록의 증거 보전 단계에서 옮김' };
    if (steps.isolate?.at && !steps.stop) steps.stop = { at: '', who: '', note: '이전 기록에는 망 분리와 한 단계로 적혀 있음' };
    return { leakCredit: false, leakPersonal: true, ...i, judgedAt: i.detectedAt, judgeNote: '', steps };
  }

  // ── 신고·통지 ──────────────────────────────────────────
  function noticesOf(i, now = Date.now()) {
    if (i.status === '사고 아님') return [];
    return NOTICES.filter(n => n.when(i)).map(n => {
      const saved = { at: '', ref: '', skip: '', ...i.notices[n.id] };
      const pending = n.from === 'judgedAt' && !i.judgedAt; // 아직 사고로 판단하지 않음: 탐지 시각 기준으로 가장 이른 기한을 보여 줌
      const start = (n.from === 'leakKnownAt' && i.leakKnownAt) || i.judgedAt || i.detectedAt;
      const due = n.hours ? toKst(toMs(start) + n.hours * 3600000) : n.months ? app.dates.addMonths(start.slice(0, 10), n.months) + 'T23:59' : '';
      const early = n.hours && n.from === 'judgedAt' && i.judgedAt && i.judgedAt !== i.detectedAt ? toKst(toMs(i.detectedAt) + n.hours * 3600000) : '';
      const auto = !saved.at && !saved.skip.trim() && n.auto ? n.auto(i, due) : '';
      let state, left = null;
      if (saved.skip.trim() || auto) state = '해당 없음';
      else if (saved.at) state = due && saved.at > due ? '기한 지나 완료' : '완료';
      else {
        if (due) left = toMs(due) - now;
        state = pending ? '판단 전' : !due ? '확인 필요' : left < 0 ? '기한 초과' : '남음';
      }
      return { ...n, saved, auto, due, early, left, state };
    });
  }

  function leftText(ms) {
    const m = Math.floor(Math.abs(ms) / 60000), d = Math.floor(m / 1440), text = d >= 3 ? `${d}일 ${Math.floor(m % 1440 / 60)}시간` : `${Math.floor(m / 60)}시간 ${m % 60}분`;
    return ms < 0 ? text + ' 지남' : text + ' 남음';
  }

  // ── 절차와 종결 ────────────────────────────────────────
  const progress = i => ({ done: STEPS.filter(s => i.steps[s.id]?.at).length, total: STEPS.length });

  // 메모리를 확보하기 전에 악성프로그램을 정지했는지
  function orderWarning(i) {
    const memory = i.steps.memory || {}, stop = i.steps.stop || {};
    if (!stop.at || (memory.at && memory.at <= stop.at)) return '';
    return memory.at ? '메모리를 확보하기 전에 악성프로그램을 정지한 것으로 적혀 있습니다. 시각을 확인하고, 맞으면 이유를 적으세요.'
      : '악성프로그램을 정지했는데 메모리 확보 기록이 없습니다. 확보했으면 시각을, 못 했으면 이유를 적으세요.';
  }

  function closeErrors(i) {
    if (!i.judgedAt) return i.judgeNote.trim() ? [] : ['사고가 아니라고 본 이유를 [판단 근거]에 적으세요.'];
    const errors = [];
    const open = STEPS.filter(s => !i.steps[s.id]?.at && !i.steps[s.id]?.note?.trim());
    if (open.length) errors.push(`대응 절차 ${open.length}개가 완료 시각도 사유도 없습니다.`);
    if (orderWarning(i) && !i.steps.memory?.note?.trim()) errors.push('메모리 확보 전에 악성프로그램을 정지한 이유를 메모리 확보 단계에 적으세요.');
    const wait = noticesOf(i).filter(n => ['남음', '기한 초과', '확인 필요'].includes(n.state) && !(n.id === 'fssMid' && n.state === '남음'));
    if (wait.length) errors.push(`신고·통지 기록이 없습니다: ${wait.map(n => n.name).join(', ')}`);
    if (toMs(i.judgedAt) - toMs(i.detectedAt) > 24 * 3600000 && !i.judgeNote.trim()) errors.push('탐지부터 판단까지 24시간이 넘었습니다. [판단 근거]를 적으세요.');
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
    const text = ['id', 'title', 'type', 'detectedAt', 'judgedAt', 'judgeNote', 'channel', 'lead', 'status', 'leakKnownAt', 'leakCount', 'causeText', 'impact', 'prevention'];
    const obj = v => v && typeof v === 'object' && !Array.isArray(v);
    return obj(i) && text.every(k => typeof i[k] === 'string') && isTime(i.detectedAt) && (!i.judgedAt || isTime(i.judgedAt)) && STATUS.includes(i.status)
      && obj(i.duties) && obj(i.notices) && obj(i.steps) && ['assetIds', 'timeline', 'causes'].every(k => Array.isArray(i[k]))
      && i.timeline.every(t => ['at', 'text', 'who', 'evidence'].every(k => typeof t[k] === 'string'));
  }

  app.incident = { TYPES, STATUS, DUTIES, STEPS, isTime, nowKst, showTime, newIncidentError, build, upgrade, noticesOf, leftText, progress, orderWarning, closeErrors, openFindings, isValid };
})(window.SecurityChecklist = window.SecurityChecklist || {});
