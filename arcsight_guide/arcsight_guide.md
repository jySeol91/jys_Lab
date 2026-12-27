# ArcSight Connector 구축 및 관리 가이드

## 목차
- [개요](#개요)
- [아키텍처 및 구성요소](#아키텍처-및-구성요소)
- [설치 사전 요구사항](#설치-사전-요구사항)
- [ArcSight Connector 설치 절차](#arcsight-connector-설치-절차)
- [Syslog Connector 상세 구성](#syslog-connector-상세-구성)
- [보안 강화 설정](#보안-강화-설정)
- [운영 규칙](#운영-규칙)
- [성능 최적화](#성능-최적화)
- [문제 해결 가이드](#문제-해결-가이드)
- [부록: 유용한 로그 및 명령어](#부록-유용한-로그-및-명령어)

## 개요
ArcSight SmartConnector 8.4를 설치하고 ESM에 연결하는 절차와 운영 명령어를 정리했다. SmartConnector는 장비와 서버의 로그를 수집하고 형식을 맞추어 ESM으로 전송한다.

## 아키텍처 및 구성요소
SmartConnector의 기능:

- Event Collection: 여러 장비의 로그 수집
- Parser/Normalization: 장비별 로그 형식 통일
- Filtering/Aggregation: 중요도에 따른 필터링과 집계
- Secure Transport: ESM까지 암호화 전송
- Caching/Batching: 로그를 모아서 전송하고 전송하지 못한 로그는 보관

## 설치 사전 요구사항

### 시스템 요구사항
- 운영체제: RHEL 8.6 (64비트)
- CPU: 4코어 이상 (로그가 많으면 8코어 이상)
- 메모리: 4GB 이상 (로그가 많으면 8GB 이상)
- 디스크 공간: 
  - 시스템: 10GB 이상
  - 로그: 50GB 이상 (보관 기간에 따라 조정)
- 네트워크: 1Gbps 이상

### 필수 패키지 및 종속성
```bash
# 기본 패키지 설치
sudo yum install -y java-11-openjdk-devel openssl curl net-tools

# 시스템 최적화를 위한 패키지
sudo yum install -y tuned
sudo systemctl enable --now tuned
sudo tuned-adm profile throughput-performance
```

### 네트워크 요구사항
- Connector에서 ESM으로 나가는 포트 개방 (기본 TCP 8443)
- Syslog 수신 포트 개방 (예: UDP/TCP 514, 1514, 2514)
- 방화벽 설정:
```bash
# Firewalld 설정 예시
sudo firewall-cmd --permanent --add-port=2514/udp
sudo firewall-cmd --permanent --add-port=8443/tcp
sudo firewall-cmd --reload
```

## ArcSight Connector 설치 절차

### 1. 설치 파일 준비
설치 파일에 실행 권한을 부여한다.
```bash
mkdir -p /opt/software
cd /opt/software
chmod +x ArcSight-8.4.x-Connector-Linux64.bin
```

### 2. 설치 위치 규칙
설치 경로는 아래 규칙으로 통일한다.
```
/opt/connectors/[장비유형]_[포트]
```

예시:
- 방화벽: `/opt/connectors/fw_514`
- 웹서버: `/opt/connectors/web_1514`
- 응용프로그램: `/opt/connectors/app_2514`

### 3. 설치 실행
콘솔 모드로 설치한다.
```bash
./ArcSight-8.4.x-Connector-Linux64.bin
```

### 4. 설치 과정
1. 라이선스 동의
2. 설치 위치 입력: `/opt/connectors/[장비유형]_[포트]`
3. 설치 완료 후 설정 도구 실행:
```bash
cd /opt/connectors/[장비유형]_[포트]/current/bin
./runagentsetup.sh
```

## Syslog Connector 상세 구성

### 1. 기본 설정
- 보안 파라미터 입력 숨김: `yes`
  - 비밀번호가 화면에 표시되지 않는다.
- Generator ID: 기본값을 사용하고 조직 기준이 있으면 그에 따른다.
- FIPS 모드: 보안 요구사항이 있는 경우에만 활성화한다.
- 원격 관리: 비활성화

### 2. Connector 유형 선택
Connector 종류 목록에서 Syslog용을 선택한다.
- 메뉴에서 `Syslog Daemon` 선택

### 3. Syslog 파라미터 구성
- 네트워크 포트: 로그를 수신할 포트 (예: 2514)
  - 사내 포트 할당 기준을 확인한다.
  - 사용 중인 포트와 겹치지 않게 지정한다.
- 수신 인터페이스: 
  - 전체: `ALL`
  - 하나만 지정: IP 주소 입력
- 프로토콜: 
  - `UDP`: 대량 로그에 유리하지만 유실될 수 있다.
  - `TCP`: 유실은 적지만 느려질 수 있다.
- 포워더 모드: `false`

### 4. ESM 연결 구성
- 대상 유형: `ArcSight Manager (encrypted)`
- Manager 호스트명: ESM 서버 FQDN (예: esm.security.local)
- Manager 포트: 8443 (기본값)
- 인증 정보: Connector 전용 계정 사용

### 5. Connector 식별 정보
- Connector 이름: 장비와 포트를 알 수 있는 이름
- 위치 정보: 서버 위치
- 주석: 관리용 메모

### 6. 보안 인증서 구성
- ESM 인증서 가져오기:
  - `Import the certificate to connector from destination` 선택
  - 인증서 지문을 확인한 뒤 승인한다.

### 7. 서비스 등록
- 서비스 내부 이름: Connector 이름과 동일 (예: app_2514)
- 서비스 표시 이름: 화면에 표시되는 이름
- 자동 시작: `Yes` (재부팅 시 자동 실행)

## 보안 강화 설정

### 1. 인증 및 암호화
- FIPS 140-2: 공공·금융기관에서 요구하는 경우 활성화한다.
- TLS 1.2 이상만 사용한다.
- 암호화 스위트 설정:
```bash
# current/user/agent/agent.properties 파일 수정
fips.ssl.provider=BCFIPS
fips.provider.class=org.bouncycastle.jcajce.provider.BouncyCastleFipsProvider
fips.enable=true
```

### 2. 접근 통제
- 필요한 권한만 부여한다.
  - Connector는 전용 계정으로 실행한다.
  - 설정 파일 권한은 600 또는 640으로 지정한다.
```bash
# 권한 설정 예시
sudo chown -R connector:connector /opt/connectors/app_2514/
sudo chmod 750 /opt/connectors/app_2514/
sudo chmod 640 /opt/connectors/app_2514/current/user/agent/agent.properties
```

### 3. 로그 무결성 보호
- AIDE로 주요 파일의 변경 여부를 확인한다.
```bash
# AIDE 설치 및 구성 예시
sudo yum install -y aide
sudo aide --init
sudo mv /var/lib/aide/aide.db.new.gz /var/lib/aide/aide.db.gz
sudo systemctl enable --now aide-check.timer
```

## 운영 규칙

### 1. 명명 규칙 표준화
경로, 서비스, 로그 이름을 같은 규칙으로 통일한다.
- 설치 경로: `/opt/connectors/[장비유형]_[포트]`
- 서비스명: `[장비유형]_[포트]`
- 로그 파일: `/var/log/connectors/[장비유형]_[포트]/`

### 2. 포트 관리
- 사용 중인 포트를 한 문서에 정리한다.
- 새로 설치할 때 기존 포트와 겹치는지 확인한다.
- 장비 종류별로 포트 대역을 구분한다. (예: 방화벽 10000-10999, IDS 11000-11999)

### 3. 백업 및 복구 계획
- 설정 파일을 정기적으로 백업한다.
```bash
# 백업 스크립트 예시
#!/bin/bash
BACKUP_DIR="/backup/connectors/$(date +%Y%m%d)"
mkdir -p $BACKUP_DIR
for CONN_DIR in /opt/connectors/*; do
  CONN_NAME=$(basename $CONN_DIR)
  tar -czf $BACKUP_DIR/${CONN_NAME}.tar.gz -C $CONN_DIR current/user
done
# 30일 이상 된 백업 삭제
find /backup/connectors/ -type d -mtime +30 -exec rm -rf {} \;
```

- 복구 절차를 문서로 작성하고 테스트한다.
  - 설정 파일 복원
  - Connector 재설치
  - 장애 상황별 대응

### 4. 변경 관리
- 설정 변경 이력을 기록한다.
- 중요한 변경은 테스트 서버에서 먼저 확인한다.
- 변경 후 로그가 정상적으로 수집되는지 확인한다.

## 성능 최적화

### 1. 시스템 리소스 최적화
- 메모리:
```bash
# current/user/agent/agent.wrapper.conf 파일 수정
wrapper.java.initmemory=256
wrapper.java.maxmemory=1024
```

- 디스크:
```bash
# 파일시스템 옵션 조정
sudo mount -o remount,noatime,nodiratime /opt
```

### 2. 로그 처리 최적화
- 배치 크기:
```bash
# current/user/agent/agent.properties 파일 수정
agents[0].maxbatchsize=1000
agents[0].batchsize=500
```

- 캐시:
```bash
# current/user/agent/agent.properties 파일 수정
agents[0].cachesizekilobytes=100000
```

### 3. 네트워크 최적화
- DNS 조회 비활성화:
```bash
# current/user/agent/agent.properties 파일 수정
agents[0].dnsresolution=false
```

- 하트비트 간격:
```bash
# current/user/agent/agent.properties 파일 수정
agents[0].heartbeatfrequency=30
```

## 문제 해결 가이드

### 1. 연결 문제 해결
- ESM에 연결되지 않는 경우:
  1. 네트워크 확인:
     ```bash
     ping [ESM_호스트명]
     telnet [ESM_호스트명] 8443
     ```
  2. 인증서 확인:
     ```bash
     # 인증서 내용 확인
     keytool -list -v -keystore /opt/connectors/[장비유형]_[포트]/current/jre/lib/security/cacerts -storepass changeit   # changeit 은 자바 기본값
     ```
  3. ESM 서버 상태 확인

- 방화벽 확인:
  ```bash
  # 서버 측 포트 확인
  sudo netstat -tulpn | grep [포트번호]
  
  # 방화벽 규칙 확인
  sudo firewall-cmd --list-all
  ```

### 2. 로그 수집 문제
- 로그가 수집되지 않는 경우:
  1. 장비에서 로그를 전송하는지 확인한다.
  2. 패킷이 서버까지 도달하는지 확인한다.
     ```bash
     # UDP 2514 포트로 들어오는 패킷 캡처
     sudo tcpdump -i any udp port 2514 -vvv
     ```
  3. Connector 수신 포트를 확인한다.
     ```bash
     # agent.properties 파일에서 수신 포트 확인
     grep -i port /opt/connectors/[장비유형]_[포트]/current/user/agent/agent.properties
     ```

### 3. 성능 저하 문제
- CPU나 메모리 사용량이 높은 경우:
  1. 사용량 확인:
     ```bash
     top -c -p $(pgrep -d',' -f ArcSightSmartConnector)
     ```
  2. 힙 덤프 확인 (심각한 경우):
     ```bash
     jmap -dump:format=b,file=/tmp/connector_heap.hprof $(pgrep -f ArcSightSmartConnector)
     ```
  3. 배치 크기와 캐시를 조정한다.

- 로그 처리가 지연되는 경우:
  1. 처리 상태 확인:
     ```bash
     tail -f /opt/connectors/[장비유형]_[포트]/current/logs/agent.log | grep -i statistics
     ```
  2. 파서를 점검한다.
  3. 불필요한 이벤트를 필터링한다.

## 부록: 유용한 로그 및 명령어

### 주요 로그 파일 위치
- 에이전트 로그: `/opt/connectors/[장비유형]_[포트]/current/logs/agent.log`
- 출력 로그: `/opt/connectors/[장비유형]_[포트]/current/logs/agent.out.log`
- 오류 로그: `/opt/connectors/[장비유형]_[포트]/current/logs/agent.err.log`

### 관리용 명령어
- 상태 확인:
  ```bash
  sudo systemctl status [장비유형]_[포트]
  ```

- 시작/중지/재시작:
  ```bash
  sudo systemctl start [장비유형]_[포트]
  sudo systemctl stop [장비유형]_[포트]
  sudo systemctl restart [장비유형]_[포트]
  ```

- 실시간 로그 확인:
  ```bash
  tail -f /opt/connectors/[장비유형]_[포트]/current/logs/agent.log
  ```

- 오류 검색:
  ```bash
  grep -i error /opt/connectors/[장비유형]_[포트]/current/logs/agent.log
  ```

- 처리 건수 확인:
  ```bash
  grep -i statistics /opt/connectors/[장비유형]_[포트]/current/logs/agent.log | tail -20
  ```

### 추가 도구
- 처리량 확인 스크립트 (daily_stats.sh):
  ```bash
  #!/bin/bash
  # Connector 처리 통계 요약
  CONNECTOR_DIR="/opt/connectors/[장비유형]_[포트]"
  LOG_FILE="$CONNECTOR_DIR/current/logs/agent.log"
  
  echo "=== $(date) - Connector 처리 통계 ==="
  echo "최근 처리 건수:"
  grep -i "events processed" $LOG_FILE | tail -5
  
  echo -e "\n최근 오류 발생:"
  grep -i "error" $LOG_FILE | tail -10
  
  echo -e "\n서비스 상태:"
  systemctl status [장비유형]_[포트] | head -3
  ```

---

> ArcSight Connector 8.4를 기준으로 작성했다. 버전에 따라 메뉴와 설정이 다를 수 있다.
