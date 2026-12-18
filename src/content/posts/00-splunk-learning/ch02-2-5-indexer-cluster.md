---
title: "Indexer Cluster의 구조와 동작 원리"
description: "Indexer Cluster의 구성 요소, RF·SF 기반 Bucket 복제, Primary와 Generation을 이용한 분산 검색, Peer 장애 시 Fix-up 및 운영 점검 방법을 정리한다."
category: 00-splunk-learning
publishedAt: "2026-12-17T13:21:00+09:00"
chapter: 2
section: 5
tags: [Splunk, IndexerCluster, ClusterManager, ReplicationFactor, SearchFactor, Bucket, HighAvailability]
draft: false
---

## 개요

비클러스터 분산 검색에서는 Indexer를 추가해 저장 용량과 검색 처리량을 확장할 수 있다. 그러나 각 Indexer에만 저장된 데이터는 해당 노드의 장애 동안 검색에서 누락될 수 있으며, 디스크가 영구 손상되면 별도 백업이 없는 데이터는 유실될 수 있다.

<strong>Indexer Cluster(인덱서 클러스터)</strong>는 여러 Indexer에 Bucket 사본을 유지하여 데이터 내구성과 검색 가용성을 높이는 구조다. 이 글에서는 Cluster Manager와 Peer의 역할, RF와 SF의 차이, Primary와 Generation을 이용한 중복 검색 방지, 장애 복구 및 유지보수 절차를 살펴본다.

Splunk Enterprise 10.6의 일반적인 단일 사이트 클러스터와 로컬 Bucket 저장소를 기준으로 설명한다. SmartStore 및 Indexing and Replication Separation을 사용하는 구성은 복제 방식이 다를 수 있다. 호스트명, 설정과 장애 시나리오는 학습용 가상 예시다.

---

## 1. Indexer Cluster의 구성 요소와 통신 구조

Indexer Cluster는 여러 Indexer가 서로의 데이터를 복제하고, 중앙 관리 노드가 사본 배치와 검색 가용성을 조율하는 구조다.

![Indexer Cluster 구성 요소와 RF=3, SF=2 Bucket 사본 배치](/images/splunk/ch02-2-5-indexer-cluster-fig01.svg)

*그림 1. CM, Forwarder, Search Head, Peer 간 관리·수집·검색·복제 경로와 특정 Bucket B1의 사본 배치 예시. 포트는 일반적인 구성값이다.*

### 1.1. Cluster Manager (CM)

Cluster Manager(구 Master Node)는 클러스터 제어를 담당한다. 전용 CM에는 업무 데이터를 인덱싱하지 않는 구성이 일반적이다.

- **Peer 상태 감시:** Peer의 Heartbeat와 Bucket 상태 보고를 관리한다.
- **복제 및 Primary 지정:** RF와 SF 충족에 필요한 사본 생성, 검색 가능 상태 전환과 Primary 배치를 조율한다.
- **공용 설정 배포:** `$SPLUNK_HOME/etc/manager-apps/`의 App을 검증하고 Peer에 Bundle로 배포한다. Peer에서는 `etc/peer-apps/`에 반영된다.
- **노드 안내:** Search Head에 검색 대상과 Generation 정보를 제공하고, Indexer Discovery가 설정된 경우 Forwarder에 수신 가능한 Peer 정보를 제공한다.

실제 업무 데이터 전송 및 Bucket 복제는 CM을 거치지 않는다. CM 자체의 내부 로그와 관리 데이터는 업무 Bucket 복제와 구분한다.

### 1.2. Peer Node (Indexer)

Peer Node는 클러스터에 속한 Indexer로 데이터 수신, 색인, 저장, 복제 및 검색 작업을 수행한다.

- **수집·색인:** 설정된 Splunk 수신 포트(예: TCP 9997)에서 Forwarder 데이터를 받아 Hot Bucket에 기록한다.
- **Bucket 복제:** 전용 복제 포트(예: TCP 9887)로 다른 Peer에 데이터를 전달하거나 다른 Peer의 복제본을 수신한다.
- **분산 검색:** Search Head의 관리 포트 통신을 통한 요청을 받아 해당 검색 Generation에서 Primary로 지정된 Bucket을 검색한다.

각 Peer는 Bucket에 따라 Source Peer 또는 Target Peer 역할을 맡는다. 복제 포트 9887과 수신 포트 9997은 설정 예시이며 자동으로 열리는 포트가 아니다.

### 1.3. Search Head와 Forwarder의 연동

Search Head는 CM을 클러스터 관리 대상으로 설정하여 Peer 목록과 검색 세대 정보를 얻는다. 실제 SPL 실행은 Search Head와 Peer 사이에서 일어나며, CM이 검색 결과를 대신 병합하지 않는다.

Forwarder는 `outputs.conf`의 정적 Peer 목록 또는 Indexer Discovery를 사용한다. Discovery는 CM에서 수신 대상 목록을 동적으로 가져오는 기능이며 AutoLB는 그 대상 사이에서 데이터를 분산 전송하는 기능이다. 둘은 Bucket 복제와 별개다.

---

## 2. RF와 SF의 동작 원리

RF와 SF는 복제된 데이터의 내구성, 검색 가용성과 저장 비용을 결정한다. 단일 사이트의 기본값은 RF=3, SF=2다.

### 2.1. Replication Factor (RF)

RF(복제 계수)는 원본을 포함하여 클러스터가 각 복제 대상 Bucket에 유지하도록 설정한 전체 사본 수다. 각 사본은 서로 다른 Peer에 배치한다.

RF=3이면 원본을 포함한 사본 세 개를 유지한다. 이를 충족하려면 적어도 세 Peer가 필요하다. 그러나 세 Peer만 있는 환경에서 한 Peer가 내려가면 남은 두 Peer만으로 RF=3을 다시 충족할 수 없다.

복제가 완료된 Bucket이 RF를 충족한다는 전제에서 최대 RF-1대의 Peer 장애 후에도 원본 데이터 사본 하나 이상이 남는다. 이는 아직 복제되지 않은 수집 중 데이터나 전체 사이트 장애까지 무손실을 보장하는 수치가 아니다.

### 2.2. Search Factor (SF)

SF(검색 계수)는 전체 사본 중 검색용 인덱스 파일까지 갖춘 Searchable Copy의 목표 수다. SF는 RF 이하이며 1 이상이어야 한다.

RF=3, SF=2라면 두 사본이 검색 가능하고 나머지 한 사본은 비검색 상태로 유지할 수 있다. 비검색 사본도 원본 데이터를 보유하지만 검색용 인덱스 파일은 갖추지 않는다. 검색 가능한 사본을 줄이면 저장 공간과 색인 생성 비용을 절감할 수 있다. 실제 용량은 데이터의 압축률과 인덱스 구조에 따라 달라진다.

SF를 충족하는 Bucket은 최대 SF-1대의 Peer 장애 후에도 검색 가능한 사본이 남는다. 다만 장애 감지, Primary 재지정과 Generation 전환 중에는 진행 중인 검색의 실패 또는 부분 결과가 발생할 수 있다. 모든 검색 가능 사본을 잃어도 비검색 사본이 남아 있다면 인덱스 파일을 재구축하여 검색 가용성을 복구할 수 있다.

### 2.3. RF=3, SF=2 기준 사본 비교

| 사본 유형 | 수량 예시 | 데이터 구성 | 검색 역할 |
| :--- | ---: | :--- | :--- |
| Primary Searchable | 1 | rawdata + 검색용 인덱스 파일 | 해당 Generation의 검색 대상 |
| Non-Primary Searchable | 1 | rawdata + 검색용 인덱스 파일 | 필요 시 Primary 지정 가능 |
| Non-Searchable | 1 | rawdata 중심 | 검색용 파일 복사 또는 재구축 필요 |

`rawdata`는 Bucket의 원본 데이터 영역이며 `.tsidx`는 검색용 인덱스 파일의 대표적인 예다. 비검색 사본에도 복제·관리용 파일이 존재할 수 있다.

### 2.4. Valid 상태와 Complete 상태

| 상태 | 판단 기준 |
| :--- | :--- |
| Valid | 모든 Bucket에 검색 가능한 Primary 사본이 존재 |
| Complete | 각 Bucket에 RF만큼의 전체 사본과 SF만큼의 검색 가능 사본이 확보됨 |

장애 이후 Primary 재지정으로 Valid 상태를 회복했더라도 RF 또는 SF가 부족하면 Complete 상태는 아니다. 추가 장애에 대비하려면 두 조건을 모두 확인해야 한다.

---

## 3. Hot Bucket 복제, Primary 및 Generation

### 3.1. Hot Bucket 스트리밍 복제

일반적인 로컬 저장소 기반 클러스터에서는 Hot Bucket이 다 찰 때까지 기다리지 않고 수집 중 데이터를 다른 Peer로 스트리밍한다.

1. 수신 Peer(Source Peer)는 CM에서 해당 Bucket의 복제 대상 정보를 받아 데이터를 로컬에 기록한다.
2. Source Peer는 RF-1개의 Target Peer에 원본 데이터 블록을 스트리밍한다.
3. CM에서 검색 가능 사본으로 지정한 Target은 전달받은 원본 데이터를 색인하여 검색 구조를 만들고, 나머지 Target은 비검색 사본을 유지한다.

RF=3, SF=2 예시에서는 Source에 검색 가능 사본 하나, Target 중 한 곳에 검색 가능 사본 하나, 다른 Target에 비검색 사본 하나를 유지한다.

전송 중 데이터의 내구성을 높이려면 Forwarder에서 `useACK = true`를 검토한다. 클러스터의 `ack_factor`는 ACK 응답에 필요한 사본 수를 제어할 수 있다. ACK와 원본 보존, 큐 및 재전송 조건에 따라 장애 시 유실 또는 중복 이벤트 가능성이 달라진다.

### 3.2. Primary 사본과 중복 검색 방지

동일 Bucket의 검색 가능 사본이 여러 개 존재하므로 모든 사본을 동시에 검색하면 이벤트가 중복 집계될 수 있다.

단일 사이트 클러스터에서 CM은 각 Bucket의 검색 가능 사본 중 하나를 해당 검색 Generation의 Primary로 지정한다. Search Head는 검색 요청을 대상 Peer들에 전달하고, 각 Peer는 요청된 Generation에서 자신이 Primary인 Bucket을 검색한다.

Primary는 Peer 전체에 부여되는 역할이 아니라 Bucket 사본마다 지정되는 속성이다. 예를 들어 idx-01이 B1의 Primary여도 B2의 Primary는 idx-02일 수 있다.

### 3.3. Cluster Generation (검색 세대)

Generation은 검색에 참여할 Peer와 Bucket의 Primary 지정 상태를 일관되게 관리하는 검색 세대 개념이다.

Search Head는 CM에서 현재 Generation ID와 참여 Peer 정보를 얻어 검색 요청 및 필요한 Knowledge Bundle과 함께 전달한다. Peer는 그 Generation을 기준으로 검색할 Bucket을 선택한다. 토폴로지나 Primary 지정에 변화가 있으면 CM은 새 Generation을 생성할 수 있다.

Generation ID는 검색 실행의 기준을 제공하지만 장애 이전에 실행된 모든 검색이 자동으로 새로운 세대로 재개되는 것을 의미하지 않는다. 장애 중 검색 경고와 부분 결과 여부를 별도로 확인해야 한다.

---

## 4. Peer 장애와 자동 복구(Fix-up)

네 Peer(idx-01부터 idx-04)로 구성한 RF=3, SF=2 클러스터에서 이미 복제된 B1 Bucket을 예로 들어 보자. B1의 Primary는 idx-01, 다른 검색 가능 사본은 idx-02, 비검색 사본은 idx-03에 있다. idx-04는 B1의 사본을 보유하지 않지만 다른 Bucket을 저장할 수 있다.

![Peer 장애 감지, Primary 재지정 및 Fix-up 복구 예시](/images/splunk/ch02-2-5-indexer-cluster-fig02.svg)

*그림 2. 특정 Bucket B1의 장애 전후 사본 상태. Generation 번호와 Fix-up 대상은 설명용이며 실제 복구 순서와 사본 선택은 CM이 결정한다.*

### 4.1. Peer 한 대 장애 시 복구 흐름

1. **장애 감지:** idx-01의 Heartbeat가 끊기고 기본 60초인 `heartbeat_timeout`에 도달하면 CM이 장애를 감지한다. B1의 활성 사본은 전체 2개, 검색 가능 1개로 감소한다. RF/SF의 설정값은 그대로 유지된다.
2. **Primary 재지정:** CM은 idx-02의 검색 가능 사본을 Primary로 지정하고 새 Generation을 구성할 수 있다. 해당 검색 구간의 가용성을 회복하지만 전환 중 검색은 영향을 받을 수 있다.
3. **수집 경로 전환:** Forwarder는 연결 실패를 감지하면 정상 수신 대상에 재연결할 수 있다. 이 과정은 CM의 Primary 전환과 독립적으로 이루어지며 재연결 시간과 ACK·큐 상태에 영향을 받는다.
4. **Fix-up:** CM은 부족한 사본을 복구하도록 Peer에 지시한다. 예를 들어 idx-04에 B1의 비검색 사본을 추가하고, idx-03에 검색용 인덱스 파일을 복사하여 검색 가능한 사본으로 전환할 수 있다. 검색 가능 사본이 하나도 남지 않은 경우 원본 데이터에서 인덱스 파일을 재구축한다.

이 예시에서는 생존 Peer가 세 대이므로 충분한 자원과 정상 통신이 있다면 B1의 RF=3, SF=2를 다시 충족할 수 있다. 전체 클러스터의 정상화 여부는 모든 Bucket의 상태를 확인해야 한다.

### 4.2. 장애 유형별 영향

| 장애 | 수집 영향 | 검색 영향 | 복구 조건 |
| :--- | :--- | :--- | :--- |
| Peer 1대 | 다른 정상 대상에 전환 가능 | Primary 전환 중 부분 결과 가능 | 생존 Peer와 용량이 충분하면 RF/SF 복구 |
| Peer 2대 | 재연결·복제 부족 및 큐 적체 가능 | 검색용 파일 재구축이 필요할 수 있음 | RF 충족 Bucket의 원본 사본 생존, 추가 Peer 필요 가능 |
| CM | 기존 스트리밍과 수집 지속 가능 | 기존 검색 세대의 상태에 의존 | 복제 대상 갱신, Fix-up 및 Primary 조율 제약. CM 복구 또는 이중화 전환 필요 |

CM 장애 상태에서 다른 Peer까지 실패하면 검색 가용성 및 데이터 보호가 악화될 수 있다. CM 이중화는 별도로 설계하며 RF/SF는 독립 백업이나 재해 복구의 대체 수단이 아니다.

### 4.3. 계획된 Peer 점검과 Maintenance Mode

계획된 단일 Peer 점검에서는 클러스터가 Valid·Complete 상태인지 확인한 후 해당 Peer에서 `splunk offline`으로 정상적인 종료 절차를 사용한다. CM은 Primary를 재지정하고 Peer가 돌아올 때까지 `restart_timeout`(기본 60초) 동안 사본 복구를 지연한다. 작업 시간이 더 길다면 공식 절차에 따라 타임아웃을 조정할 수 있다.

여러 Peer를 반복적으로 점검하거나 업그레이드할 때 필요한 경우 CM의 Maintenance Mode를 사용한다. 이 모드에서는 대부분의 Bucket Fix-up과 RF/SF 복구가 보류되지만 Primary 재지정은 시도한다. 추가 장애 위험이 증가하므로 필요한 기간에만 사용하고 종료 후 반드시 해제한다.

영구 제거에 사용하는 `splunk offline --enforce-counts`는 RF/SF 충족 복구를 기다리는 별도 절차다. 충분한 생존 Peer가 필요하며 Maintenance Mode에서 실행할 수 없다. Rolling Restart와 Bundle 배포는 자체 유지보수 절차를 포함하므로 별도 Maintenance Mode를 무조건 먼저 켜지 않는다.

---

## 5. 실무 설정 구조와 검증

### 5.1. server.conf 핵심 구성

아래는 단일 사이트 클러스터의 설정 조각이다. CM 1대, Peer 최소 3대와 Search Head 1대의 버전 호환성, 이름 해석, 포트, 스토리지 및 TLS 정책을 먼저 확인한다. 운영 중인 인스턴스에 그대로 덮어쓰지 않는다.

각 노드의 `$SPLUNK_HOME/etc/system/local/server.conf`에 역할에 맞는 설정을 구성한다. `REPLACE_WITH_SHARED_SECRET`은 가상 자리표시자다. 실제 구성 시 같은 비기본 공유 비밀값을 각 노드에 안전하게 입력한다. 암호화된 문자열을 임의로 복사하지 않는다.

```ini
# Cluster Manager
[clustering]
mode = manager
replication_factor = 3
search_factor = 2
pass4SymmKey = REPLACE_WITH_SHARED_SECRET
cluster_label = prod_idx_cluster
```

```ini
# Peer Node
[clustering]
mode = peer
manager_uri = https://cm-01.example.com:8089
pass4SymmKey = REPLACE_WITH_SHARED_SECRET

[replication_port://9887]
```

```ini
# Search Head
[clustering]
mode = searchhead
manager_uri = https://cm-01.example.com:8089
pass4SymmKey = REPLACE_WITH_SHARED_SECRET
```

`pass4SymmKey`는 클러스터 통신 인증을 위한 공유 비밀값이다. TLS 인증서 검증과 전송 암호화 설정은 별도로 적용한다. Indexer Discovery를 사용한다면 별도의 Discovery용 공유 비밀값을 설정한다.

### 5.2. 복제 대상 인덱스와 수신 설정

사용자 정의 업무 인덱스가 복제되려면 `indexes.conf`의 해당 인덱스 stanza에 `repFactor = auto`를 설정한다. CM의 Bundle을 통해 모든 Peer에 같은 공용 설정을 적용한다.

```ini
# CM: etc/manager-apps/TA_cluster_indexes/local/indexes.conf
[web_idx]
repFactor = auto
homePath = $SPLUNK_DB/$_index_name/db
coldPath = $SPLUNK_DB/$_index_name/colddb
thawedPath = $SPLUNK_DB/$_index_name/thaweddb
```

다음은 일반 TCP 수신과 정적 Peer 목록을 이용하는 격리된 테스트 환경의 예시다. 실제 운영에서는 TLS 수신 및 전송 설정을 사용한다.

```ini
# Peer 공용 inputs.conf
[splunktcp://9997]
disabled = 0
```

```ini
# Forwarder outputs.conf
[tcpout]
defaultGroup = cluster_peers

[tcpout:cluster_peers]
server = idx-01.example.com:9997, idx-02.example.com:9997, idx-03.example.com:9997, idx-04.example.com:9997
useACK = true
```

이 설정은 4-Peer 장애 예시를 가정한다. 신규 클러스터는 공식 구축 순서에 따라 CM, Peer, Search Head 및 Forwarder를 구성한다. 초기 기동이 완료되기 전에 데이터를 투입하지 않는다.

### 5.3. 상태 및 Bundle 검증

다음 조회 명령은 CM에서 Splunk 서비스 계정과 적절한 인증 권한으로 실행한다.

```bash
/opt/splunk/bin/splunk show cluster-status --verbose
/opt/splunk/bin/splunk show cluster-bundle-status
/opt/splunk/bin/splunk show maintenance-mode
```

| 점검 항목 | 확인 내용 |
| :--- | :--- |
| RF / SF met | 복제 계수와 검색 계수 충족 여부 |
| All data searchable | 모든 데이터의 Primary 검색 가능 여부 |
| Indexing Ready | 데이터 수신 및 인덱싱 준비 상태 |
| Peer Status | 예상 Peer가 정상 등록되었는지 확인 |
| Fix-up | 대기·진행 작업과 오류 확인 |
| Maintenance Mode | 계획 작업 완료 후 해제 여부 |

Fix-up 작업과 상세 Bucket 상태는 CM 대시보드에서도 확인한다. RF/SF 충족만으로 네트워크, 디스크 또는 검색 성능까지 정상이라고 판단하지 않는다.

### 5.4. 설정 배포 및 유지보수 명령

다음 명령은 실제 변경 또는 재시작을 일으킬 수 있다. 운영에서는 승인된 변경 작업, 백업, 사전 상태 점검과 복구 계획을 준비한 경우에만 실행한다. 각각 독립된 작업 예시다.

```bash
# CM: Bundle 검증 → 적용 → 결과 확인
/opt/splunk/bin/splunk validate cluster-bundle --check-restart
/opt/splunk/bin/splunk apply cluster-bundle
/opt/splunk/bin/splunk show cluster-bundle-status
```

```bash
# 대상 Peer: 계획된 임시 중지
/opt/splunk/bin/splunk offline
# OS 점검 후 해당 Peer를 정상 기동하고 CM 상태를 재확인
```

```bash
# CM: 필요한 유지보수 작업에 한하여 활성화
/opt/splunk/bin/splunk enable maintenance-mode
/opt/splunk/bin/splunk show maintenance-mode
# 작업 완료 후 해제 및 복구 확인
/opt/splunk/bin/splunk disable maintenance-mode
/opt/splunk/bin/splunk show cluster-status --verbose
```

```bash
# CM: 검색 가용성 유지를 고려한 순차 재시작
/opt/splunk/bin/splunk rolling-restart cluster-peers -searchable true
```

일반 Rolling Restart와 Searchable Rolling Restart는 검색 가용성 확인 절차가 다르다. Searchable Rolling Restart는 사전 상태 검사를 수행하고 검색 중단을 줄이도록 Primary를 조율한다. 무중단을 보장하지 않으며 상태 검사를 임의로 우회하지 않는다.

### 5.5. 검색 결과 검증

Search Head에서 업무 인덱스 접근 권한과 테스트 이벤트가 준비되었다면 다음과 같이 검색 결과를 제공한 Peer를 확인할 수 있다.

```spl
index=web_idx earliest=-15m latest=now
| stats count by splunk_server
```

이 검색은 Primary 검색에 참여한 Peer별 결과를 보여준다. 복제 사본의 수를 확인하는 명령은 아니다. 검증용 이벤트의 고유 식별자와 예상 수량을 함께 확인하고, CM의 Bucket 및 RF/SF 상태와 비교해야 한다. 위 명령과 설정은 학습용 예시이며 실제 Splunk 클러스터에서 실행한 결과는 아니다.

---

## 핵심 내용 정리

Indexer Cluster는 RF로 데이터 사본 수를 관리하고 SF로 검색 가능 사본 수를 관리한다. Primary와 Generation으로 같은 Bucket의 중복 검색을 방지하며, 장애 후에는 Primary 재지정과 Fix-up을 통해 검색 가용성 및 복제 정책을 회복한다.

설계할 때는 최소 Peer 수와 장애 이후 RF/SF를 다시 충족할 수 있는 여유 용량, Forwarder ACK, CM 가용성 및 백업을 함께 고려해야 한다. 검색 계층의 가용성은 Search Head Cluster에서 별도로 다룬다.

**관련 글:** [Single Instance와 Distributed Search](/posts/00-splunk-learning/ch02-2-3-single-vs-distributed-search/)

## 참고 자료

- [Splunk Enterprise 10.6 — About indexer clusters and index replication](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.6/overview-of-indexer-clusters-and-index-replication/about-indexer-clusters-and-index-replication)
- [Replication factor](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.6/how-indexer-clusters-work/replication-factor)
- [Search factor](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.6/how-indexer-clusters-work/search-factor)
- [Indexer cluster states](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.6/how-indexer-clusters-work/indexer-cluster-states)
- [How clustered indexing works](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.6/how-indexer-clusters-work/how-clustered-indexing-works)
- [How search works in an indexer cluster](https://help.splunk.com/en/data-management/manage-splunk-enterprise-indexers/10.6/how-indexer-clusters-work/how-search-works-in-an-indexer-cluster)
- [What happens when a peer node goes down](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.6/how-indexer-clusters-work/what-happens-when-a-peer-node-goes-down)
- [What happens when the manager node goes down](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.6/how-indexer-clusters-work/what-happens-when-the-manager-node-goes-down)
- [Configure the indexer cluster with server.conf](https://help.splunk.com/en/data-management/manage-splunk-enterprise-indexers/10.6/configure-the-indexer-cluster/configure-the-indexer-cluster-with-server.conf)
- [server.conf 10.6.1 reference](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.1-configuration-file-reference/server.conf)
- [Configure the peer indexes in an indexer cluster](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.6/configure-the-peers/configure-the-peer-indexes-in-an-indexer-cluster)
- [Use indexer discovery](https://help.splunk.com/en/data-management/manage-splunk-enterprise-indexers/10.6/get-data-into-the-indexer-cluster/use-indexer-discovery-to-connect-forwarders-to-peer-nodes)
- [Use forwarders to get data into the indexer cluster](https://help.splunk.com/en/data-management/manage-splunk-enterprise-indexers/10.6/get-data-into-the-indexer-cluster/use-forwarders-to-get-data-into-the-indexer-cluster)
- [Take a peer offline](https://help.splunk.com/en/data-management/manage-splunk-enterprise-indexers/10.6/manage-the-indexer-cluster/take-a-peer-offline)
- [Use maintenance mode (10.2)](https://help.splunk.com/en/data-management/manage-splunk-enterprise-indexers/10.2/manage-the-indexer-cluster/use-maintenance-mode)
- [Perform a rolling restart of an indexer cluster](https://help.splunk.com/en/data-management/manage-splunk-enterprise-indexers/10.6/manage-the-indexer-cluster/perform-a-rolling-restart-of-an-indexer-cluster)
- [Indexing and replication separation in indexer clusters](https://help.splunk.com/en/data-management/manage-splunk-enterprise-indexers/10.6/indexing-replication-separation/indexing-and-replication-separation-in-indexer-clusters)
