---
title: "Search Head Cluster의 구조와 동작 원리"
description: "Search Head Cluster의 역할 분담, 과반수 기반 Captain 선출, 설정·검색 아티팩트·KV Store 복제와 장애 대응 절차를 정리한다."
category: 00-splunk-learning
publishedAt: "2026-12-17T13:31:29+09:00"
chapter: 2
section: 6
tags: [Splunk, SearchHeadCluster, Captain, Deployer, Raft, HighAvailability, KVStore]
draft: false
---

## 개요

Indexer Cluster로 저장 계층의 가용성을 높여도 Search Head가 한 대뿐이면 사용자 검색, 대시보드, 예약 검색은 단일 장애점(SPOF)에 의존한다. 동시 검색이 증가하면 Search Head의 CPU와 메모리도 병목이 될 수 있다.

<strong>Search Head Cluster(SHC)</strong>는 여러 Search Head를 하나의 논리적 검색 계층으로 구성하여 검색 부하를 분산하고 장애 허용 능력을 높인다. 이 글에서는 Member, Captain, Deployer의 역할, 과반수 정족수와 Raft 선출, 복제 메커니즘, 장애 대응과 운영 검증을 살펴본다.

Splunk Enterprise 10.6의 일반적인 단일 사이트 SHC를 기준으로 설명한다. 이전 버전과 다른 KV Store 구성도 함께 구분한다. 호스트명, 구성과 장애 시나리오는 학습용 가상 예시다.

---

## 1. Single Search Head와 Search Head Cluster

| 비교 기준 | Single Search Head | SHC |
| :--- | :--- | :--- |
| 구성 | Search Head 1대 | HA를 위한 멤버 3대 이상, 외부 Deployer |
| 사용자 접속 | 단일 노드 | 외부 LB를 통한 접속 분산 가능 |
| 장애 영향 | 해당 검색 계층 중단 | 과반수 및 자원 확보 시 서비스 지속 가능 |
| 예약 검색 | 로컬 스케줄러 | Captain이 멤버에 작업 할당 |
| App 배포 | 개별 설치 | Deployer의 Bundle 배포 |
| 런타임 설정 | 로컬 저장 | 지원되는 변경 사항을 멤버 간 복제 |

SHC는 사용자 요청과 예약 검색의 실행 위치를 분산할 수 있다. 그러나 하나의 검색을 멤버 수만큼 자동으로 병렬 처리하는 방식은 아니다. 각 멤버가 실행하는 분산 검색은 Indexer 계층의 처리 능력에도 의존한다. SHC 자체로 모든 검색의 무중단이나 선형적인 성능 향상을 보장하지 않는다.

---

## 2. SHC의 구성 요소와 통신 구조

![로드밸런서, SHC 멤버, 외부 Deployer 및 Indexer Cluster의 통신 구조](/images/splunk/ch02-2-6-search-head-cluster-fig01.svg)

*그림 1. 사용자 접속, Captain 조율, Deployer App 배포, Indexer Cluster 검색 및 멤버 간 복제 경로. 포트는 일반적인 설정 예시다.*

### 2.1. 로드밸런서 (Load Balancer)

외부 L4/L7 로드밸런서(LB)를 사용하면 사용자는 개별 Search Head 주소 대신 `splunk-web.example.com` 같은 공통 주소로 접속할 수 있다. 예를 들어 HTTPS 443으로 사용자 연결을 받고 멤버의 Splunk Web 포트 8000으로 전달한다. 실제 TLS 종료 위치 및 백엔드 암호화는 환경에 맞게 설계한다.

Splunk는 세션 고정(Sticky Session)을 권장한다. 동일한 사용자 세션을 한 멤버에 유지하여 작업 조회와 로그인 상태의 일관성을 높인다. 멤버 장애 시 LB가 정상 노드로 요청을 전환할 수 있지만 로그인 세션이나 실행 중인 검색이 그대로 이전된다는 뜻은 아니다. LB 자체의 이중화와 Health Check도 고려한다.

### 2.2. SHC Member

각 멤버는 Splunk Enterprise Search Head로서 사용자 검색, 대시보드, 할당받은 예약 검색을 처리한다. 모든 멤버에 동일한 지원 OS 및 버전과 호환되는 하드웨어를 사용하고 공통 검색 대상, 인증과 App 구성을 유지한다. 공식 Rolling Upgrade 중에는 문서가 허용하는 일시적 버전 혼재가 발생할 수 있다.

공통 Indexer Cluster에 연결할 경우 각 멤버를 해당 CM에 연결한다. Search Head가 실제 Peer에 검색 요청을 전달하고 결과를 취합한다.

### 2.3. Captain과 Deployer

| 구분 | Captain | Deployer |
| :--- | :--- | :--- |
| 위치 | SHC 내부 멤버 중 하나 | SHC 외부 Enterprise 인스턴스 |
| 지정 | 동적 선출 | 관리자 구성 |
| 예약 검색 | 작업 할당 및 조율 | 담당하지 않음 |
| 설정 | 지원되는 런타임 변경 복제 조율 | App 및 파일 기반 설정 배포 |
| 아티팩트 | 사본 배치와 복제 조율 | 담당하지 않음 |
| 장애 영향 | 선출 중 예약 검색과 복제 중단 가능 | 신규 배포와 멤버 동기화에 영향 |

Captain도 일반 멤버처럼 사용자 검색을 수행할 수 있다. 예약 검색은 부하 등을 고려해 멤버에 할당되며 모든 작업을 Captain 혼자 실행하는 구조는 아니다.

Deployer는 클러스터마다 별도 인스턴스를 두어야 하며 해당 SHC의 멤버로 구성하지 않는다. App은 기본적으로 `$SPLUNK_HOME/etc/shcluster/apps/`에서 준비한다. Push mode에 따라 멤버 직접 배포와 Captain을 통한 설정 복제가 함께 사용된다.

사용자가 UI 또는 REST API에서 변경한 지원 대상 지식 객체는 SHC 런타임 복제 경로를 사용한다. 파일 기반 App과 지식 객체 설정은 Deployer를 사용한다. 멤버 고유 관리 URI처럼 클러스터 자체의 초기화 설정은 별도 절차를 따른다.

---

## 3. 최소 3대 구성과 Raft 합의

### 3.1. 정족수와 홀수 구성

HA를 갖춘 SHC에는 최소 세 멤버가 필요하다. 홀수 구성은 같은 장애 허용 능력을 더 적은 노드로 확보할 수 있어 유리하다. 짝수 구성도 가능하며 초기 구축 과정에서 단일 멤버로 시작하는 공식 절차도 있다. 단일 멤버 구성은 HA를 제공하지 않는다.

동적 Captain 선출에 필요한 정족수(Quorum)는 현재 살아 있는 노드 수가 아니라 등록된 전체 멤버 수 N을 기준으로 계산한다.

```text
Quorum = floor(N / 2) + 1
과반수 유지 가능 장애 수 = N - Quorum
```

| 멤버 수 | 정족수 | 허용 장애 수 | 설계 관점 |
| ---: | ---: | ---: | :--- |
| 2 | 2 | 0 | HA 확보 불가 |
| 3 | 2 | 1 | HA 최소 구성 |
| 4 | 3 | 1 | 처리 용량은 증가하나 장애 허용 수는 동일 |
| 5 | 3 | 2 | 장애 허용 수 증가 |
| 7 | 4 | 3 | 추가 자원 및 조율 비용 고려 |

이 표는 Captain 선출의 장애 허용 범위다. 검색 아티팩트 RF와 KV Store의 가용성 조건은 별도로 평가한다.

### 3.2. Raft 기반 Captain 선출

Raft는 분산 시스템에서 리더를 선출하고 합의 상태를 유지하는 알고리즘이다. 일반적인 Raft 모델에서는 Follower, Candidate, Leader 상태와 임기 번호(Term)를 이용한다. Splunk의 동적 Captain 선출을 이해하기 위해 이 모델을 개념적으로 적용할 수 있다.

![3대 SHC의 Raft 기반 Captain 선출과 정족수 상실 비교](/images/splunk/ch02-2-6-search-head-cluster-fig02.svg)

*그림 2. 정상 상태, Captain 장애, 과반수 투표에 의한 재선출, 정족수 상실의 개념적 예시. Term과 투표 순서는 설명용이다.*

1. 정상 상태에서 Captain과 멤버 간 통신이 유지된다. 일반적인 Raft 모델에서는 Leader의 Heartbeat로 선출 상태를 유지한다.
2. Captain 장애나 네트워크 단절로 선출 조건이 발생한다. 무작위 선출 타이머가 먼저 만료된 멤버가 후보가 될 수 있다.
3. 후보는 자기 표를 포함하여 등록 멤버의 과반수 동의를 얻어야 한다. 3대 중 sh-01이 실패하고 sh-02와 sh-03이 정상 통신한다면 두 표로 정족수를 충족할 수 있다.
4. 선출된 멤버가 Captain 역할을 이어받고 예약 검색 및 복제 조율을 재개한다.

Splunk Enterprise 10.6 공식 아키텍처 문서는 Captain 선출에 일반적으로 **1~2분**이 걸린다고 설명한다. 그동안 멤버는 독립적으로 Ad-hoc 검색을 처리할 수 있지만 예약 검색과 복제는 영향을 받는다. Raft의 메시지 이름과 Term 예시는 내부 구현을 그대로 재현한 패킷 분석 결과가 아니다. SHC 운영 Heartbeat와 Raft Heartbeat의 설정도 구분해야 한다.

### 3.3. 정족수를 잃는 경우

3대 SHC에서 두 멤버가 동시에 실패하면 남은 한 멤버는 과반수를 확보하지 못한다. 기존 Captain도 과반수를 잃으면 권한을 내려놓는다. 이 상태에서는 예약 보고서와 알림 실행, 설정 및 아티팩트 복제가 중단되고 생존 멤버의 Ad-hoc 검색만 가능할 수 있다.

로컬 지식 객체 변경이 성공하더라도 다른 멤버와 동기화된 상태를 보장할 수 없다. 복구가 완료되기 전에는 추가 설정 변경을 피한다. 정족수 복구가 불가능한 재해 상황에서는 공식 Static Captain 복구 절차를 검토하되 일시적인 우회 방법으로 취급한다.

---

## 4. SHC 내부 복제 메커니즘

### 4.1. 런타임 설정 복제

사용자가 sh-02의 UI에서 지원되는 대시보드나 알림을 수정하면 해당 변경 사항이 Captain에 전달되고 다른 멤버는 Captain에서 변경분을 가져와 반영한다. 이 과정에는 동기화 지연이 존재한다.

런타임 설정 복제와 Captain 조율은 멤버 간 관리 통신(기본 TCP 8089)을 이용한다. 아티팩트 복제용 포트와 구분해야 한다. 모든 파일, 인증 설정, App 설치가 자동 복제되는 것은 아니므로 공식 복제 대상과 예외를 확인한다.

멤버의 지식 객체 설정 파일을 직접 수정하면 SHC의 변경 추적 경로에 포함되지 않을 수 있다. 공용 설정과 App은 Deployer를 통해 관리하고 지원되는 런타임 변경은 UI 또는 API를 사용한다.

### 4.2. 검색 아티팩트 복제

검색 아티팩트(Search Artifact)는 검색 결과 및 관련 작업 파일이다. 기본 경로는 `$SPLUNK_HOME/var/run/splunk/dispatch/`다.

SHC는 예약 저장 검색(Scheduled Saved Search)의 아티팩트를 복제한다. Ad-hoc 검색과 실시간 검색의 결과는 복제 대상이 아니다. `replication_factor`의 기본값은 3이며, 멤버 수와 장애 허용 요구를 고려해 결정한다.

아티팩트 복제에는 초기화 시 지정한 전용 TCP 포트(예: 9100)를 사용한다. 사본을 보유하지 않은 멤버에서도 다른 멤버에 Proxy 요청을 보내 결과를 조회할 수 있다. 완전히 복제된 아티팩트의 RF와 Captain 선출 정족수는 서로 독립된 정책이다.

### 4.3. KV Store와 버전별 차이

KV Store는 App의 구조화된 데이터, Lookup Collection 및 일부 솔루션의 상태 정보를 저장한다. 클러스터 구성에서는 멤버 간 데이터 가용성과 일관성을 위한 별도의 복제 체계를 사용한다.

| 제품 버전 | KV Store 구조 |
| :--- | :--- |
| 기존 MongoDB 기반 환경 | mongod와 Replica Set, 기본 포트 8191 |
| Enterprise 10.6 | PostgreSQL 기반 cohosted KV Store 및 Storage Sidecar |

10.6에서는 지원 플랫폼의 KV Store가 PostgreSQL 기반 cohosted 구조로 전환된다. 공식 문서에는 Storage 및 PDL Sidecar 관련 포트(5432, 5433, 5434, 8008, 6432, 5435, 2380, 2379)도 명시되어 있다. 실제 로컬 바인딩과 노드 간 방화벽 요구사항은 버전별 네트워크 요구사항 및 IPC Broker 구성을 확인하며, 이 포트들을 외부에 일괄 개방하지 않는다. 따라서 이전 버전의 MongoDB 프로세스와 포트를 그대로 적용해 상태를 판단하지 않는다. 기존 MongoDB Replica Set의 Primary와 SHC Captain도 독립적인 역할이었다.

10.x의 Nascent Sidecar와 etcd 또한 별도 구성 요소다. etcd에서 사용하는 Raft 합의와 SHC Captain 선출을 동일한 리더 선출 과정으로 혼동하지 않는다. Sidecar 구성 및 포트는 설치 버전의 공식 문서를 기준으로 확인한다.

### 4.4. 복제 및 관리 통신 비교

| 통신 | 일반적인 포트 | 용도 |
| :--- | :--- | :--- |
| Splunk Web | TCP 8000 | 사용자 요청 |
| 멤버 관리 통신 | TCP 8089 | Captain 조율 및 설정 복제 |
| Deployer 관리 통신 | TCP 8089 | App Bundle 배포 |
| SHC 복제 | TCP 9100 (예시) | 검색 아티팩트 복제 |
| KV Store | 버전별 확인 | KV Store 동기화 |
| SH → CM / Peer | TCP 8089 | 클러스터 정보 및 분산 검색 |

---

## 5. 장애 시나리오별 영향

다음 표는 3대 SHC, 정상적인 LB와 Indexer 계층을 가정한다.

| 장애 | 접속·Ad-hoc | 예약 검색·복제 | 복구 |
| :--- | :--- | :--- | :--- |
| 일반 멤버 1대 | LB 전환 가능, 해당 작업 영향 가능 | 과반수 유지 시 지속 가능 | 멤버 재합류와 동기화 |
| Captain 장애 | 생존 멤버에서 조회 가능 | 선출 중 일시 중단 가능 | 과반수 선출 후 조율 재개 |
| 멤버 2대 장애 | 생존 멤버의 독립 검색 가능 | 예약 검색·복제 중단 | 과반수 및 동기화 회복 |
| Deployer 장애 | 기존 정상 검색 가능 | 기존 런타임 동작 지속 가능 | App 배포 및 재합류 경로 복구 |

검색 작업, 알림 및 로그인 상태에 실제 영향이 있는지 개별 검증한다. 멤버가 재합류할 때 자동 동기화가 실패할 수 있으므로 SHC와 KV Store의 상태를 함께 확인한다. 검색 계층 장애와 Indexer의 수집·저장 장애도 구분한다.

---

## 6. 실무 설정 및 운영 검증

### 6.1. 초기 구성 전제 조건

아래 예시는 새 실습용 Enterprise 10.6 인스턴스 세 대, 별도 Deployer, 기존 Indexer Cluster를 가정한다. 호스트명 및 관리 URI의 상호 접근, 지원 버전·OS, TLS, 리소스, 시간 동기화와 포트를 확인한다.

Deployer의 `$SPLUNK_HOME/etc/system/local/server.conf`에 SHC 공유 비밀값과 레이블을 설정한다.

```ini
[shclustering]
pass4SymmKey = REPLACE_WITH_SHARED_SECRET
shcluster_label = prod_sh_cluster
```

실제 구성에서는 같은 비기본 비밀값을 각 인스턴스에 안전하게 입력한다. 암호화된 문자열을 임의로 복사하지 않는다. 공유 비밀값은 TLS 설정과 별개다. Deployer에서 설정 반영에 필요한 재시작을 수행한다.

### 6.2. 각 멤버 초기화 및 Captain Bootstrap

다음 예시는 Bash에서 sh-01 멤버를 초기화하는 명령이다. sh-02와 sh-03에서는 `-mgmt_uri`를 각각 자신의 실제 관리 URI로 바꿔 실행한다. 서비스 계정과 관리자 인증 권한을 사용한다.

```bash
# 격리 실습 환경에서만 실행. 아래 변수는 실제 값으로 안전하게 설정한다.
/opt/splunk/bin/splunk init shcluster-config \
  -auth "$SH_AUTH" \
  -mgmt_uri https://sh-01.example.com:8089 \
  -replication_port 9100 \
  -replication_factor 3 \
  -conf_deploy_fetch_url https://deployer-01.example.com:8089 \
  -secret "$SHC_SECRET" \
  -shcluster_label prod_sh_cluster

/opt/splunk/bin/splunk restart
```

`SH_AUTH`는 해당 멤버의 관리자 인증 정보, `SHC_SECRET`은 클러스터 공유 비밀값을 나타내는 가상 변수다. CLI 인수에 전달한 실제 인증 정보는 프로세스 목록에 노출될 수 있으므로 운영에서는 승인된 보안 실행 절차를 사용하고 이 값을 파일이나 명령 이력에 기록하지 않는다.

모든 멤버 초기화와 재기동 후, 최초 클러스터 구축을 위해 한 멤버에서만 다음 명령을 실행한다.

```bash
/opt/splunk/bin/splunk bootstrap shcluster-captain \
  -servers_list "https://sh-01.example.com:8089,https://sh-02.example.com:8089,https://sh-03.example.com:8089" \
  -auth "$SH_AUTH"
```

일반적인 멤버 추가에는 `splunk add shcluster-member` 절차를 이용한다. 기존 SHC에서 초기 Bootstrap을 반복 실행하지 않는다. 재해 복구 시 재부트스트랩은 별도 공식 절차와 백업을 전제로 한다.

Indexer Cluster 연결 설정은 각 SHC 멤버에 적용한다. Indexer Cluster의 공유 비밀값은 SHC 공유 비밀값과 독립적으로 관리한다.

### 6.3. 상태 검증

다음 조회 명령은 멤버에서 실행한다. 설치 버전에 맞는 실제 출력과 MC 대시보드를 비교한다.

```bash
/opt/splunk/bin/splunk show shcluster-status --verbose
/opt/splunk/bin/splunk show kvstore-status
```

| 확인 항목 | 정상 판단 기준 |
| :--- | :--- |
| Captain | 동적 구성에서는 dynamic_captain 값 1 |
| Service ready | service_ready_flag 값 1 |
| Members | 예상 노드가 Up 상태 |
| 설정 동기화 | out_of_sync_node 값 및 마지막 복제 시각 확인 |
| 검색 아티팩트 | 복제 상태와 사본 조회 가능 여부 |
| KV Store | 설치 버전의 상태 및 동기화 확인 |

MC의 Search Head Clustering 대시보드에서 예약 검색, Artifact Replication, Configuration 상태와 App Deployment를 확인한다.

### 6.4. App 배포와 순차 재시작

Deployer에서 전체 App Bundle의 내용, 변경 영향과 백업을 검토하고 다음 명령을 실행한다. `-target`에는 정상 SHC 멤버의 관리 URI를 지정한다.

```bash
# 반드시 Deployer에서만 실행
/opt/splunk/bin/splunk apply shcluster-bundle \
  -target https://sh-01.example.com:8089 \
  -auth "$DEPLOYER_AUTH"
```

`DEPLOYER_AUTH`는 배포 명령의 인증 정보 예시다. SHC 멤버에서 이 명령을 실행하면 기존 App과 사용자 콘텐츠가 삭제될 수 있으므로 실행 위치를 반드시 확인한다. App 누락 또는 삭제, Push mode에 따라 기존 설정이 바뀔 수 있다.

계획된 재시작은 상태 검증 후 승인된 작업 창구에서 진행한다.

```bash
# SHC 멤버에서 실행
/opt/splunk/bin/splunk rolling-restart shcluster-members
```

검색 영향을 줄이기 위해 Searchable Rolling Restart를 검토할 수 있다. 모든 검색의 완료나 무중단을 보장하지 않으며, 작업 중 과반수와 충분한 잔여 자원을 유지한다.

### 6.5. 복귀 멤버의 동기화 실패 대응

장시간 중단된 멤버의 설정 동기화가 실패하면 MC, `show shcluster-status` 및 내부 로그에서 원인을 확인한다. 공식 절차에 따라 `splunk resync shcluster-replicated-config`를 검토할 수 있으나 해당 멤버의 복제 대상 로컬 변경 사항을 덮어쓸 수 있는 작업이다. 백업과 변경 승인, 정상 Captain 확인을 선행한다. KV Store 복구는 이 명령과 별개의 절차다.

위 설정과 명령은 학습용 예시이며 실제 클러스터에 적용한 결과는 아니다.

---

## 핵심 내용 정리

SHC는 과반수 기반 Captain 선출로 검색 계층의 가용성을 높이고 사용자 접속과 예약 작업을 분산한다. Captain이 지원되는 런타임 변경과 아티팩트 복제를 조율하며, 외부 Deployer는 App과 파일 기반 설정을 배포한다. 멤버 정족수, 아티팩트 RF, KV Store의 가용성은 각각 독립적인 조건으로 점검해야 한다.

**관련 글:** [Splunk 분산 환경의 관리 서버](/posts/00-splunk-learning/ch02-2-4-management-servers/)

## 참고 자료

- [Splunk Enterprise 10.6 — Search head clustering architecture](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/overview-of-search-head-clustering/search-head-clustering-architecture)
- [System requirements and deployment considerations](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/deploy-search-head-clustering/system-requirements-and-other-deployment-considerations-for-search-head-clusters)
- [Use a load balancer with search head clustering (10.4)](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.4/deploy-search-head-clustering/use-a-load-balancer-with-search-head-clustering)
- [Deploy a search head cluster](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/deploy-search-head-clustering/deploy-a-search-head-cluster)
- [Choose the replication factor](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/configure-search-head-clustering/choose-the-replication-factor-for-the-search-head-cluster)
- [Configuration updates that the cluster replicates](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/update-search-head-cluster-members/configuration-updates-that-the-cluster-replicates)
- [Use the deployer to distribute apps and configuration updates](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/update-search-head-cluster-members/use-the-deployer-to-distribute-apps-and-configuration-updates)
- [Handle failure of a search head cluster member](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/manage-search-head-clustering/handle-failure-of-a-search-head-cluster-member)
- [Runtime considerations](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/troubleshoot-search-head-clustering/runtime-considerations)
- [Use static captain to recover from loss of majority](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/manage-search-head-clustering/use-static-captain-to-recover-from-loss-of-majority)
- [Add a cluster member](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/manage-search-head-clustering/add-a-cluster-member)
- [Restart the search head cluster](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/manage-search-head-clustering/restart-the-search-head-cluster)
- [Use the CLI to view information about a search head cluster](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/troubleshoot-search-head-clustering/use-the-cli-to-view-information-about-a-search-head-cluster)
- [About the app key value store](https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/10.6/administer-the-app-key-value-store/about-the-app-key-value-store)
- [Upgrade to a cohosted KV store](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/administer-the-app-key-value-store/upgrade-to-a-cohosted-kv-store)
- [About Splunk sidecars](https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/10.6/splunk-sidecars/about-splunk-sidecars)
- [server.conf 10.6 reference](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/server.conf)
