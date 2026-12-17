---
title: "Splunk 인스턴스의 종류와 역할"
description: "Splunk 분산 아키텍처의 핵심 인스턴스 4종(Universal Forwarder, Heavy Forwarder, Indexer, Search Head)의 역할, UF와 HF의 차이, 통신 대상 및 장애 영향을 정리한다."
publishedAt: "2026-12-17T11:20:00+09:00"
category: 00-splunk-learning
chapter: 2
section: 2
tags: ["Splunk", "SplunkArchitecture", "UniversalForwarder", "HeavyForwarder", "Indexer", "SearchHead"]
draft: false
---

## 개요

소규모 테스트 환경에서는 서버 한 대에 Splunk Enterprise를 설치해 데이터 수집, 저장, 검색을 모두 처리할 수 있다. 그러나 대상 서버와 수집량, 동시 검색량이 늘어나면 성격이 다른 워크로드들이 같은 CPU, 메모리, 디스크 I/O를 두고 경합하게 된다.

이 글에서는 Splunk 분산 환경의 **핵심 인스턴스 4종(Universal Forwarder, Heavy Forwarder, Indexer, Search Head)**의 존재 이유와 담당 작업, **UF와 HF의 선택 기준**, **각 인스턴스의 장애 영향**을 정리한다. Splunk Enterprise 10.x의 일반적인 이벤트 수집 및 분산 검색 구성을 기준으로 하며, 호스트명과 구성도는 학습용 가상 예시다.

---

## 1. Splunk가 인스턴스 역할을 분리하는 이유

Splunk의 주요 작업은 **수집·전송(Forwarding)**, **색인·저장(Indexing)**, **검색·시각화(Searching)** 세 계층으로 구분할 수 있다.

- **수집 계층:** 로그가 생성되는 운영 서버에 배포되므로 업무 애플리케이션에 미치는 리소스 영향을 줄이고 안정적인 전달 경로를 확보해야 한다.
- **색인·저장 계층:** 데이터를 파싱·압축·색인하고 저장된 이벤트를 검색하므로 CPU, 디스크 IOPS, 저장 용량이 중요하다.
- **검색·시각화 계층:** 동시 검색, 결과 병합, 대시보드 및 예약 검색 처리를 위해 충분한 CPU·메모리와 검색 작업 저장 공간이 필요하다.

역할을 분리하면 수집량과 검색량에 따라 계층별로 확장할 수 있다. 다만 동시 검색이 늘어날 때는 Search Head뿐 아니라 실제 데이터를 검색하는 Indexer의 부하도 함께 평가해야 한다.

![Universal Forwarder, Heavy Forwarder, Indexer, Search Head의 역할과 계층 구성도](/images/splunk/ch02-2-2-splunk-instance-roles-fig01.svg)

*그림 1. 수집 계층(UF·HF), 저장·색인 계층(Indexer), 검색·표현 계층(Search Head)의 역할과 통신 흐름. 포트는 일반적인 구성 예시다.*

---

## 2. 데이터 수집 계층: Universal Forwarder vs Heavy Forwarder

운영 서버에서 발생한 로그를 중앙 Indexer로 전달하는 역할을 Forwarder가 담당한다. 수집 방식과 전처리 요구에 따라 UF 또는 HF를 배치한다.

### 2.1. Universal Forwarder (UF) — 경량 표준 수집기

**Universal Forwarder**는 데이터 수집 및 전달에 필요한 기능을 중심으로 구성한 별도 패키지(`splunkforwarder`)다.

- **필요한 이유:** 웹 서버, DB 서버, WAS 등 업무 서버에 설치되므로 기존 서비스에 미치는 리소스 영향을 낮추기 위해 사용한다.
- **담당 작업:** 파일 모니터링, 지원되는 스크립트 및 입력 실행, `host`, `source`, `sourcetype` 등 메타데이터 부여 후 수신 노드로 전달한다.
- **핵심 제약:** 일반적인 전체 이벤트 파싱, 내용 기반 라우팅·마스킹, 로컬 인덱싱 및 검색 기능을 제공하지 않는다. Splunk Web과 번들 Python 런타임도 제공하지 않는다. 다만 구조화 입력의 인덱스 시점 필드 추출이나 제한적인 이벤트 분리 등 지원되는 예외가 있다.

일반 파일 입력에서 UF는 비파싱 데이터를 보내며, HF나 Indexer가 전체 파싱을 담당한다. UF도 수집량, 입력 유형과 설정에 따라 CPU와 메모리를 사용하므로 실제 부하를 점검해야 한다.

### 2.2. Heavy Forwarder (HF) — 전처리·중계 특화 수집기

**Heavy Forwarder**는 Splunk Enterprise 전체 패키지로 설치한 인스턴스를 데이터 전달 중심으로 구성한 것이다. 일반적인 HF는 로컬 인덱싱을 하지 않도록 구성하지만, 필요하면 인덱싱과 전송을 병행할 수 있다.

- **필요한 이유:** 방화벽이나 외부 API 등 에이전트 설치가 어려운 데이터 원천을 수집하거나, 인덱싱 전에 민감정보 마스킹, 노이즈 폐기, 이벤트 내용 기반 라우팅이 필요할 때 사용한다.
- **담당 작업:** 해당 입력에서 필요한 이벤트 경계 처리, 시간 추출, 필터링과 변환을 수행하고 파싱된 이벤트를 Indexer에 전달할 수 있다. 지원되는 App·Add-on과 Python 기반 입력을 실행할 수 있다.
- **실무 배치:** UF보다 많은 기능과 처리 비용이 있으므로 보통 중간 수집 서버 또는 API 수집 전용 노드로 구성한다. 추가 중계 계층이 필요한지와 장애점, 부하를 함께 평가한다.

![Universal Forwarder와 Heavy Forwarder의 파이프라인 처리 범위 비교](/images/splunk/ch02-2-2-splunk-instance-roles-fig02.svg)

*그림 2. 일반적인 UF 경로는 수신 측에서 파싱하며, HF 경로는 중간 수집 노드에서 파싱·변환 후 전달한다.*

### 2.3. UF vs HF 핵심 비교

| 비교 항목 | Universal Forwarder (UF) | Heavy Forwarder (HF) |
| :--- | :--- | :--- |
| **설치 패키지** | 전용 경량 패키지 `splunkforwarder` | Splunk Enterprise 전체 패키지 |
| **리소스 사용량** | 상대적으로 적음, 입력 부하에 따라 달라짐 | 파싱·Add-on 등 기능에 따라 증가 |
| **파싱·필터링·마스킹** | 전체 파싱 및 일반적인 내용 기반 변환 불가, 일부 입력 예외 | 지원되는 인덱스 시점 변환 가능 |
| **Python · Web UI** | 번들 Python 및 Web UI 미포함 | 포함, Web 활성화 여부 및 App 호환성 확인 |
| **기본 전송 형태** | Cooked 형식의 비파싱 데이터 | Cooked 형식의 파싱된 데이터 |
| **로컬 인덱싱·검색** | 불가 | 구성 및 라이선스에 따라 가능 |
| **주 배치 위치** | 업무 서버(Web, WAS, DB, OS) | 중간 수집 서버, HEC·API 수집 노드 |

**Raw/Cooked와 Parsed/Unparsed는 구분해야 한다.** Raw는 Splunk 전송용 메타데이터 등을 추가하지 않은 원시 데이터 형식이고, Cooked는 Splunk 간 전송에 사용하는 형식이다. 기본적으로 UF와 HF 모두 Cooked 데이터를 전송하며, 일반적인 UF는 Unparsed, HF는 Parsed 데이터를 전달한다. 설정과 입력 종류에 따라 달라질 수 있다. 자세한 전송 원리는 3.2에서 다룬다.

---

## 3. 저장 및 색인 계층: Indexer

**Indexer**는 이벤트를 인덱스에 저장하고 검색 요청을 실행하는 Splunk Enterprise 인스턴스다.

- **필요한 이유:** 여러 Forwarder에서 전송되는 데이터를 색인하고 보존 정책에 따라 저장하며, 대량 데이터 검색을 분산 처리한다.
- **인덱싱(Indexing):** 설정된 수신 포트(일반적인 예: TCP 9997)에서 데이터를 받아 아직 필요한 파싱을 수행하고, 압축된 이벤트 데이터와 검색용 색인 정보를 Bucket의 `rawdata`, `.tsidx` 등에 기록한다.
- **분산 검색 실행:** Search Head가 전달한 검색 작업을 수행하여 이벤트 또는 부분 집계 결과를 반환한다. 분산 가능한 SPL 작업을 수행하는 Map 단계로 이해할 수 있으며, 검색 명령에 따라 처리 위치가 달라진다.

전용 Indexer에서는 사용자 분석 UI가 필요하지 않다면 Splunk Web을 비활성화하는 구성을 고려한다. 관리 API와 모니터링에 필요한 접근은 별도로 확보한다.

---

## 4. 검색 및 표현 계층: Search Head

**Search Head(SH)**는 사용자 검색을 조정하고 결과를 제공하는 Splunk Enterprise 인스턴스다.

- **필요한 이유:** 사용자가 개별 Indexer에 접속하지 않고도 허용된 데이터를 통합 검색하고 대시보드·보고서·알림을 관리할 수 있게 한다.
- **검색 분배 및 병합:** 검색 대상 Search Peer에 작업을 분배하고 반환된 이벤트 또는 부분 결과를 처리하여 최종 결과를 만든다. 이를 개념적으로 Reduce 단계와 연결해 이해할 수 있다.
- **UI 및 Knowledge Object 관리:** Splunk Web(기본 TCP 8000), Dashboard, Report, Alert, Field Extraction, Lookup 등 분석 기능을 제공한다. 분산 검색에서 필요한 지식 객체는 Search Peer에도 전달될 수 있다.
- **업무 로그 저장 분리:** 전용 Search Head에 업무 로그를 로컬 인덱싱하지 않고, 자체 내부 로그도 Indexer 계층으로 전달하는 것이 권장된다. 검색 작업 결과, KV Store, 설정 파일 등은 Search Head에 저장될 수 있다.

---

## 5. 인스턴스별 통신 대상과 장애 발생 시 영향

장애 대응의 출발점은 각 인스턴스의 통신 방향과 의존 관계를 파악하는 것이다. 아래 포트는 일반적인 구성 또는 기본 관리·Web 포트이며, 실제 활성화된 입력 및 TLS 설정을 확인해야 한다.

| 인스턴스 | 주요 통신 대상 (방향) | 단독 노드 장애 발생 시 영향 | 복원·완화 방법 |
| :--- | :--- | :--- | :--- |
| **UF** | → Indexer/HF (예: TCP 9997)<br>→ Deployment Server (TCP 8089, 구성 시) | 해당 UF가 담당하는 입력의 수집·전송 중단 | 파일 체크포인트(fishbucket), 원본 보존, 전송 ACK 및 재연결 확인 |
| **HF** | ← UF/Syslog/HEC 등<br>→ 외부 API(수집 방식에 따라)<br>→ Indexer (예: TCP 9997) | 해당 HF를 경유하는 입력의 지연·중단 또는 유실 가능 | 다중 HF 출력 그룹, 입력별 이중화·버퍼링, API 중복 수집 방지 |
| **Indexer** | ← UF/HF (예: TCP 9997)<br>← Search Head (TCP 8089) | 해당 노드의 수신·인덱싱과 저장 데이터 검색에 영향 | 다중 Indexer 전달, Indexer Cluster 복제 및 검색 가능 복제본 유지 |
| **Search Head** | ← 브라우저 (TCP 8000)<br>→ Search Peer (TCP 8089) | 해당 SH의 UI·검색·예약 작업에 영향 | SHC 및 적절한 사용자 접속 분산, 예약 작업 복구 확인 |

UF의 fishbucket은 파일 모니터의 읽기 위치 등을 추적한다. 장애 중 원본이 로테이션·삭제되거나 전송 중 데이터가 소실되면 모든 이벤트가 재전송된다고 보장할 수 없다. 전송 ACK, 큐와 원본 보존 정책을 함께 확인한다. UDP 입력은 특히 재전송 보장이 없다.

HF 이중화는 입력 특성에 맞춰 구성한다. UF 출력 그룹의 자동 부하 분산, HEC용 로드밸런서, Syslog 수집 이중화는 서로 다른 설계 문제다. 단순히 HF를 두 대 배치한다고 API 수집 상태까지 자동으로 복제되는 것은 아니다.

> **장애 대응 핵심:** 전용 Search Head가 중단되어도 독립된 Forwarder와 Indexer 계층이 정상이고 필요한 수집 경로가 유지된다면 데이터 수집·저장은 지속될 수 있다. Indexer 또는 HF 장애 시에는 웹이 정상이어도 신규 이벤트 수집이나 일부 과거 데이터 검색에 문제가 생길 수 있다. Cluster는 장애 영향을 줄이기 위한 구성으로, 무중단·무손실을 무조건 보장하지 않는다.

---

## 6. 실무 검증 및 점검 포인트

현재 서버의 설치 패키지, 실제 역할과 연결 상태를 점검한다. 아래 명령은 Linux 기본 설치 경로를 가정하며, 설치 경로 및 서비스 계정에 맞게 실행한다. CLI 조회 명령에는 Splunk 인증 및 권한이 필요할 수 있다.

### 6.1. 패키지와 실행 상태 확인

```bash
ls -ld /opt/splunk*
# 설치된 제품에 해당하는 명령을 선택
/opt/splunkforwarder/bin/splunk version
/opt/splunk/bin/splunk version
ps -eo user,pid,ppid,args | grep '[s]plunkd'
```

UF는 일반적으로 `/opt/splunkforwarder`, Enterprise는 `/opt/splunk`에 설치한다. HF, Indexer, SH는 동일한 Enterprise 패키지를 사용하므로 설치 경로만으로 역할을 확정할 수 없다.

### 6.2. Forwarder 전송 대상 확인

```bash
# UF에서 실행
/opt/splunkforwarder/bin/splunk list forward-server
/opt/splunkforwarder/bin/splunk btool outputs list --debug

# HF에서 실행
/opt/splunk/bin/splunk list forward-server
/opt/splunk/bin/splunk btool outputs list --debug
```

`Active forwards`는 현재 활성화된 전송 연결을 확인하는 데 도움이 된다. 자동 부하 분산의 다른 대상은 일시적으로 inactive일 수 있다. 모든 대상이 비활성이고 전송이 지연된다면 수신 포트, 네트워크 경로, TLS 인증서, Queue 및 `splunkd.log`를 확인한다. 활성 연결만으로 정상 인덱싱이 완료되었음을 보장하지는 않는다.

### 6.3. Indexer 수신 상태 확인

```bash
sudo ss -lntp | grep -E ':(8000|8089|9997)([[:space:]]|$)'
/opt/splunk/bin/splunk display listen
/opt/splunk/bin/splunk btool inputs list --debug
```

실제 수신 포트와 연결 상태, 입력 설정을 확인한다. 위 포트는 예시이며 Web이나 다른 포트가 활성화되어 있다는 사실만으로 잘못된 구성이라고 단정하지 않는다.

### 6.4. Search Head 검색 대상 확인

```bash
/opt/splunk/bin/splunk list search-server
/opt/splunk/bin/splunk btool distsearch list --debug
/opt/splunk/bin/splunk btool outputs list --debug
```

클러스터 환경에서는 Cluster Manager에서 제공하는 Search Peer 목록과 상태도 확인한다. 검색이 가능한 계정에서 다음 SPL로 최근 내부 로그의 검색 실행 노드를 확인한다.

```spl
index=_internal earliest=-15m
| stats count by splunk_server host
```

`splunk_server`는 검색 결과를 제공한 Splunk 서버를 식별하는 필드다. 이 결과만으로 로컬 인덱싱 여부를 확정할 수는 없으므로 실제 `indexes.conf`, `outputs.conf`, 저장 경로와 역할을 함께 점검한다. 위 명령과 검색은 학습용 예시이며 실제 운영 환경에서 실행한 결과는 아니다.

---

## 핵심 내용 정리

Splunk 분산 환경은 경량 수집을 맡는 UF, 전처리 및 API·중계 수집을 수행하는 HF, 저장과 검색 실행을 담당하는 Indexer, 질의 분배와 분석 UI를 제공하는 Search Head의 역할 분리로 이해할 수 있다. 계층별 리소스 특성과 장애 영향을 파악해야 규모에 맞는 아키텍처를 구성할 수 있다.

- **이전 편:** [Splunk Enterprise 설치 및 서버 구성](/posts/00-splunk-learning/ch02-2-1-splunk-installation-and-server-setup/)
- **다음 편:** [Single Instance와 Distributed Search](/posts/00-splunk-learning/ch02-2-3-single-vs-distributed-search/)
- **관련 글:** `3.2 Forwarder와 데이터 전송 원리` (작성 예정)

## 참고 자료

- [Splunk Enterprise 10.6 — Types of forwarders](https://help.splunk.com/en/splunk-enterprise/forward-and-process-data/forwarding-and-receiving-data/10.6/introduction-to-forwarding/types-of-forwarders)
- [Splunk — Forwarder comparison](https://help.splunk.com/en/splunk-cloud-platform/forward-and-process-data/ingest-actions/process-data-with-forwarders/forwarder-comparison)
- [Splunk — Intermediate data routing using universal and heavy forwarders](https://help.splunk.com/en/splunk-enterprise/get-started/splunk-validated-architectures/getting-data-in-forwarding-and-preprocessing/intermediate-data-routing-using-universal-and-heavy-forwarders)
- [Splunk Enterprise — About distributed search](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.0/overview-of-distributed-search/about-distributed-search)
- [Splunk Enterprise — Forward search head data to the indexer layer](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/9.4/deploy-distributed-search/best-practice-forward-search-head-data-to-the-indexer-layer)
- [Splunk Enterprise — About indexer clusters and index replication](https://help.splunk.com/en/data-management/manage-splunk-enterprise-indexers/10.6/overview-of-indexer-clusters-and-index-replication/about-indexer-clusters-and-index-replication)
- [Splunk Enterprise — Administrative CLI commands](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/administer-splunk-enterprise-with-the-command-line-interface-cli/administrative-cli-commands)
