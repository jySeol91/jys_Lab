// 기본으로 들어 있는 악성코드 분석 보고서 3건. Malware_Analysis_Report 폴더의 보고서에서 옮긴 내용입니다.
(function (app) {
  'use strict';

  const BASE = 'https://github.com/jySeol91/jys_Lab/blob/main/Malware_Analysis_Report/';
  const block = (value, desc) => ({ value, desc, at: '', note: '' });

  app.INITIAL_ANALYSES = [
    {
      id: 'report-cloudflare', title: 'Cloudflare Turnstile을 악용한 피싱', type: '피싱', source: BASE + 'EX_Malware_Analysis_Report_2.md',
      flow: ['HTML 첨부파일 실행', '첫 번째 주소로 연결', '가짜 보안 검증 화면', '검증을 항상 실패로 처리', '가짜 로그인 페이지', '비밀번호 탈취'],
      iocs: [
        block('goldenterrytovvel[.]com', '첫 연결, 메일 주소 수집'),
        block('buetlmann[.]com', '가짜 보안 검증 페이지'),
        block('zerotech672a2.workers[.]dev', '검증 실패 후 이동하는 주소'),
        block('solnik-ar[.]com', '비밀번호를 입력받는 페이지')
      ],
      actions: ['HTML 첨부파일을 샌드박스에서 검사한다.', '짧은 시간에 여러 도메인을 거치는 접속을 탐지한다.', '중요 계정에 다중 인증(MFA)을 의무화한다.']
    },
    {
      id: 'report-discord', title: 'Discord Webhook을 이용한 피싱', type: '피싱', source: BASE + 'EX_Malware_Analysis_Report_1.md',
      flow: ['HTML 첨부파일 실행', 'GitHub의 난독화 스크립트 호출', '가짜 로그인 화면 생성', '공인 IP 확인', '비밀번호와 IP를 Discord로 전송'],
      iocs: [
        block('cdn[.]jsdelivr[.]net/gh/fridaybella2404/animalcare-reserves', '악성 스크립트가 있는 저장소 경로'),
        block('discord[.]com/api/webhooks/', '비밀번호와 IP를 보내는 주소')
      ],
      actions: ['CDN에서 불러오는 스크립트를 모니터링한다.', 'Base64 디코딩 후 실행되는 스크립트를 EDR에서 탐지한다.', '중요 계정에 다중 인증(MFA)을 적용한다.']
    },
    {
      id: 'report-msv', title: 'MSI 설치 파일로 실행되는 악성코드', type: '악성코드', source: BASE + 'MSV_Malware_Analysis_Report.md',
      flow: ['MSI 실행', '임시 실행 파일(.tmp) 2개 생성', '창을 숨긴 채 %AppData%에 설치', 'rundll32.exe로 악성 DLL 실행', '원격 제어 (추정)'],
      iocs: [
        block('C:\\Windows\\Installer\\MSIF1FF.tmp', '설치를 시도하는 PE32 실행 파일'),
        block('%AppData%\\TypeFasterPortable\\meitneriumatm.dll', 'rundll32.exe로 실행되는 악성 DLL')
      ],
      actions: ['msiexec.exe 아래에 의심스러운 자식 프로세스가 생성되는지 확인한다.', 'rundll32.exe가 %AppData%의 DLL을 실행하는 동작을 차단한다.', '사용자 폴더에 설치되는 프로그램을 제한한다.']
    }
  ];
})(window.SecurityChecklist = window.SecurityChecklist || {});
