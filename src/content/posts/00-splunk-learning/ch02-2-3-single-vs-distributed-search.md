---
title: "Single Instance와 Distributed Search"
description: "단일 인스턴스 구성의 한계와 비클러스터 분산 검색 환경의 AutoLB, Knowledge Bundle, Map-Reduce 검색 처리 및 장애 영향을 정리한다."
publishedAt: "2026-12-17T12:20:00+09:00"
category: 00-splunk-learning
chapter: 2
section: 3
tags: ["Splunk", "SplunkArchitecture", "SingleInstance", "DistributedSearch", "SearchPeer", "AutoLB", "MapReduce"]
draft: false
---

## 개요

앞선 편에서 Splunk의 핵심 인스턴스 4종(UF, HF, Indexer, Search Head)이 각각 어떤 역할을 맡는지 살펴보았다. 실제 인프라를 설계할 때는 이 역할들을 한 인스턴스에서 수행할지, 검색 계층과 저장 계층을 여러 인스턴스로 분리할지 결정해야 한다.

이 글에서는 **Single Instance의 구조와 단일 장애점(SPOF)**, **Distributed Search의 데이터 분산 수집(AutoLB) 및 병렬 검색 처리(Knowledge Bundle · Map-Reduce)**, **비클러스터 분산 환경의 장애 영향**을 정리한다. Splunk Enterprise 10.x의 일반적인 비클러스터 이벤트 검색 환경을 기준으로 하며, 호스트명, 설정과 수치는 학습용 가상 예시다.

---

## 1. Single Instance (단일 인스턴스) 구성과 한계

<strong>Single Instance(단일 인스턴스)</strong>는 하나의 Splunk Enterprise 인스턴스에서 데이터 수집(Input), 파싱(Parsing), 색인·저장(Indexing), 검색 및 웹 UI를 처리하는 구성이다. 원격 서버에서 로그를 모을 때 여러 Forwarder가 이 인스턴스로 데이터를 전달할 수 있다.

### 1.1. 적합한 활용 환경

- 학습·PoC·개발/스테이징 테스트 환경
- 수집량과 동시 검색량이 적고 가용성 요구가 낮은 소형 운영 환경
- 빠른 초기 구축과 단순한 관리가 필요한 경우

일일 수집량만으로 단일 구성의 적합성을 판단할 수 없다. 검색의 복잡도, 동시성, 데이터 보존 기간, 하드웨어 사양과 장애 허용 범위를 함께 평가한다.

### 1.2. 규모 확장 시 부딪히는 구조적 한계

1. **워크로드 간 리소스 경합(Resource Contention):** 대규모 통계 검색과 예약 검색이 CPU·메모리·디스크 I/O를 사용하면서 동시에 수행되는 파싱과 Bucket 기록에도 영향을 줄 수 있다.
2. **수직 확장(Scale-up)의 한계:** 단일 서버의 CPU, 메모리, 스토리지 증설에는 물리적·비용적 제약이 있다.
3. **단일 장애점(SPOF, Single Point of Failure):** 해당 인스턴스가 중단되면 그 인스턴스가 제공하던 수신·인덱싱·검색·대시보드·예약 알림 기능에 동시에 영향을 준다. 외부 Forwarder의 수집이나 버퍼링은 별도로 지속될 수 있지만 장애 기간 데이터 보존은 큐와 원본 보존 조건에 따라 달라진다.

---

## 2. Distributed Search (분산 검색) 구성과 데이터 흐름

<strong>Distributed Search(분산 검색)</strong>는 Search Head가 하나 이상의 원격 검색 대상 인스턴스에 검색을 위임하고 결과를 취합하는 구조다. Search Head에 등록된 검색 대상은 **Search Peer**라고 부르며, 일반적인 분산 구축에서는 전용 Indexer가 이 역할을 맡는다. 여기서는 Search Head 1대와 독립된 비클러스터 Indexer 3대로 구성한 예시를 사용한다.

![Single Instance와 Distributed Search 아키텍처 및 데이터 흐름 비교도](/images/splunk/ch02-2-3-single-vs-distributed-fig01.svg)

*그림 1. 단일 인스턴스와 Forwarder AutoLB·다수 Indexer·전용 Search Head의 비클러스터 분산 구성 비교.*

### 2.1. 데이터 수집 흐름: Auto Load Balancing (AutoLB)

Indexer가 여러 대(`idx-01`, `idx-02`, `idx-03.example.com`)로 늘어나면 Forwarder는 `outputs.conf`에 설정된 출력 그룹을 통해 데이터를 여러 수신 노드로 분산 전달할 수 있다.

- `autoLBFrequency`는 시간 기반 대상 전환 간격이며 기본값은 30초다. 전송량 기준인 `autoLBVolume`, 입력 유형과 이벤트 경계 등도 실제 전환에 영향을 준다. UF에서는 필요한 경우 `EVENT_BREAKER_ENABLE`, `EVENT_BREAKER` 설정을 검토한다.
- AutoLB는 데이터를 나누어 보내는 기능이다. 동일 이벤트의 복제본을 모든 Indexer에 만드는 기능은 아니다.
- Indexer를 추가하면 수집 처리량과 저장 용량을 확장할 수 있다. 그러나 데이터 분포는 완벽히 균등하지 않을 수 있고, 기존 Bucket이 자동으로 새 독립 Indexer에 재배치되지 않는다. 검색 부하, 네트워크와 스토리지 성능에 따라 확장 효과도 달라진다.

### 2.2. 검색 계층 분리

Search Head(`sh-01.example.com`)는 사용자 브라우저 요청(기본 TCP 8000)을 처리하고 Search Peer의 관리 포트(기본 TCP 8089)를 통해 분산 검색 작업을 요청한다. Indexer는 데이터 수신(예: TCP 9997), 저장 및 검색 실행에 리소스를 사용한다.

데이터 전달 경로와 검색 요청 경로는 별개다. Search Head를 추가하거나 검색 피어로 등록하는 작업만으로 Forwarder의 전송 대상이나 인덱스 복제가 설정되는 것은 아니다.

---

## 3. Distributed Search의 검색 처리 방식

분산 검색에서 데이터는 여러 Indexer에 나누어 저장된다. 사용자가 Search Head에서 SPL을 실행하면 검색 계획에 따라 각 Search Peer가 분산 가능한 작업을 수행하고 Search Head가 결과를 취합한다. 대표적인 검색 처리 방식을 **Map-Reduce** 패턴으로 이해할 수 있다.

![Distributed Search의 Knowledge Bundle 배포와 Map-Reduce 병렬 검색 처리 흐름도](/images/splunk/ch02-2-3-single-vs-distributed-fig02.svg)

*그림 2. Classic Knowledge Bundle 복제와 병렬 Map 처리 및 최종 Reduce의 개념적 흐름. 수치는 가상 집계 예시다.*

### 3.1. 1단계: Knowledge Bundle 동기화 (검색 전 준비)

Search Head에는 필드 추출, Lookup, App의 검색 시점 설정 등 여러 지식 객체가 있다. Search Peer가 분산 검색 작업에서 필요한 규칙을 활용할 수 있도록 Search Head는 관련 설정과 파일을 **Knowledge Bundle**로 구성한다.

- 일반적인 Classic 복제에서는 Search Head가 검색에 필요한 Bundle을 Search Peer로 직접 전달한다. 전체 또는 변경분 복제가 이루어질 수 있다. 이미 동기화된 Bundle은 재사용할 수 있으므로 검색할 때마다 전체 Bundle을 전송하는 것은 아니다.
- Search Peer에서는 일반적으로 `$SPLUNK_HOME/var/run/searchpeers/` 아래에서 받은 Bundle을 관리한다.
- Bundle에는 검색에 필요한 지식 객체와 설정이 포함된다. 모든 App 파일과 모든 설정이 그대로 복제되는 것은 아니다. Index-time 설정을 Indexer에 배포하는 기능과도 구분한다.

이 글의 구성도는 Classic 방식을 가정한다. 버전과 구성에 따라 cascading, mounted 또는 지원되는 기타 복제 방식도 존재한다.

### 3.2. 2단계: 병렬 분산 처리 — Map 단계 (Indexer 수행)

사용자가 다음 SPL을 실행했다고 가정해 보자. `web_idx` 인덱스가 세 Indexer에 존재하고, `status` 필드가 숫자로 비교 가능하게 추출되는 환경이다.

```spl
index=web_idx status>=500 earliest=-1h latest=now
| stats count by host
```

1. Search Head는 검색 계획을 구성하고 검색 대상 Peer에 작업을 전달한다.
2. 각 Indexer는 자신의 저장 데이터 중 해당 시간 범위와 검색 조건에 맞는 이벤트를 찾는다.
3. 이 예시처럼 분산 가능한 `stats count by host` 검색에서는 Peer가 호스트별 부분 카운트를 계산하고 반환할 수 있다.

검색 명령의 유형과 순서에 따라 실행 위치는 달라진다. 모든 SPL 명령이 Indexer에서 처리되는 것은 아니며, 일부 명령은 Search Head에서 전체 결과를 모아 처리해야 한다.

### 3.3. 3단계: 결과 취합 및 최종 렌더링 — Reduce 단계 (Search Head 수행)

Search Head는 각 Peer의 부분 집계 결과를 병합해 최종 결과를 만든다. 다음은 위 검색을 세 독립 Indexer에서 수행했다고 가정한 계산 예시다.

| 검색 대상 | web-01 | web-02 |
| :--- | ---: | ---: |
| idx-01 | 120 | 45 |
| idx-02 | 88 | 62 |
| idx-03 | 95 | 31 |
| **최종 합계** | **303** | **138** |

이 결과에서 동일한 `host` 값의 카운트를 합산하면 `web-01`은 303건, `web-02`는 138건이다. 여기서 `host`는 이벤트 원천 호스트를 나타내며, `splunk_server`는 검색 결과를 제공한 서버를 식별한다.

부분 집계가 가능한 검색은 원본 이벤트를 모두 Search Head로 보내는 것보다 네트워크 전송량을 줄일 수 있다. 원본 이벤트를 반환하는 검색이나 중앙 집중형 명령에서는 전송량이 커질 수 있다.

> **성능 핵심 원리:** 검색 작업을 여러 Indexer가 나누어 수행하면 처리량이 증가할 수 있지만 Indexer가 3대라고 검색 시간이 항상 3분의 1로 줄지는 않는다. 데이터 분포, 동시 검색, 검색 계획, 네트워크와 Search Head의 병합 비용이 실제 성능을 결정한다.

---

## 4. Single Instance vs Distributed Search 비교와 장애 시나리오

| 비교 항목 | Single Instance | Distributed Search (비클러스터 예시) |
| :--- | :--- | :--- |
| **노드 구성** | 단일 Splunk Enterprise 인스턴스 | Search Head 1대 + 독립 Indexer N대 |
| **확장 방식** | 주로 수직 확장 | 계층별 수평 확장 가능 |
| **리소스 격리** | 검색과 인덱싱이 동일 서버 자원 공유 | UI·최종 집계 계층 분리, Indexer 내부 경합은 존재 |
| **검색 처리** | 로컬 검색, 내부 병렬 처리 가능 | 여러 Peer의 분산 실행 및 결과 병합 |
| **Indexer 장애** | 통합 인스턴스 기능에 영향 | 해당 Peer 데이터 검색 및 수신에 영향 |
| **Search Head 장애** | 통합 인스턴스 기능에 영향 | 해당 SH의 검색·UI·예약 작업에 영향, 독립 수집은 지속 가능 |
| **데이터 복제** | 기본 구성에 없음 | 분산 검색만으로는 제공하지 않음 |

### 기본 분산 검색이 해결하지 못하는 한계

- **Indexer 장애 시 데이터 가시성과 유실 위험:** `idx-02`가 중단되면 정상 대상이 있는 출력 그룹에서 Forwarder가 다른 Indexer로 전송을 전환할 수 있다. 다만 전환 지연, 큐, ACK와 원본 보존에 따라 데이터 유실 가능성이 달라진다. `idx-02`에만 저장된 과거 데이터는 장애 기간 검색되지 않을 수 있고, 저장소가 영구 손상되면 백업이 없는 데이터는 유실될 수 있다. 검색 작업은 설정과 실패 시점에 따라 부분 결과를 반환하거나 실패할 수 있다. Bucket 복제와 검색 가용성은 <strong>Indexer Cluster(2.5)</strong>에서 다룬다.
- **Search Head 단일 장애점:** SH가 한 대뿐이면 해당 SH의 UI, 검색 및 예약 작업이 중단될 수 있다. 독립된 수집 경로는 유지될 수 있다. <strong>Search Head Cluster(2.6)</strong>에서 검색 계층의 가용성을 다룬다.
- **설정 관리 복잡도:** 노드가 늘어나면 설정 배포, 버전, 라이선스와 상태 점검의 부담도 증가한다. <strong>분산 환경 관리 서버(2.4)</strong>에서 관리 체계를 다룬다.

---

## 5. 실무 구성 및 검증 포인트

### 5.1. 핵심 설정 구조 미리보기

다음은 독립된 비클러스터 Indexer 3대를 대상으로 하는 신규 실습 환경이다. 동일한 업무 인덱스를 각 수신 Indexer에 준비하고, 수신 포트 및 방화벽, 인증과 TLS 정책을 확인한다. 기존 운영 설정은 백업하고 중복 출력 그룹을 확인한 뒤 변경한다.

Forwarder의 `$SPLUNK_HOME/etc/system/local/outputs.conf` 예시는 다음과 같다. 실제 운영에서는 관리 App의 local 설정으로 배포할 수도 있다.

```ini
[tcpout]
defaultGroup = prod_indexers

[tcpout:prod_indexers]
server = idx-01.example.com:9997, idx-02.example.com:9997, idx-03.example.com:9997
autoLBFrequency = 30
```

복수 수신 대상에 대한 자동 부하 분산이 기본 동작이므로 별도의 구식 `autoLB` 설정은 사용하지 않는다. 위 예시는 연결 대상과 전환 간격만 설명한다. 운영 환경에는 TLS 및 필요에 따른 인덱서 ACK 설정을 별도로 적용한다.

수신 Indexer에서는 TCP 9997 수신을 활성화해야 한다. 예를 들어 실습용 일반 Splunk-to-Splunk TCP 수신 stanza는 아래와 같다. 운영 TLS 수신 stanza는 실제 보안 구성에 맞춘다.

```ini
# Indexer의 inputs.conf (일반 TCP 실습 예시)
[splunktcp://9997]
disabled = 0
```

Search Head에는 Splunk Web의 **Settings → Distributed search → Search peers → New Search Peer**에서 각 Indexer의 관리 URI(예: `https://idx-01.example.com:8089`)와 원격 인증 정보를 입력해 등록할 수 있다.

CLI도 지원한다. 아래는 공식 명령 문법을 보여주는 예시이며 실제 자격 증명을 명령 이력이나 프로세스 인자에 노출하지 않도록 실습에서는 Web UI를 우선 사용한다.

```text
splunk add search-server https://idx-01.example.com:8089 -auth <sh_user>:<sh_password> -remoteUsername <peer_user> -remotePassword <peer_password>
```

다른 두 Peer도 같은 방식으로 등록한다. Search Peer 등록 시 관련 설정과 인증 관계가 구성된다. 클러스터 환경에서는 Cluster Manager를 통한 연결 절차가 다르다.

### 5.2. 분산 연결 및 병렬 검색 정상 동작 검증

```bash
# Search Head: 검색 대상 및 Bundle 복제 상태
/opt/splunk/bin/splunk list search-server
/opt/splunk/bin/splunk show bundle-replication-status
/opt/splunk/bin/splunk btool distsearch list --debug

# UF: 전송 연결과 병합된 출력 설정
/opt/splunkforwarder/bin/splunk list forward-server
/opt/splunkforwarder/bin/splunk btool outputs list --debug
```

명령은 실제 설치 경로 및 실행 계정에 맞게 사용한다. Splunk CLI 인증이 필요할 수 있다. `btool`은 디스크의 병합된 설정을 확인하는 도구이며 런타임 적용 상태를 별도로 확인해야 한다.

Search Head에서 내부 인덱스 접근 권한이 있다면 최근 이벤트를 제공한 검색 서버를 확인할 수 있다.

```spl
index=_internal earliest=-15m latest=now
| stats count by splunk_server
```

업무 데이터 분산 상태는 해당 업무 인덱스를 별도로 조회한다.

```spl
index=web_idx earliest=-1h latest=now
| stats count by splunk_server
```

- **검색 참여 확인:** 결과에 나타난 서버가 해당 검색 조건에 맞는 이벤트를 제공했음을 확인한다. 결과에 특정 Peer가 없더라도 그 시간대에 일치하는 이벤트가 없을 수 있다. Peer 상태와 검색 작업의 경고·Job Inspector를 함께 확인한다.
- **AutoLB 확인:** 이벤트 건수의 균등 여부만으로 정상 동작을 판정할 수 없다. Forwarder의 활성 연결, `metrics.log` 전송량, Queue 상태, 인덱싱 처리량과 비교한다.
- **Bundle 오류 확인:** 검색 경고 또는 복제 실패가 발생하면 관리 포트 통신, 인증·TLS 신뢰 관계, Bundle 상태와 `distsearch.conf`의 `maxBundleSize` 등 관련 한도를 점검한다. 크기 제한을 늘리기 전 불필요하게 큰 Lookup이나 포함 파일부터 확인한다.

위 구성과 검색은 학습 예시이며 실제 Splunk 서버에서 실행한 결과는 아니다.

---

## 핵심 내용 정리

Single Instance는 소규모 환경에 적합한 단순한 구조지만 리소스 경합과 단일 장애점이 있다. Distributed Search는 독립적인 Forwarder 분산 전송과 Search Head의 검색 분배, Search Peer의 병렬 처리 및 결과 병합을 통해 확장할 수 있는 구조를 제공한다. 데이터 복제와 검색 계층 이중화, 중앙 설정 관리는 별도로 설계해야 한다.

- **다음 편:** [Splunk 분산 환경의 관리 서버](/posts/00-splunk-learning/ch02-2-4-management-servers/)
- **관련 글:** `2.5 Indexer Cluster의 구조와 동작 원리` (작성 예정)

## 참고 자료

- [Splunk Enterprise — About distributed search](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/9.3/overview-of-distributed-search/about-distributed-search)
- [Splunk — Set up load balancing](https://help.splunk.com/en/data-management/forward-data/forwarding-and-receiving-data/10.3.2512/perform-advanced-configuration/set-up-load-balancing)
- [Splunk Enterprise 10.6 — outputs.conf](https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/outputs.conf)
- [Splunk Enterprise 10.6 — Knowledge bundle replication overview](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/knowledge-bundle-replication/knowledge-bundle-replication-overview)
- [Splunk Enterprise 10.6 — Classic knowledge bundle replication](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/knowledge-bundle-replication/classic-knowledge-bundle-replication)
- [Splunk Enterprise — Overview of parallel reduce search processing](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/9.1/manage-parallel-reduce-search-processing/overview-of-parallel-reduce-search-processing)
- [Splunk Enterprise — Add search peers to the search head](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.4/deploy-distributed-search/add-search-peers-to-the-search-head)
- [Splunk Enterprise — Troubleshoot knowledge bundle replication](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.4/knowledge-bundle-replication/troubleshoot-knowledge-bundle-replication)
- [Splunk Enterprise 10.6 — How search works in an indexer cluster](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.6/how-indexer-clusters-work/how-search-works-in-an-indexer-cluster)
