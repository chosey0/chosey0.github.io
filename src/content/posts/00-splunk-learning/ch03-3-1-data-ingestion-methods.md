---
title: "Splunk 데이터 수집 방식의 종류"
description: "File Monitor, Scripted Input, Network Input, HEC, Metrics, App·Add-on의 수집 경로와 특징을 비교하고 데이터 원천별 선택 기준 및 유입 검증 방법을 정리한다."
category: 00-splunk-learning
publishedAt: "2026-12-17T13:59:38+09:00"
chapter: 3
section: 1
tags: [Splunk, DataIngestion, FileMonitor, ScriptedInput, Syslog, HEC, Metrics]
draft: false
---

## 개요

#02에서는 Splunk 서버와 분산 클러스터의 구조를 살펴보았다. 이제 그 아키텍처로 실제 머신 데이터를 수집할 차례다. Linux 로그 파일, 네트워크 장비의 Syslog, 컨테이너, 클라우드 API, 데이터베이스 및 시계열 수치 지표는 각각 데이터 접근 방식과 제약이 다르다.

수집 방식에 따라 장애 시 데이터 복구 가능성, Forwarder 배치, 파싱 위치와 운영 비용이 달라진다. 이 글에서는 Splunk Enterprise 10.6을 기준으로 대표적인 여섯 가지 수집 방식을 비교한다. 호스트명, 인덱스명 및 명령어는 학습용 가상 예시다.

---

## 1. 대표적인 데이터 수집 방식

File Monitor, Scripted Input, Network Input, HEC는 입력 메커니즘이다. Metrics는 데이터 유형과 저장 방식이며, App과 Add-on은 여러 입력 및 설정을 패키징하여 제공하는 연동 방식이다. 따라서 아래 여섯 분류는 실무 학습을 위한 구분으로 서로 중첩될 수 있다. Windows Event Log, WMI 등 운영체제별 입력도 별도로 존재한다.

Splunk Web의 Settings → Data Inputs 또는 설정 파일을 통해 입력을 구성할 수 있다. 기본 입력 대부분은 `inputs.conf`에 정의되며, Add-on은 자체 설정 파일이나 자격 증명 저장소도 사용할 수 있다. UF는 Splunk Web 없이 CLI나 설정 파일, Deployment Server를 통해 관리한다.

![Splunk 데이터 수집 방식별 수집 계층과 인덱스 연결 구조](/images/splunk/ch03-3-1-data-ingestion-methods-fig01.svg)

*그림 1. 여섯 가지 대표 수집 방식의 일반적인 배치 예시. 저장 경로를 구분하기 위해 Metrics를 맨 아래에 배치했다. HEC와 Metrics는 HF를 거치지 않고 지원되는 Indexer로 직접 수집할 수도 있다.*

### 1.1. File Monitor (파일 및 디렉터리 모니터링)

파일에 기록되는 로그를 지속적으로 읽는 방식이다. 업무 서버에 UF를 설치할 수 있고 로그가 파일로 남는 환경에서 우선 검토한다.

- **동작 원리:** `inputs.conf`의 `[monitor://경로]` 스탠자로 파일이나 디렉터리를 지정한다. Splunk는 fishbucket에 파일 식별에 필요한 CRC 정보와 읽기 위치 등의 체크포인트를 저장한다.
- **적합 대상:** Linux 시스템 로그, Nginx·Apache 접근 로그, Tomcat 애플리케이션 로그.
- **주의사항:** 파일 읽기 권한, 보존 기간, 로테이션 방식 및 중복 모니터링을 확인한다. 체크포인트는 이어 읽기를 지원하지만 파일이 읽히기 전에 삭제되거나 잘리거나 동일한 초기 CRC를 가진 경우 누락·중복이 발생할 수 있다. 로테이션되는 로그에 `crcSalt = <SOURCE>`를 무조건 적용하면 재수집이 발생할 수 있다.

파일 입력은 UF뿐 아니라 HF 및 Splunk Enterprise에서도 사용할 수 있다.

### 1.2. Scripted Input (스크립트 실행 입력)

파일에 남지 않는 명령어 출력이나 API 조회 결과를 주기적으로 수집한다. Splunk가 스크립트를 실행하고 표준 출력(stdout)을 데이터로 받는다.

- **동작 원리:** App의 `bin/`에 스크립트를 두고 `[script://...]` 스탠자에서 실행 주기 `interval`을 초 또는 Cron 표현식으로 지정한다.
- **적합 대상:** `df`, `iostat`, `vmstat`, `ps` 등 OS 상태 스냅샷과 사용자 정의 점검 도구.
- **주의사항:** 서비스 계정의 실행 권한, 종료 시간, 오류 처리, 중복 실행 및 실행 부하를 검토한다. UF에는 Splunk Enterprise의 내장 Python 런타임이 포함되지 않으므로 Python 스크립트에 필요한 외부 인터프리터와 의존성은 별도로 준비해야 한다.

스크립트가 실패하거나 실행 주기 사이의 데이터가 생성되지 않는 상황은 파일 체크포인트만으로 복구할 수 없다. API 폴링에는 별도 체크포인트 및 재시도 로직이 필요할 수 있다.

### 1.3. Network Input (TCP·UDP 및 Syslog)

방화벽, 스위치, 라우터와 같이 에이전트를 설치하기 어려운 장비가 네트워크로 보내는 데이터를 수신한다. Splunk의 일반 네트워크 입력은 `[tcp://포트]` 또는 `[udp://포트]`로 구성할 수 있다. 이 입력은 Forwarder 전송에 쓰는 `[splunktcp://포트]`와 구분한다.

운영 Syslog 수집에서는 Splunk가 UDP 514를 직접 수신하는 구성보다 다음 두 경로를 우선 검토한다.

- rsyslog 또는 syslog-ng로 수신하여 파일에 기록한 후 UF의 File Monitor로 전송.
- SC4S(Splunk Connect for Syslog)에서 수신·분류하고 HEC로 전송.

Linux의 1024 미만 포트는 일반적으로 특권 포트이며 capability 등 예외 설정이 존재한다. 단지 포트 바인딩을 위해 Splunk를 root로 운영하지 않는다.

UDP는 전달 확인과 재전송을 제공하지 않는다. 전용 수집기 및 디스크 버퍼는 수신 이후 장애의 영향을 완화하지만, 수집기에 도착하기 전의 UDP 패킷 손실까지 복구할 수는 없다. 송신 장비가 지원하면 TCP/TLS Syslog를 검토하고 수집기 큐, 디스크, 처리량 및 장애 복구를 설계한다.

### 1.4. HTTP Event Collector (HEC)

HTTP 또는 HTTPS를 통해 애플리케이션이 이벤트를 직접 전송하는 방식이다. 운영에서는 인증 토큰과 데이터를 보호하기 위해 HTTPS를 사용한다.

- **동작 원리:** 일반적으로 TCP 8088에서 HEC를 활성화하고 토큰을 발급한다. 클라이언트는 `Authorization: Splunk <token>` 헤더를 사용한다. `/services/collector/event`는 JSON 이벤트 프로토콜을 사용하며 `/services/collector/raw`는 원문 전송에 사용할 수 있다.
- **적합 대상:** 마이크로서비스, 컨테이너 로깅 수집기, 서버리스 및 클라우드 서비스, SC4S.
- **배치:** HF 또는 Indexer에서 HEC를 수신한다. 로드밸런서는 요청을 실제 HEC 수신 노드로 전달하는 구성 요소다.

HEC의 HTTP 성공 응답과 Indexer Acknowledgment(ACK)는 구분한다. ACK를 활성화하면 클라이언트가 요청 채널을 관리하고 반환된 ackID를 `/services/collector/ack`에서 확인해야 한다. ACK를 기다리는 요청과 재시도 정책을 설계하고 LB 뒤에서 올바른 수신 노드로 ACK 요청이 전달되도록 구성한다. 재시도는 중복 이벤트를 유발할 수 있으므로 정확히 한 번 전송을 보장하는 기능으로 해석하지 않는다.

### 1.5. Metrics (메트릭 데이터 수집)

CPU 사용률, 메모리 점유율, 요청 수, 지연 시간 등 시간에 따라 변하는 수치를 분석하기 위한 방식이다.

Metric Index는 메트릭 이름, 측정값, 타임스탬프와 Dimension(호스트, 환경, 서비스 등)을 기반으로 데이터를 저장한다. StatsD의 TCP·UDP 입력, HEC Metrics, collectd 및 호환되는 OpenTelemetry 연동 경로 등으로 데이터를 가져올 수 있다.

메트릭에 최적화된 `mstats`로 집계하고 `mcatalog`로 메트릭 이름이나 Dimension을 조회한다. Event Index에 일반 로그 형태로 수치를 저장하는 방법도 가능하며 분석 목적에 따라 선택한다. Metric Index의 실제 저장 효율과 검색 성능은 데이터 분포와 Dimension의 카디널리티에 영향을 받는다.

### 1.6. App 및 Technology Add-on (TA)

AWS CloudTrail, Microsoft 365, Okta, 외부 DB 등 제품별 API나 프로토콜을 사용해야 하는 경우 해당 제품을 지원하는 Add-on을 먼저 검토한다.

Add-on에 따라 Modular Input, 인증, 페이징, 체크포인트, 재시도, `props.conf`, `transforms.conf` 및 CIM 매핑 등이 제공될 수 있다. DB 연동에는 Splunk DB Connect와 같은 전용 솔루션도 있다.

Python 및 외부 통신이 필요한 API 수집 App은 일반적으로 전용 HF 등의 지원되는 수집 노드에 배치한다. UF를 지원하는 Add-on도 존재하며, 파싱 구성은 파싱 노드에, 검색 시점 필드 및 CIM 설정은 Search Head에 설치해야 할 수 있다. Splunkbase에 등록되었다는 사실만으로 공식 지원이나 모든 버전의 호환성을 보장하지 않으므로 각 Add-on의 배치 및 지원 문서를 확인한다.

같은 API 수집 입력을 여러 노드에서 독립적으로 활성화하면 중복 수집될 수 있다. 수집기의 이중화는 해당 제품의 체크포인트와 장애 전환 지원에 맞추어 구성한다.

---

## 2. 수집 방식 비교

| 방식 | 데이터 유입 | 대표 진입점 | 일반적인 수집 노드 | 주요 점검 사항 |
| :--- | :--- | :--- | :--- | :--- |
| File Monitor | 파일 읽기 | `[monitor://...]` | UF, HF, Enterprise | 권한·체크포인트·로테이션 |
| Scripted Input | 주기적 실행 | `[script://...]` | UF, HF, Enterprise | 실행 환경·주기·오류 처리 |
| Network | 송신 장비 Push | `[tcp://...]`, `[udp://...]` | Syslog 수집기 또는 지원되는 Splunk 입력 | 패킷 손실·큐·버퍼 |
| HEC | HTTP Push | `[http://...]` 토큰 | HF 또는 Indexer | TLS·토큰·재시도·ACK |
| Metrics | Push 또는 Pull | StatsD, HEC Metrics, TA | 프로토콜별 지원 노드 | Metric Index·Dimension |
| App / Add-on | 제품별 방식 | Modular Input 등 | HF 등 제품별 지원 노드 | 버전·배치·중복 수집 |

File Monitor와 Scripted Input에는 수집을 실행하는 프로세스가 필요하지만 반드시 대상 서버의 UF일 필요는 없다. 네트워크 수신과 HEC에는 원천 장비에 UF를 설치할 필요가 없으며, Metrics와 Add-on의 에이전트 요구 여부는 선택한 연동 방식에 따라 달라진다.

---

## 3. 실무 환경별 수집 방식 선택

![데이터 원천에 따른 수집 방식 선택 흐름도](/images/splunk/ch03-3-1-data-ingestion-methods-fig02.svg)

*그림 2. 메트릭, 로컬 파일·명령, Syslog, 외부 API 및 HTTP Push 조건에 따라 적합한 수집 경로를 검토하는 흐름.*

1. 시계열 수치 자체를 분석해야 한다면 Metric Index와 지원되는 메트릭 수집 경로를 검토한다.
2. 원천 서버에서 파일이나 명령어 출력을 직접 수집할 수 있다면 File Monitor 또는 Scripted Input을 선택한다. 로컬 수집이 가능한 환경이라면 UF가 일반적인 선택지다.
3. 네트워크 장비가 Syslog를 송신한다면 전용 수집기와 파일 모니터 또는 SC4S의 HEC 경로를 검토한다.
4. SaaS, 클라우드 API 및 DB를 주기적으로 조회한다면 지원되는 Add-on이나 DB Connect의 요구사항을 확인한다.
5. 애플리케이션이나 수집기가 HTTP로 전송할 수 있다면 HTTPS HEC를 검토한다. 기존 경로로 수집할 수 없는 경우 원천 시스템의 지원 인터페이스와 네트워크 조건을 다시 조사한다.

여러 경로를 사용할 수 있다면 다음 기준으로 결정한다.

| 기준 | 확인할 질문 |
| :--- | :--- |
| 신뢰성 | 장애 중 데이터를 어디에 보존하며 복구 후 재전송할 수 있는가? |
| 배치 | 원천 서버에 에이전트를 설치할 수 있는가? |
| 보안 | 수집 계정·토큰·TLS 인증서를 어떻게 관리하는가? |
| 확장성 | 최대 유입량과 장애 후 재처리량을 감당할 수 있는가? |
| 유지보수 | 수집기·Add-on 버전과 파싱 규칙을 누가 관리하는가? |

---

## 4. 공통 설정 및 검증

### 4.1. index, sourcetype, 수집 범위

- **index:** 데이터의 목적에 맞는 인덱스를 먼저 생성하고 입력 또는 토큰에서 대상 인덱스를 지정한다. 미지정 시 해당 입력의 기본값이 적용되며 일반 이벤트 입력의 기본 인덱스는 흔히 main이다. 접근 권한과 보존 정책도 확인한다.
- **sourcetype:** 로그 형식에 적합한 표준 Sourcetype 또는 관리되는 사용자 정의 값을 지정한다. Add-on이 정의한 값이나 자동 분류 규칙을 사용할 때에는 해당 제품의 동작을 확인한다.
- **수집 범위:** 불필요한 로그를 원천 설정이나 File Monitor의 `whitelist`, `blacklist`로 제외하는 방안을 검토한다. 이 두 옵션은 파일 경로 필터링에 사용하며 파일 안의 이벤트 내용 필터링과 구분한다. 사용량 기반 라이선스와 저장 비용에도 영향을 줄 수 있다.

예를 들어 업무 서버의 UF에 다음과 같은 학습용 입력을 구성할 수 있다.

```ini
# $SPLUNK_HOME/etc/apps/lab_web_inputs/local/inputs.conf
[monitor:///var/log/nginx/access.log]
disabled = 0
index = web_idx
sourcetype = lab:nginx:access
```

`web_idx`는 Indexer에 미리 만들어 둔 이벤트 인덱스이고, `lab:nginx:access`는 실습용 Sourcetype이다. 실제 형식에 맞는 파싱 설정을 담당 노드에 구성한다. UF의 S2S 전송 설정과 Indexer의 수신 설정은 별도로 필요하다.

### 4.2. 설정과 실행 상태 확인

UF에서 병합된 입력 설정 및 등록된 파일 모니터를 확인한다.

```bash
/opt/splunkforwarder/bin/splunk btool inputs list --debug
/opt/splunkforwarder/bin/splunk list monitor
/opt/splunkforwarder/bin/splunk list forward-server
```

HF 또는 Indexer에서 HEC를 사용하는 경우 Splunk Web의 Settings → Data Inputs → HTTP Event Collector 또는 CLI를 사용한다.

```bash
/opt/splunk/bin/splunk http-event-collector list
```

CLI 인증은 환경에 맞추어 수행한다. 출력에는 토큰 등 민감한 정보가 포함될 수 있으므로 외부 공유 전에 제거한다. btool은 디스크에 있는 설정의 병합 결과를 확인하는 도구이며, 실제 수집 및 전송 성공까지 증명하지는 않는다.

### 4.3. 이벤트 유입 확인 SPL

Search Head에서 대상 인덱스를 검색할 권한이 있는지 확인한다. 다음 검색은 최근 15분의 이벤트 시간 범위에 대해 인덱스와 Sourcetype, 호스트별 건수 및 최신 이벤트 시각을 확인한다.

```spl
| tstats count latest(_time) AS last_event
  where index=web_idx earliest=-15m latest=now
  by index sourcetype host
| eval last_event=strftime(last_event, "%Y-%m-%d %H:%M:%S")
| sort - count
```

`tstats`는 색인된 필드와 tsidx를 활용해 원문 검색보다 효율적으로 집계할 수 있다. 검색 범위를 좁히고 필요한 인덱스만 지정한다. 결과에 없는 호스트는 사전에 정의한 수집 대상 목록과 비교해야 누락 여부를 파악할 수 있다.

`_time`은 이벤트의 시각이다. 방금 들어온 이벤트라도 과거 타임스탬프를 가졌다면 이 검색에 나타나지 않을 수 있다. 실제 적재 시점을 진단할 때는 `_indextime` 또는 인덱스 시간 범위 조건을 이용하고 이벤트 시간 범위도 함께 지정한다.

```spl
index=web_idx earliest=0 latest=now _index_earliest=-15m _index_latest=now
| stats count max(_indextime) AS last_ingest by host sourcetype
| eval last_ingest=strftime(last_ingest, "%Y-%m-%d %H:%M:%S")
```

이 검색은 오래된 이벤트까지 포함할 수 있어 비용이 커질 수 있다. 운영에서는 예상 이벤트 시간 범위를 가능한 한 제한한다. 샘플 이벤트의 원문, 타임스탬프, 호스트, 인덱스 및 파싱 필드도 확인한다.

### 4.4. 메트릭 유입 확인 SPL

`infra_metrics`라는 Metric Index가 존재한다고 가정한다. 메트릭 이름 목록과 최근 수치 데이터를 확인한다.

```spl
| mcatalog values(metric_name) WHERE index=infra_metrics
```

```spl
| mstats avg(_value) AS avg_cpu
  WHERE index=infra_metrics metric_name=cpu.utilization
  earliest=-15m latest=now BY host span=1m
```

`cpu.utilization`은 예시 이름이므로 실제 수집된 Metric Name으로 바꾸어 실행한다. 조회 결과는 수집 주기와 Dimension에 따라 달라진다. 위 명령과 검색은 학습용 예시이며 실제 Splunk 인스턴스에서 실행 검증한 결과는 아니다.

---

## 핵심 내용 정리

Splunk의 수집 경로는 파일 읽기, 스크립트 실행, 네트워크 수신, HTTP 전송 등을 기반으로 한다. Metrics와 Add-on은 이 경로들을 활용할 수 있다. 데이터 원천의 특성과 장애 복구 요구사항에 맞게 수집 방식을 선택하고 인덱스, Sourcetype, 수집 범위 및 실제 유입 상태를 검증하는 것이 안정적인 파이프라인의 출발점이다.

다음 절에서는 UF와 HF가 수집 데이터를 Indexer에 전달하는 방식과 Raw·Cooked 데이터의 의미를 살펴본다.

**관련 글:** [Splunk 인스턴스의 종류와 역할](/posts/00-splunk-learning/ch02-2-2-splunk-instance-roles/) · [Splunk 네트워크 포트 및 TLS 통신](/posts/00-splunk-learning/ch02-2-7-network-ports-and-tls/)

## 참고 자료

- [Splunk Enterprise 10.6 — inputs.conf](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/inputs.conf)
- [Monitor files and directories](https://help.splunk.com/en/splunk-enterprise/get-started/get-data-in/10.6/get-data-from-files-and-directories/monitor-files-and-directories-in-splunk-enterprise-with-splunk-web)
- [How the Splunk platform handles log file rotation (10.2)](https://help.splunk.com/en/splunk-enterprise/get-started/get-data-in/10.2/get-data-from-files-and-directories/how-the-splunk-platform-handles-log-file-rotation)
- [Scripted inputs (10.0)](https://help.splunk.com/en/splunk-enterprise/get-started/get-data-in/10.0/get-other-kinds-of-data-in/get-data-from-apis-and-other-remote-data-interfaces-through-scripted-inputs)
- [Splunk Connect for Syslog — Configuration](https://splunk.github.io/splunk-connect-for-syslog/latest/configuration/)
- [Format events for HTTP Event Collector](https://help.splunk.com/en/splunk-enterprise/get-started/get-data-in/10.6/get-data-with-http-event-collector/format-events-for-http-event-collector)
- [About HEC Indexer Acknowledgment (10.2)](https://help.splunk.com/en/splunk-enterprise/get-started/get-data-in/10.2/get-data-with-http-event-collector/about-http-event-collector-indexer-acknowledgment)
- [Get started with metrics](https://help.splunk.com/en/splunk-cloud-platform/get-data-in/metrics/10.6/introduction-to-metrics/get-started-with-metrics)
- [Best practices for metrics](https://help.splunk.com/en/splunk-cloud-platform/get-data-in/metrics/10.6/work-with-metrics/best-practices-for-metrics)
- [Installing Splunk add-ons](https://help.splunk.com/en/supported-add-ons/about-the-splunk-supported-add-ons/installing-splunk-add-ons)
- [tstats — SPL Search Reference](https://help.splunk.com/en/splunk-enterprise/spl-search-reference/10.6/search-commands/tstats)
