---
title: "Splunk 네트워크 포트 및 TLS 통신"
description: "Splunk 분산 환경의 주요 포트와 연결 방향, 방화벽 설계 기준, Web·S2S·HEC·관리 통신의 TLS 구성 및 인증서 검증 방법을 정리한다."
category: 00-splunk-learning
publishedAt: "2026-12-17T13:39:13+09:00"
chapter: 2
section: 7
tags: [Splunk, SplunkArchitecture, NetworkPorts, Firewall, TLS, Security]
draft: false
---

## 개요

Splunk 분산 환경을 구축하려면 각 인스턴스의 역할뿐 아니라 어떤 노드가 연결을 시작하고 어떤 노드가 수신하는지 알아야 한다. 포트 번호가 맞아도 방화벽 방향이 잘못되면 수집, 검색, 설정 배포 및 복제가 실패할 수 있다.

이 글에서는 주요 네트워크 포트, 방화벽 정책의 출발지와 목적지, 네 가지 TLS 적용 구간, 인증서 구성 및 장애 진단 방법을 정리한다. Splunk Enterprise 10.6의 일반적인 Linux 분산 환경을 기준으로 하며 이전 버전의 KV Store와도 구분한다. 호스트명, 인증서 경로와 설정은 학습용 가상 예시다.

---

## 1. Splunk 핵심 네트워크 포트

| 포트 | 프로토콜 | 용도 | 수신 노드 | 운영 기준 |
| :--- | :--- | :--- | :--- | :--- |
| 8000 | TCP HTTP(S) | Splunk Web | Web 활성 Enterprise | 사용자 또는 LB 접근 허용 |
| 8089 | TCP HTTPS (기본) | splunkd 관리 API | 관리 리스너 활성 노드 | 허용된 관리·분산 통신만 개방 |
| 8065 | TCP | 내부 App Server | Web 활성 노드 | 로컬 통신용, 외부 개방 지양 |
| 8191 | TCP | 기존 MongoDB KV Store | 해당 KV Store 노드 | 기존 SHC의 멤버 간 동기화 |
| 9997 | TCP S2S | Forwarder 데이터 수신 | IDX, 중간 HF | 수신 설정 필요, TLS 별도 구성 |
| 8088 | TCP HTTP(S) | HEC | HEC 활성 HF/IDX 등 | HTTPS 및 토큰 인증 |
| 514 | UDP/TCP | Syslog | Syslog Collector | 수신 방식별 정책 적용 |
| 6514 | TCP TLS | Syslog over TLS | TLS Syslog Collector | 지원 장비에서 사용 |
| 9887 | TCP | IDX Bucket 복제 | Indexer Cluster Peer | 사용자 지정 예시 |
| 9100 | TCP | SHC 아티팩트 복제 | SHC Member | 사용자 지정 예시 |

8000, 8089, 8065 등은 기본 포트이며 9997과 9887, 9100은 대표적인 구성 예시다. 포트 번호만으로 서비스가 활성화되거나 TLS가 적용되지는 않는다. UF의 관리 리스너 역시 구성에 따라 비활성화될 수 있다.

### 1.1. 내부 포트와 Syslog 특권 포트

`8065`는 Splunk Web 내부 App Server 통신에 사용된다. 일반적인 로컬 구성에서는 외부 방화벽 개방이 필요하지 않다. 바인딩 주소와 실제 프로세스는 `ss`와 `web.conf` 설정으로 확인한다.

Linux에서 1024 미만의 포트는 일반적으로 특권 포트다. 다만 `CAP_NET_BIND_SERVICE`나 네임스페이스의 `net.ipv4.ip_unprivileged_port_start` 설정에 따라 non-root 계정도 바인딩할 수 있다. Splunk에 광범위한 권한을 부여하기보다는 rsyslog, syslog-ng 또는 SC4S 같은 전용 수집기를 두는 구성이 일반적이다. 수집기가 파일에 기록하고 UF로 모니터링하거나 HEC 등 지원되는 방식으로 전달할 수 있다. UDP의 전달 보장 한계도 고려한다.

### 1.2. Splunk 10.6의 KV Store 및 Sidecar 포트

기존 MongoDB 기반 KV Store 환경에서는 8191을 사용한다. 10.6의 PostgreSQL 기반 Cohosted KV Store와 Sidecar 구성에서는 다음과 같은 포트가 추가로 나타날 수 있다.

| 구성 | 포트 예시 |
| :--- | :--- |
| IPC Broker | 8194 |
| PostgreSQL / Storage | 5432, 5433, 5434, 5435 |
| PgBouncer / Patroni | 6432, 8008 |
| Nascent / etcd | 2379, 2380 |

이 포트는 Sidecar의 할당 예시다. 기능별 시작 여부, 바인딩 및 IPC Broker 경로는 설치 버전과 구성에 따라 달라진다. 모든 포트를 노드 간 또는 외부 방화벽에 일괄 개방하지 않는다. Sidecar 간 통신에는 관리 포트 8089를 이용하는 경로도 존재한다.

---

## 2. 통신 방향과 방화벽 설계

상태 기반(Stateful) 방화벽에서는 새로운 연결을 개시하는 노드에서 목적지의 리스닝 포트로 접근을 허용한다. 정상 연결의 응답 트래픽은 연결 상태를 통해 허용된다. 두 노드가 각각 새 연결을 시작해야 한다면 양방향 개시 정책이 필요하다.

![Splunk 분산 환경의 주요 포트 및 연결 개시 방향](/images/splunk/ch02-2-7-network-ports-and-tls-fig01.svg)

*그림 1. 관리·수집·색인·검색 계층의 대표적인 연결 방향과 포트. 상세 연결은 아래 매트릭스를 기준으로 검토한다.*

### 2.1. 방화벽 매트릭스

| 구간 | 출발지 | 목적지 | 목적지 포트 | 목적 |
| :--- | :--- | :--- | :--- | :--- |
| Web | 사용자 | Web LB | TCP 443 | HTTPS 접속 |
| Web 백엔드 | Web LB | SHC Member | TCP 8000 | Web 요청 전달 |
| S2S | UF/HF | IDX 또는 중간 HF | TCP 9997 | 로그 전송 |
| Syslog | 로그 발생 장비 | Syslog Collector | UDP/TCP 514 또는 TCP 6514 | Syslog 수집 |
| HEC | 외부 앱/Collector | HEC LB 또는 HEC 수신 노드 | TCP 443/8088 | HTTPS 이벤트 전송 |
| HEC 백엔드 | HEC LB | HEC 수신 HF/IDX | TCP 8088 | 이벤트 전달 |
| DS | Deployment Client | DS | TCP 8089 | Phone Home 및 App 다운로드 |
| 분산 검색 | SH/SHC Member | Search Peer | TCP 8089 | 검색 요청 및 Knowledge Bundle |
| IDX 제어 | IDX Peer | CM | TCP 8089 | 등록·Heartbeat 등 |
| IDX 제어 | CM | IDX Peer | TCP 8089 | 관리·제어 요청 |
| 검색 안내 | SH/SHC Member | CM | TCP 8089 | Peer 목록 및 Generation |
| Discovery | UF/HF | CM | TCP 8089 | 수신 대상 목록 조회 |
| Bucket 복제 | IDX Peer | 다른 IDX Peer | TCP 9887 | 양방향 개시 가능 |
| SHC 배포 | Deployer | SHC Member | TCP 8089 | Bundle 배포 |
| SHC 다운로드 | SHC Member | Deployer | TCP 8089 | Bundle 가져오기 |
| SHC 관리 | SHC Member | 다른 SHC Member | TCP 8089 | Captain 조율 및 런타임 설정 복제 |
| SHC 아티팩트 | SHC Member | 다른 SHC Member | TCP 9100 | 아티팩트 복제 |
| KV Store(기존) | SHC Member | 다른 SHC Member | TCP 8191 | MongoDB Replica Set |
| 라이선스 | License Peer | LM | TCP 8089 | 라이선스 상태 및 사용량 보고 |
| 관제 | MC | 관리 대상 Enterprise | TCP 8089 | 관리 정보 및 분산 검색 |

실제 방화벽 신청서에는 출발지·목적지 IP 또는 보안 그룹, 프로토콜, 목적지 포트, 서비스 이름, 허용 기간과 승인 담당자를 기록한다. 이 표는 전체 환경에 적용하는 일괄 허용 규칙이 아니다.

### 2.2. 자주 혼동하는 연결 방향

- DS의 Phone Home은 Forwarder가 시작한다. DS 응답을 위해 별도의 역방향 신규 연결 허용이 항상 필요한 것은 아니다.
- CM과 Peer는 관리 통신을 상호 수행한다. 클러스터 구성 요구사항에 맞춰 관리 포트를 허용한다.
- Deployer의 관리자 주도 Bundle 배포에는 멤버가 Deployer에서 파일을 가져오는 경로도 포함된다. Push라는 이름만 보고 한 방향만 개방하지 않는다.
- MC의 Forwarder 관제는 주로 Indexer에 저장된 내부 지표를 활용한다. 모든 UF의 관리 포트를 MC에 개방해야 하는 것은 아니다.

DNS, NTP 및 인증서 폐기 상태 확인 등 외부 의존 통신은 조직의 서비스 구성에 맞춰 별도로 검토한다.

---

## 3. TLS 암호화와 인증서 관리

TLS(Transport Layer Security)는 전송 중 데이터의 기밀성과 무결성을 보호한다. CA 신뢰 검증과 호스트명 검증을 함께 적용하면 클라이언트가 올바른 서버에 연결하는지 확인할 수 있다. 서버가 클라이언트 인증서까지 검증하는 방식은 상호 TLS(mTLS)다.

Splunk 기본 인증서는 초기 통신을 위한 인증서다. 기본 CA 및 인증서의 신뢰 특성을 고려하여 운영 환경에서는 조직이 관리하는 PKI 또는 신뢰할 수 있는 공인 CA의 인증서로 교체한다. 모든 인스턴스가 동일한 개인키를 사용한다고 가정하지 않는다. 기본 TLS 암호화 활성 여부와 상대 인증서 검증 여부는 구간과 버전에 따라 다르다.

![네 가지 TLS 구간과 결합 PEM 인증서 파일 구성](/images/splunk/ch02-2-7-network-ports-and-tls-fig02.svg)

*그림 2. Web, S2S, HEC, 관리 및 복제 통신의 TLS 설정 위치와 대표적인 결합 PEM 구성.*

### 3.1. 네 가지 TLS 적용 구간

| 구간 | 설정 위치 | 주요 확인 사항 |
| :--- | :--- | :--- |
| Web/LB | SH의 web.conf [settings] | HTTPS, 서버 인증서, LB 백엔드 TLS |
| S2S | 수신 inputs.conf / 송신 outputs.conf | TLS 활성화, CA 및 서버 이름 검증 |
| HEC | inputs.conf [http], server.conf | HTTPS, 토큰, 관리 TLS 설정 |
| 관리·복제 | server.conf 및 기능별 설정 | 관리 TLS, 복제 포트 TLS, 신뢰 관계 |

관리 포트에 TLS가 적용되었다고 해서 S2S 및 Bucket 복제까지 자동으로 암호화된 것은 아니다. Indexer Cluster의 TLS 복제 포트는 `[replication_port-ssl://9887]`처럼 별도로 구성할 수 있다. SHC 아티팩트와 KV Store 역시 각 버전의 보안 요구사항을 확인해야 한다.

### 3.2. PEM 파일과 신뢰 체인

PEM은 인증서 또는 키를 텍스트 형태로 저장하는 형식이다. Splunk에서 사용하는 대표적인 결합 PEM 파일 구성은 다음과 같다.

```text
-----BEGIN CERTIFICATE-----
(서버 인증서)
-----END CERTIFICATE-----
-----BEGIN ENCRYPTED PRIVATE KEY-----
(서버 개인키: 학습용 표시)
-----END ENCRYPTED PRIVATE KEY-----
-----BEGIN CERTIFICATE-----
(중간 CA 인증서)
-----END CERTIFICATE-----
-----BEGIN CERTIFICATE-----
(루트 CA 인증서: 필요한 경우)
-----END CERTIFICATE-----
```

실제 결합 파일은 해당 기능의 공식 인증서 준비 절차를 따른다. 서버 인증서와 중간 CA의 순서는 발급 체인 순서에 맞춘다. 별도의 신뢰 저장소에 사용하는 CA 파일에는 개인키를 포함하지 않는다. `sslRootCAPath`에는 신뢰할 CA 인증서 묶음을 지정한다.

서버 인증서의 SAN에는 실제 접속에 사용하는 DNS 이름 또는 IP 주소가 포함되어야 한다. 인증서의 용도(EKU)도 서버 또는 클라이언트 인증 목적에 맞아야 한다. 개인키는 해당 서비스 계정만 읽을 수 있도록 최소 권한을 적용한다.

### 3.3. 관리 포트 및 S2S 구성 예시

다음 설정은 새 실습 환경의 구성 조각이다. 운영 변경 전에는 기존 인증서, CA 신뢰 관계 및 설정을 백업하고 각 연결 상대의 인증서 준비 여부를 확인한다. Splunk Enterprise 10.4 이상에서 TLS 1.2와 1.3이 기본 허용 버전이며, 구버전 Forwarder와의 호환성은 별도 검증한다.

```ini
# Enterprise 노드별 server.conf
[sslConfig]
enableSplunkdSSL = true
serverCert = $SPLUNK_HOME/etc/auth/mycerts/node-combined.pem
sslPassword = REPLACE_WITH_KEY_PASSPHRASE
sslRootCAPath = $SPLUNK_HOME/etc/auth/mycerts/trusted-ca.pem
sslVersions = tls1.2,tls1.3
sslVerifyServerCert = true
sslVerifyServerName = true
```

각 노드의 인증서 파일은 해당 노드의 이름에 맞는 것으로 준비한다. 관리 포트의 검증을 활성화하기 전에 분산 환경의 모든 통신 상대가 올바른 인증서를 제시하는지 확인한다. 암호화된 개인키에 필요한 암호는 안전하게 설정하며 위 값은 자리표시자다.

```ini
# 수신 Indexer의 inputs.conf
[splunktcp-ssl:9997]
disabled = 0

[SSL]
serverCert = $SPLUNK_HOME/etc/auth/mycerts/idx-01-combined.pem
sslPassword = REPLACE_WITH_KEY_PASSPHRASE
sslVersions = tls1.2,tls1.3
requireClientCert = false
```

`requireClientCert = false`는 서버 인증 방식의 예시다. 클라이언트 인증까지 요구하는 mTLS 환경에서는 클라이언트 인증서, 키, 신뢰 CA 및 이름 검증 정책을 별도로 구성한다. 같은 포트에 기존 평문 리스너가 있다면 충돌을 방지해야 한다.

```ini
# 송신 Forwarder의 server.conf
[sslConfig]
sslRootCAPath = $SPLUNK_HOME/etc/auth/mycerts/trusted-ca.pem
```

```ini
# 송신 Forwarder의 outputs.conf
[tcpout]
defaultGroup = prod_indexers_tls

[tcpout:prod_indexers_tls]
server = idx-01.example.com:9997, idx-02.example.com:9997
useSSL = true
sslVersions = tls1.2,tls1.3
sslVerifyServerCert = true
sslVerifyServerName = true
```

`useSSL`을 명시하여 TLS 전송을 선택한다. CA 경로는 최신 권장 위치인 `server.conf [sslConfig]`에 지정한다. 호스트명 검증에는 실제 접속 이름과 인증서 SAN이 일치해야 한다. 추가 CN/SAN 허용 목록이 필요한 경우 각 서버별 설정과 검증 조건을 공식 문서에서 확인한다.

평문 수신에서 TLS로 전환할 때 별도 임시 포트를 사용할 수 있으나 Indexer Discovery의 수신 포트 제약과 기존 Forwarder 설정을 고려하여 단계적으로 변경한다.

### 3.4. Web 및 HEC 설정 예시

```ini
# Web 활성 Search Head의 web.conf
[settings]
enableSplunkWebSSL = true
serverCert = $SPLUNK_HOME/etc/auth/mycerts/web-chain.pem
privKeyPath = $SPLUNK_HOME/etc/auth/mycerts/web-key.pem
sslVersions = tls1.2,tls1.3
```

Web은 인증서 체인과 개인키를 별도 경로로 지정한다. 암호화된 키를 사용하는 경우 `web.conf`의 `sslPassword` 지원 여부와 관리 포트의 클라이언트 인증 제약을 설치 버전에서 확인한다. 위 예시는 별도로 보호한 암호 없는 키 파일을 가정한다.

```ini
# HEC 수신 노드의 splunk_httpinput/local/inputs.conf
[http]
enableSSL = 1
port = 8088
```

HEC 활성화 및 토큰 설정은 별도로 필요하다. HEC는 splunkd 관리 서버의 TLS 설정과 연계되므로 `enableSSL`만으로 독립적인 암호화 구성을 완료할 수 있다고 판단하지 않는다. 클라이언트와 LB 백엔드의 인증서 검증 및 토큰 권한도 확인한다.

---

## 4. 네트워크 및 TLS 검증

### 4.1. 리스닝 포트와 연결 도달성

수신 노드에서 실제 포트와 바인딩 주소를 확인한다.

```bash
sudo ss -lntup | grep -E ':(514|6514|8000|8065|8088|8089|8191|9997|9887|9100)([[:space:]]|$)'
```

연결을 시작하는 노드에서 DNS와 TCP 연결을 확인한다.

```bash
getent hosts idx-01.example.com
nc -zv idx-01.example.com 9997
nc -zv cm-01.example.com 8089
```

TCP 연결 성공은 리스너에 도달했다는 의미다. TLS 인증과 Splunk 프로토콜의 정상 동작까지 확인한 것은 아니다. UDP에는 TCP 연결 테스트를 그대로 적용할 수 없다.

### 4.2. TLS 핸드셰이크 및 인증서 확인

Forwarder에서 목적지 인증서의 체인과 호스트명을 함께 검증한다. CA 파일 경로는 해당 Forwarder의 실제 설치 경로에 맞춘다.

```bash
openssl s_client \
  -connect idx-01.example.com:9997 \
  -servername idx-01.example.com \
  -CAfile /opt/splunkforwarder/etc/auth/mycerts/trusted-ca.pem \
  -verify_hostname idx-01.example.com \
  -verify_return_error -showcerts </dev/null
```

협상된 TLS 버전, 인증서 체인과 검증 결과를 확인한다. `-showcerts`만으로는 신뢰 체인과 호스트명 검증 성공을 보장할 수 없다. mTLS 리스너라면 승인된 테스트용 클라이언트 인증서와 키가 추가로 필요하다.

```bash
# 인증서가 위치한 수신 노드에서 실행
openssl x509 -in /opt/splunk/etc/auth/mycerts/idx-01-combined.pem \
  -noout -subject -issuer -dates -ext subjectAltName

# 30일 이내 만료 여부 (종료 코드 확인)
openssl x509 -in /opt/splunk/etc/auth/mycerts/idx-01-combined.pem \
  -noout -checkend 2592000
```

`-checkend 2592000`은 30일을 초 단위로 지정한다. 인증서가 그 기간 안에 만료된다면 0이 아닌 종료 코드가 반환된다. 만료 알림과 갱신 절차에 활용할 수 있다.

### 4.3. 설정과 애플리케이션 상태 검증

```bash
# 각 Enterprise 노드의 적용 예정 설정 확인
/opt/splunk/bin/splunk btool server list sslConfig --debug

# Forwarder의 송신 설정과 연결 상태 확인
/opt/splunkforwarder/bin/splunk btool outputs list --debug
/opt/splunkforwarder/bin/splunk list forward-server

# 수신 노드에서 TLS 관련 내부 로그 확인
grep -iE 'ssl|tls|certificate|x509|handshake' \
  /opt/splunk/var/log/splunk/splunkd.log | tail -n 30
```

btool은 디스크에 있는 설정의 병합 결과를 보여 준다. 실행 중인 프로세스에 반영되었는지는 실제 연결 및 로그로 확인한다. 설정 출력에 인증 정보가 포함될 수 있으므로 외부 공유 전 반드시 확인한다.

Forwarder의 Active 연결, 신규 테스트 이벤트 검색, DS Phone Home, CM/SHC 상태, HEC 응답 및 각 통신 경로를 변경 범위에 맞춰 검증한다.

### 4.4. TLS 장애 증상

| 증상 | 가능한 원인 | 확인 방법 |
| :--- | :--- | :--- |
| 연결 거부 | 리스너 미기동 또는 거부 정책 | ss, nc, 서비스 상태 |
| 연결 시간 초과 | 방화벽 차단, 라우팅 문제 | 출발지 기준 경로 확인 |
| wrong version number | 평문과 TLS 혼용 | 수신 stanza와 useSSL 확인 |
| protocol version / handshake failure | TLS 버전·암호군·인증 조건 불일치 | 양쪽 설정 및 핸드셰이크 로그 |
| certificate verify failed | 신뢰 CA 누락, 체인 단절, 만료 | CA 파일, 체인, 유효기간 확인 |
| hostname mismatch | 접속 이름과 SAN 불일치 | DNS 및 SAN 확인 |

인증서 오류가 발생했을 때 검증을 끄는 방식으로 정상화하지 않는다. 인증서 발급과 신뢰 체인을 바로잡고 변경을 검증한다. 인증서 교체는 만료 전 계획하고 CA 갱신 시 필요한 중첩 신뢰 기간, 노드별 순차 변경과 롤백 계획을 준비한다.

위 명령과 설정은 공식 문서를 바탕으로 구성한 예시이며 실제 Splunk 분산 환경에서 실행한 결과는 아니다.

---

## 핵심 내용 정리

포트는 연결 목적과 리스닝 위치를 나타내며 방화벽 정책은 연결을 시작하는 출발지를 기준으로 설계한다. TLS는 통신 구간별로 적용하고 서버 인증서의 신뢰 체인과 호스트명을 검증한다. 클러스터 복제 및 Sidecar 포트는 제품 버전과 기능별 요구사항을 확인해야 한다.

**관련 글:** [Splunk 분산 환경의 관리 서버](/posts/00-splunk-learning/ch02-2-4-management-servers/) · [Search Head Cluster의 구조와 동작 원리](/posts/00-splunk-learning/ch02-2-6-search-head-cluster/)

## 참고 자료

- [Splunk 네트워크 포트 및 구성 요소](https://help.splunk.com/?resourceId=Splunk_InheritedDeployment_Ports)
- [Splunk Enterprise 10.6 — TLS 보안 개요](https://help.splunk.com/en/splunk-enterprise/administer/manage-users-and-security/10.6/secure-splunk-platform-communications-with-transport-layer-security-certificates/introduction-to-securing-the-splunk-platform-with-tls)
- [TLS 인증서 준비](https://help.splunk.com/en/splunk-enterprise/administer/manage-users-and-security/10.6/secure-splunk-platform-communications-with-transport-layer-security-certificates/how-to-prepare-tls-certificates-for-use-with-the-splunk-platform)
- [S2S TLS 구성](https://help.splunk.com/en/splunk-enterprise/administer/manage-users-and-security/10.6/secure-splunk-platform-communications-with-transport-layer-security-certificates/configure-splunk-indexing-and-forwarding-to-use-tls-certificates)
- [관리 통신 TLS 구성](https://help.splunk.com/en/splunk-enterprise/administer/manage-users-and-security/10.6/secure-splunk-platform-communications-with-transport-layer-security-certificates/configure-tls-certificates-for-inter-splunk-communication)
- [인증서 호스트명 검증](https://help.splunk.com/en/splunk-enterprise/administer/manage-users-and-security/10.6/secure-splunk-platform-communications-with-transport-layer-security-certificates/configure-tls-certificate-host-name-validation-for-secured-connections-between-splunk-software-components)
- [TLS 프로토콜 버전 구성](https://help.splunk.com/en/splunk-enterprise/administer/manage-users-and-security/10.6/secure-splunk-platform-communications-with-transport-layer-security-certificates/configure-tls-protocol-version-support-for-secure-connections-between-splunk-platform-instances)
- [Splunk Web TLS](https://help.splunk.com/en/splunk-enterprise/administer/manage-users-and-security/10.6/secure-splunk-platform-communications-with-transport-layer-security-certificates/configure-splunk-web-to-use-tls-certificates)
- [HEC 설정](https://help.splunk.com/en/splunk-enterprise/get-started/get-data-in/10.6/get-data-with-http-event-collector/set-up-and-use-http-event-collector-with-configuration-files)
- [Sidecar 설정 및 포트](https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/10.6/splunk-sidecars/sidecar-configuration-settings)
- [Sidecar 간 통신](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/splunk-sidecars/inter-sidecar-communication)
- [server.conf](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/server.conf)
- [inputs.conf](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/inputs.conf)
- [outputs.conf](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/outputs.conf)
- [web.conf](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/web.conf)
