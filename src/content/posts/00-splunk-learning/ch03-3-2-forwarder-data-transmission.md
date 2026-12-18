---
title: "Forwarder와 데이터 전송 원리"
description: "UF와 HF의 파이프라인 처리 범위, Raw·Cooked 데이터의 차이, AutoLB와 선택 라우팅, 큐 및 Indexer Acknowledgment의 동작과 설정 검증 방법을 정리한다."
category: 00-splunk-learning
publishedAt: "2026-12-17T14:06:34+09:00"
chapter: 3
section: 2
tags: [Splunk, UniversalForwarder, HeavyForwarder, CookedData, AutoLB, S2S, outputs_conf]
draft: false
---

## 개요

앞선 편에서는 파일 모니터, 스크립트, 네트워크, HEC, 메트릭, Add-on 등 대표적인 데이터 수집 방식을 살펴보았다. 수집된 데이터가 중앙 Indexer에 도달하기까지는 전송 대상 선택, 파싱 위치, 큐 적체 및 장애 복구를 함께 고려해야 한다.

예를 들어 HF에서 이미 파싱한 로그의 줄바꿈 규칙을 downstream Indexer에 설정하거나, 지속적으로 기록되는 대용량 파일의 전송이 특정 Indexer에 집중될 수 있다. 이 글에서는 Splunk Enterprise 및 Universal Forwarder 10.6을 기준으로 이러한 문제의 원인과 검증 방법을 설명한다. 호스트명, 인덱스명, 설정과 구성도는 학습용 가상 예시다.

---

## 1. Universal Forwarder와 Heavy Forwarder의 처리 범위

Forwarder는 일반적으로 Splunk-to-Splunk(S2S) 프로토콜로 수신 노드에 데이터를 전달한다. TCP 9997은 흔히 사용하는 수신 포트 예시이며 수신 측에서 활성화해야 한다. 이 글은 S2S 전송을 중심으로 설명한다.

![UF와 HF의 파이프라인 처리 범위 및 전송 데이터 비교](/images/splunk/ch03-3-2-forwarder-data-transmission-fig01.svg)

*그림 1. 일반 파일 입력을 기준으로 UF는 비파싱 Cooked 데이터를, HF는 파싱 완료 Cooked 데이터를 전송한다. 일부 입력 및 별도 처리 규칙은 예외가 있다.*

### 1.1. Universal Forwarder (UF)

UF는 데이터 수집과 전달에 필요한 최소한의 처리를 수행하도록 설계되었다.

- 일반 파일 입력에서는 원문을 읽고 host, source, sourcetype, index 등의 메타데이터를 부여한 뒤 S2S로 전달한다. 비파싱 데이터 블록은 약 64KB 단위로 설명할 수 있으나 모든 입력의 읽기 크기와 실제 네트워크 패킷 크기를 의미하지 않는다.
- 일반적인 이벤트 파싱과 Index-time 정규식 변환은 첫 번째 파싱 노드에서 실행된다. UF에도 구조화 입력의 `INDEXED_EXTRACTIONS`, 전송 시 안전한 경계를 찾는 `EVENT_BREAKER` 등 제한적인 처리 기능이 있다.
- UF에는 Enterprise의 내장 Python 런타임이 포함되지 않는다. 외부 인터프리터를 사용하는 스크립트 입력은 실행 환경을 따로 준비할 수 있다.

UF의 처리량이 제한되는 경우 `limits.conf`의 `[thruput]` 스탠자에 있는 `maxKBps`를 확인한다. 10.6의 설정 명세에도 UF 기본값은 256KB/s, Enterprise 기본값은 0(제한 없음)으로 설명되어 있다. 이는 단순한 네트워크 링크 속도 제한과 동일하지 않으며 실제 적용값은 설치된 App의 설정에 따라 달라질 수 있다.

```bash
/opt/splunkforwarder/bin/splunk btool limits list thruput --debug
```

제한이 병목으로 확인되고 CPU·네트워크 및 수신 용량이 충분한 경우, 관리되는 App의 `local/limits.conf`에서 다음처럼 변경할 수 있다.

```ini
[thruput]
maxKBps = 0
```

0은 해당 제한을 제거한다는 의미다. 모든 UF에서 무조건 변경하는 대신 업무 서버와 수집 계층의 부하를 평가한다.

### 1.2. Heavy Forwarder (HF)

HF는 Splunk Enterprise 인스턴스를 포워딩 역할로 구성한 것이다. 일반적인 직접 입력 또는 UF의 비파싱 입력을 받아 이벤트 경계 구분, 타임스탬프 추출, 마스킹, 필터링 및 라우팅 등을 수행할 수 있다.

개념적으로 Input → Parsing → Merging → Typing → 전송 순서로 이해할 수 있다. 이 과정에서 목적지 인덱스와 이벤트 메타데이터가 결정된다. 로컬 인덱싱 없이 전달하도록 구성하면 디스크에 업무 데이터를 별도로 저장하지 않고 파싱 완료 이벤트를 Indexer로 보낸다. HF가 이미 파싱된 입력을 받는 경우에도 전통적인 파싱 단계를 반복하지 않는다는 점을 기억한다.

---

## 2. Raw Data와 Cooked Data

Splunk의 전송 형식과 이벤트의 파싱 여부는 서로 다른 개념이다. 공식 문서에서 Cooked Data는 Splunk의 메타데이터가 포함된 전송 데이터를 의미하며 비파싱(Unparsed)과 파싱 완료(Parsed) 형식을 모두 포함한다.

### 2.1. Unparsed Cooked Data — 일반 UF 전송

UF는 보통 `sendCookedData = true` 상태로 비파싱 데이터를 보낸다. 수신하는 HF 또는 Indexer가 해당 데이터의 이벤트 경계를 결정하고 시간 추출 및 Index-time 변환을 수행한다.

따라서 일반 로그의 `LINE_BREAKER`, `TIME_FORMAT`, `SEDCMD`, `TRANSFORMS-*` 설정은 첫 번째 파싱 노드에 배치한다. UF의 `EVENT_BREAKER`는 전송 대상 전환을 위한 경계 인식 기능이므로 downstream의 실제 이벤트 파싱 설정도 로그 형식에 맞게 구성한다.

### 2.2. Parsed Cooked Data — 일반 HF 전송

HF가 파싱한 이벤트에는 이벤트 경계, 타임스탬프 및 처리된 데이터가 포함된다. downstream Indexer는 일반적인 파싱을 다시 수행하지 않고 저장 단계로 진행한다.

> **설정 배치 시 주의:** HF에서 이미 처리된 데이터의 전통적인 `TRANSFORMS-*` 규칙이나 줄바꿈 설정을 Indexer에서 다시 실행하려고 하면 의도한 결과를 얻을 수 없다. 다만 Ingest Actions의 `RULESET-*`은 HF와 downstream Indexer 등 여러 처리 계층에서 적용할 수 있다. 데이터의 실제 입력 경로와 적용할 설정의 종류를 구분해야 한다.

### 2.3. Raw Data — 메타데이터 없는 전송

비-Splunk TCP 수신 시스템에 원문을 전달할 때 `outputs.conf`의 대상 그룹에서 `sendCookedData = false`를 사용할 수 있다. 이 경우 Splunk의 전송 메타데이터가 포함되지 않는다. HF가 이미 마스킹하거나 변환한 본문은 해당 처리 결과일 수 있으므로 최초 원문이 그대로 복원된다고 생각해서는 안 된다.

일반 S2S 전송에서는 기본 Cooked 형식을 유지한다. 서드파티 수신기의 TCP 또는 Syslog 프로토콜 및 메시지 프레이밍 요구사항을 별도로 확인한다.

| 항목 | UF (일반 입력) | HF (파싱 완료 입력) | Raw 전송 |
| :--- | :--- | :--- | :--- |
| 전송 형식 | Unparsed Cooked | Parsed Cooked | S2S 메타데이터 없음 |
| 일반 이벤트 파싱 | 다음 파싱 노드 | HF에서 수행 | 수신 시스템에 따름 |
| 전통적 Index-time 규칙 | HF 또는 Indexer | 첫 파싱 HF | 수신 경로별 확인 |
| 주 용도 | 경량 수집 | 전처리 및 중계 | 외부 TCP 수신기 연동 |

---

## 3. 데이터 전달 경로와 전송 제어

![직접 전송, 중간 Forwarder, 선택 라우팅 및 ACK 처리 구조](/images/splunk/ch03-3-2-forwarder-data-transmission-fig02.svg)

*그림 2. 세 가지 전달 경로와 useACK가 활성화된 S2S 전송의 확인 응답 흐름. 큐와 재전송은 데이터 유실 위험을 완화하지만 무손실을 보장하지 않는다.*

### 3.1. 대표 전달 경로

| 경로 | 활용 목적 | 설계 주의사항 |
| :--- | :--- | :--- |
| UF → Indexer | 일반적인 직접 수집 | 다수 수신기와 연결 정책 |
| UF → 중간 UF/HF → Indexer | 망 분리·집결·HF 전처리 | 중간 계층 용량 및 장애 우회 |
| 선택 라우팅·복제 | 운영·보안 등 목적지 분리 | 출력 그룹별 장애와 중복 저장 |

직접 전송은 중간 계층의 병목과 추가 장애 지점을 줄인다. 중간 수집 계층이 필요한 경우에는 복수 노드와 장애 전환 경로를 준비한다. 중간 UF는 기본적으로 전달 역할을 담당하며, 중간 HF는 일반 이벤트 파싱·필터링 등을 추가 수행할 수 있다.

선택 라우팅은 `outputs.conf`의 출력 그룹과 `inputs.conf`의 `_TCP_ROUTING`을 연결하여 입력 단위로 목적지를 지정한다. 이벤트 내용에 따른 라우팅은 지원되는 파싱 노드의 `props.conf`와 `transforms.conf`를 이용한다. 복수 출력 그룹을 쉼표로 지정하면 데이터 복제(Cloning)가 이루어질 수 있다. 동일한 데이터를 저장하는 두 그룹의 라이선스와 저장 비용 및 장애 시 큐 영향을 검토한다.

### 3.2. AutoLB와 데이터 편향

현행 S2S 포워딩에서는 출력 그룹 내 수신 대상에 자동 부하 분산을 사용한다. `autoLB = true`를 별도로 지정하는 구형 예제와 달리 현재 구성은 서버 목록과 부하 분산 조건을 설정한다.

`autoLBFrequency`의 기본값은 30초다. UF는 해당 주기에 수신 대상을 무작위로 선택하지만 안전한 데이터 경계 등의 조건에 따라 실제 전환 시점이 달라질 수 있다. `autoLBVolume`은 전송량을 기준으로 대상을 선택할 수 있게 하며 기본값 0은 해당 기능을 비활성화한다. Indexer Cluster에서는 Indexer Discovery를 통해 CM에서 Peer 목록을 받아 사용할 수도 있다.

대용량 파일이 계속 기록되어 안전한 전환 지점이 드물면 특정 수신기에 전송이 집중될 수 있다. 이때 UF에서 `EVENT_BREAKER_ENABLE`과 `EVENT_BREAKER`를 로그 형식에 맞게 설정한다. 여러 줄에 걸친 이벤트를 한 줄씩 나누는 정규식으로 설정하지 않도록 주의한다.

`forceTimebasedAutoLB = true`는 시간 기준 전환을 강제할 수 있지만 이벤트 경계 분리와 관련된 위험이 있으므로 UF에서는 EVENT_BREAKER 사용을 우선 검토한다. HF의 전송 조건은 처리 방식과 버전별 명세를 확인한다.

AutoLB는 정확한 라운드 로빈이나 실시간 부하에 따른 균등 배분을 보장하지 않는다. 충분한 관찰 기간에 걸쳐 실제 전송량, 활성 연결, 수신 노드 처리량을 함께 확인한다.

### 3.3. Queue와 Backpressure

수신 노드의 처리량이 부족하거나 연결이 끊기면 출력 큐의 데이터가 배출되지 못한다. 큐가 가득 차면 입력 방향으로 역압(Backpressure)이 전달되어 신규 읽기나 처리가 지연될 수 있다.

| 입력 | 적체 발생 시 고려 사항 |
| :--- | :--- |
| File Monitor | 읽기 지연, 파일 체크포인트 및 원본 보존 기간 확인 |
| TCP | 송신 애플리케이션의 버퍼·타임아웃·재시도 확인 |
| UDP | 수신 큐나 커널 버퍼 초과 시 패킷 손실 가능 |
| Scripted Input | 실행 결과의 보관 및 재시도 방식 확인 |

지원되는 입력에서는 `inputs.conf`의 `persistentQueueSize`로 디스크 기반 입력 큐를 구성할 수 있다. 일반 파일 Monitor와 Batch에는 이 기능을 적용하지 않는다.

```ini
# 일반 TCP 입력을 수신하는 전용 수집 노드의 inputs.conf 예시
[tcp://1514]
disabled = 0
persistentQueueSize = 100MB
index = lab_network
sourcetype = lab:network:raw
```

대상 인덱스를 먼저 생성하고 포트·프로토콜·인증 및 수신 경로를 확인한다. 이 예시는 일반 TCP 입력이며 S2S 수신 설정이 아니다. 영구 큐는 입력별로 구성하고 디스크 사용량을 모니터링한다. 메모리와 처리 파이프라인에 남은 데이터는 프로세스 장애 시 손실될 수 있다.

### 3.4. Indexer Acknowledgment (useACK)

일반 TCP 통신의 수신 확인은 Indexer의 파일시스템 기록 성공까지 의미하지 않는다. S2S의 `useACK = true`는 Forwarder가 전송한 블록을 확인 응답이 도착할 때까지 메모리에 보관하도록 한다.

1. Forwarder가 출력 큐의 블록을 전송하고 미확인 블록을 wait queue에서 관리한다.
2. Indexer가 데이터를 처리하여 파일시스템에 기록한 뒤 ACK를 반환한다. 클러스터에서는 복제 및 ACK 정책도 관여한다.
3. ACK를 받은 Forwarder는 해당 블록을 wait queue에서 제거한다.
4. 응답이 누락되면 재연결 및 재전송 조건에 따라 보관한 블록을 다시 보낼 수 있다. 이미 기록된 블록의 ACK만 유실된 경우 중복 이벤트가 발생할 수 있다.

`maxQueueSize = auto`일 때 공식 문서에 설명된 기본 크기는 다음과 같다.

| 구분 | useACK=false | useACK=true |
| :--- | :--- | :--- |
| Output queue | 500KB | 7MB |
| Wait queue | 없음 | 21MB |

wait queue는 출력 큐의 3배 크기로 자동 설정된다. 이는 입력의 persistent queue와 다른 메모리 기반 전송 관리 영역이다. 크기를 변경하거나 ACK를 활성화한 뒤에는 재시작 및 적용 결과를 확인한다.

중간 Forwarder가 있다면 각 전송 구간에서 ACK를 활성화하고 전체 전달 경로가 올바르게 구성되었는지 확인한다. ACK는 전송 중 손실 위험을 줄이지만 Forwarder 자체 장애, 원본 삭제, UDP 수신 전 유실, 중복 재전송까지 모두 해결하지는 못한다.

---

## 4. 설정 예시

### 4.1. 직접 전송: AutoLB + TLS + ACK

UF의 `$SPLUNK_HOME/etc/apps/base_outputs/local/outputs.conf`에 구성하는 예시다. Indexer에 TLS S2S 수신 포트가 설정되어 있고 인증서가 대상 FQDN과 일치한다고 가정한다.

```ini
[tcpout]
defaultGroup = prod_indexers

[tcpout:prod_indexers]
server = idx-01.example.com:9997, idx-02.example.com:9997, idx-03.example.com:9997
autoLBFrequency = 30
useACK = true
maxQueueSize = auto
useSSL = true
sslVerifyServerCert = true
sslVerifyServerName = true
```

UF의 `server.conf`에도 발급 CA의 신뢰 설정을 구성한다.

```ini
[sslConfig]
sslRootCAPath = $SPLUNK_HOME/etc/auth/mycerts/company-root-ca.pem
```

수신 노드의 TLS 설정 및 상호 TLS가 필요한 환경에서는 클라이언트 인증서와 키 설정을 별도로 구성한다. 인증서나 키를 공유 저장소에 올리지 않는다. 전송 암호화의 상세 구성은 [Splunk 네트워크 포트 및 TLS 통신](/posts/00-splunk-learning/ch02-2-7-network-ports-and-tls/)을 참고한다.

### 4.2. HF 선택 라우팅

두 출력 그룹을 정의하고 로컬 인덱싱 없이 전송하는 예시다. 아래 예시의 수신 포트는 격리된 테스트 환경의 평문 S2S이며 운영에서는 앞 절의 TLS와 인증서 검증을 각 그룹에 적용한다.

```ini
# HF: outputs.conf
[indexAndForward]
index = false

[tcpout]
defaultGroup = ops_indexers
indexAndForward = false

[tcpout:ops_indexers]
server = idx-ops-01.example.com:9997, idx-ops-02.example.com:9997
useACK = true

[tcpout:sec_indexers]
server = idx-sec-01.example.com:9997, idx-sec-02.example.com:9997
useACK = true
```

HF가 직접 모니터링하는 보안 로그를 선택 라우팅하려면 다음과 같이 입력을 구성할 수 있다.

```ini
# HF: inputs.conf
[monitor:///var/log/lab/security.log]
disabled = 0
index = sec_idx
sourcetype = lab:security
_TCP_ROUTING = sec_indexers
```

이 입력은 기본 ops_indexers 대신 sec_indexers 그룹을 이용한다. 두 그룹에 같은 데이터를 전송하려면 `_TCP_ROUTING = ops_indexers, sec_indexers`를 지정할 수 있다. 양쪽 수신 노드의 인덱스와 데이터 보존 정책을 먼저 확인한다.

### 4.3. UF의 EVENT_BREAKER 설정

다음은 각 행이 하나의 이벤트인 가상 웹 로그에 적용하는 예시다.

```ini
# UF: props.conf
[lab:nginx:access]
EVENT_BREAKER_ENABLE = true
EVENT_BREAKER = ([\r\n]+)
```

Sourcetype은 실제 입력 설정과 일치해야 한다. 여러 줄 로그에는 로그 구조에 맞는 경계 정규식을 사용한다. Indexer 또는 첫 파싱 HF에서도 해당 Sourcetype에 적합한 줄바꿈·타임스탬프 규칙을 구성한다.

---

## 5. 전송 상태 및 분산 검증

### 5.1. Forwarder 터미널

UF의 기본 설치 경로를 예로 든다. HF에서는 `/opt/splunk` 경로를 사용하거나 실제 SPLUNK_HOME에 맞춘다.

```bash
/opt/splunkforwarder/bin/splunk list forward-server
/opt/splunkforwarder/bin/splunk btool outputs list --debug
/opt/splunkforwarder/bin/splunk btool props list 'lab:nginx:access' --debug

grep 'group=tcpout_connections' /opt/splunkforwarder/var/log/splunk/metrics.log | tail -n 10
grep 'group=queue' /opt/splunkforwarder/var/log/splunk/metrics.log | tail -n 20
grep -iE 'TcpOutputProc|ack|duplicate' /opt/splunkforwarder/var/log/splunk/splunkd.log | tail -n 30
```

Active forwards에는 현재 연결 중인 대상이 표시된다. AutoLB 환경에서 모든 대상이 동시에 Active일 필요는 없다. 대상 목록과 연결 전환, 장기간 inactive 상태를 점검한다.

btool은 병합된 디스크 설정 및 설정 출처를 확인한다. 전송 성공이나 실제 런타임 적용 여부는 로그와 수신 결과를 함께 확인해야 한다. 큐의 blocked 상태가 반복되면 수신기 I/O, ACK 지연, 방화벽 및 회선 병목 등을 조사한다. 로그에 포함된 내부 호스트명·인증 정보는 외부에 공유하지 않는다.

### 5.2. Search Head 검색

```spl
index=web_idx host="web-01.example.com" earliest=-30m latest=now
| stats count by splunk_server
| eventstats sum(count) AS total
| eval pct=round(count/total*100, 1)
| sort - count
```

비클러스터 구성에서는 수신 Indexer별 검색 이벤트 분포를 참고할 수 있다. 다만 이는 이벤트 건수 기준이며 전송 바이트와 다를 수 있다. 단일 UF 또는 짧은 시간 범위에서 3대가 정확히 33%씩 응답해야 하는 것은 아니다.

Indexer Cluster의 `splunk_server`는 검색을 수행한 Peer를 나타낸다. Primary 사본이 재배치되면 최초 수신 Peer와 다를 수 있으므로 이 SPL만으로 AutoLB의 실제 수신 분포를 판정하지 않는다. 수집한 Forwarder의 내부 로그 및 Monitoring Console의 Forwarder·Indexing 화면과 함께 확인한다.

ACK 미수신 재전송, 중복 여부, 파일 체크포인트 및 원천 데이터 수량은 별도로 검증한다. 위 설정과 검색은 학습용 예시이며 실제 Splunk 환경의 실행 결과는 아니다.

---

## 핵심 내용 정리

Forwarder를 이해하려면 S2S의 Cooked 전송 형식과 이벤트 파싱 완료 여부를 구분해야 한다. 일반 UF의 데이터는 첫 파싱 노드에서 처리되며, HF가 이미 파싱한 데이터에는 전통적인 파싱을 반복하지 않는다. 직접 전송, 중간 수집 계층, 선택 라우팅을 환경에 맞게 설계하고 AutoLB, 큐 및 ACK의 동작 범위를 확인한다.

다음 절에서는 File Monitor를 이용한 로그 수집과 파일 체크포인트를 상세히 다룬다.

**관련 글:** [Splunk 인스턴스의 종류와 역할](/posts/00-splunk-learning/ch02-2-2-splunk-instance-roles/) · [Indexer Cluster의 구조와 동작 원리](/posts/00-splunk-learning/ch02-2-5-indexer-cluster/)

## 참고 자료

- [Types of forwarders — Splunk Enterprise 10.6](https://help.splunk.com/en/splunk-enterprise/forward-and-process-data/forwarding-and-receiving-data/10.6/introduction-to-forwarding/types-of-forwarders)
- [outputs.conf — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/outputs.conf)
- [limits.conf — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.1-configuration-file-reference/limits.conf)
- [props.conf — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/props.conf)
- [Differences between RULESET and TRANSFORMS](https://help.splunk.com/en/splunk-enterprise/forward-and-process-data/ingest-actions/differences-between-ruleset-and-transforms-in-the-context-of-heavy-forwarders)
- [Intermediate data routing using universal and heavy forwarders](https://help.splunk.com/en/splunk-enterprise/get-started/splunk-validated-architectures/getting-data-in-forwarding-and-preprocessing/intermediate-data-routing-using-universal-and-heavy-forwarders)
- [Protect against loss of in-flight data — 9.3](https://help.splunk.com/en/splunk-enterprise/forward-and-process-data/forwarding-and-receiving-data/9.3/perform-advanced-configuration/protect-against-loss-of-in-flight-data)
- [Use persistent queues to help prevent data loss — 10.2](https://help.splunk.com/en/splunk-enterprise/get-started/get-data-in/10.2/improve-the-data-input-process/use-persistent-queues-to-help-prevent-data-loss)
- [Configure Splunk indexing and forwarding to use TLS certificates — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/manage-users-and-security/10.6/secure-splunk-platform-communications-with-transport-layer-security-certificates/configure-splunk-indexing-and-forwarding-to-use-tls-certificates)
- [Route and filter data — 9.4](https://help.splunk.com/en/splunk-enterprise/forward-and-process-data/forwarding-and-receiving-data/9.4/perform-advanced-configuration/route-and-filter-data)
