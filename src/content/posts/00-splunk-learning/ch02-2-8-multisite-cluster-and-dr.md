---
title: "Multisite Cluster와 재해 복구(DR)"
description: "Multisite Indexer Cluster의 사이트별 복제 정책, Search Affinity, Forwarder 장애 전환 및 재해 복구 설계와 검증 방법을 정리한다."
category: 00-splunk-learning
publishedAt: "2026-12-17T13:47:25+09:00"
chapter: 2
section: 8
tags: [Splunk, SplunkArchitecture, MultisiteCluster, DisasterRecovery, SearchAffinity, IndexerCluster, HighAvailability]
draft: false
---

## 개요

Single-Site Indexer Cluster는 개별 Peer 장애에 대비해 Bucket 사본을 여러 노드에 보관한다. 그러나 모든 Peer가 동일한 데이터센터에 있으면 정전이나 회선 단절로 사이트 전체에 접근할 수 없게 되는 위험이 남는다.

<strong>Multisite Indexer Cluster</strong>는 서로 다른 사이트에 Bucket 사본을 배치하여 사이트 단위 장애에 대한 데이터 보호와 검색 가용성을 높이는 구조다. 사이트별 복제 정책, Search Affinity, 수집 우회 및 관리·검색 계층의 재해 복구(DR, Disaster Recovery) 조건을 살펴본다.

Splunk Enterprise 10.6의 일반적인 로컬 스토리지 기반 클러스터를 기준으로 설명한다. SmartStore는 원격 객체 저장소와 캐시의 별도 DR 설계가 필요하다. 호스트명과 구성은 학습용 가상 예시다.

---

## 1. Single-Site와 Multisite 구조

Single-Site의 RF와 SF는 사본을 서로 다른 Peer에 배치하지만 물리적 사이트별 최소 사본 수를 지정하지 않는다. Multisite에서는 Indexer의 논리적 위치를 `site1`, `site2` 등으로 식별하고 사이트별 복제 정책을 적용한다.

![Multisite Indexer Cluster의 교차 복제와 Search Affinity 구성도](/images/splunk/ch02-2-8-multisite-cluster-fig01.svg)

*그림 1. Site 1 유입 Bucket B1의 사본 배치 예시. 두 사이트의 독립 Search Head와 외부 장애 영역의 활성 Cluster Manager를 가정한다.*

- **Cluster Manager(CM):** 전체 사이트를 하나의 활성 Manager가 조율한다. 사이트별 RF/SF, Primary 지정, Generation과 설정 배포를 관리한다.
- **Peer:** 최초 인덱싱이 일어난 사이트를 Bucket의 Origin Site로 정하고 다른 Peer에 데이터를 복제한다. 예제 복제 포트는 TCP 9887이다.
- **Forwarder:** Indexer Discovery를 사용하는 경우 `site` 값으로 전송 대상 사이트를 지정한다. 사이트 전환은 별도 정책이 필요하다.
- **Search Head:** 사이트에 할당된 검색 가능 사본을 활용해 원격 검색 결과 전송을 줄일 수 있다.

물리적으로 독립된 관리 위치를 두더라도 그 위치에 Indexer가 없으면 별도의 데이터 복제 사이트로 계산할 필요는 없다. 예제에서는 데이터 사이트 두 곳과 별도 관리 장애 영역을 구분한다.

---

## 2. 사이트 단위 복제 정책

### 2.1. 정책 문법

CM의 `server.conf [clustering]`에서 다음 두 설정을 지정한다.

```ini
site_replication_factor = origin:2, site1:1, site2:1, total:3
site_search_factor = origin:1, site1:1, site2:1, total:2
```

| 키워드 | 의미 |
| :--- | :--- |
| `origin:n` | 해당 Bucket이 최초 인덱싱된 사이트의 최소 사본 수 |
| `siteN:n` | 명시된 사이트에 보관할 최소 사본 수 |
| `total:n` | 클러스터 전체의 사본 수 |

`origin`과 `total`은 필수이며 사이트별 항목은 선택 사항이다. 모든 수는 양의 정수로 지정한다. Origin Site에 명시적 사이트 값도 존재하면 두 값을 더하지 않고 큰 값을 적용한다.

RF는 검색 가능 여부와 관계없이 전체 Bucket 사본 수를 결정한다. SF는 그중 검색에 필요한 인덱스 파일까지 가진 사본 수를 결정한다.

### 2.2. 대표 정책 세 가지

아래 예시는 두 사이트에 Peer가 각각 두 대 이상 있고 정책을 충족한 Bucket을 가정한다.

| 패턴 | Site RF | Site SF |
| :--- | :--- | :--- |
| A. 3사본 | `origin:2, site1:1, site2:1, total:3` | `origin:1, site1:1, site2:1, total:2` |
| B. 4사본 | `origin:2, site1:2, site2:2, total:4` | `origin:1, site1:1, site2:1, total:2` |
| C. 원본 사이트 검색 집중 | `origin:2, site1:1, site2:1, total:3` | `origin:2, total:2` |

Site 1에서 인덱싱된 Bucket의 사본 배치를 비교하면 다음과 같다. S는 검색 가능한 사본, R은 비검색 사본이다.

| 패턴 | Site 1 | Site 2 | Site 1 장애 후 |
| :--- | :--- | :--- | :--- |
| A | S 1 + R 1 | S 1 | 검색 가능 사본 1개 생존 |
| B | S 1 + R 1 | S 1 + R 1 | 전체 사본 2개 생존 |
| C | S 2 | R 1 | 검색 가능 사본 재구축 필요 |

패턴 A는 양쪽 사이트에 검색 가능 사본을 확보한다. 패턴 B는 스토리지 비용이 증가하지만 사이트 장애 후에도 전체 사본 두 개가 남는다. 단, 두 검색 가능 사본이 남는 것은 아니다.

패턴 C는 검색 가능 사본을 Origin Site에 집중한다. Site 2에서 새 Bucket이 인덱싱되면 Site 2에 검색 가능 사본 두 개가 배치된다. 고정된 Site 1 전용 정책으로 해석해서는 안 된다. 원격 사이트에 검색 사본을 보장하지 않으므로 로컬 완결 검색과 빠른 DR 검색이 필요한 환경에는 적합하지 않을 수 있다.

### 2.3. 정책 유효성 및 최소 Peer 수

사이트별 정책의 합을 계산할 때는 모든 가능한 Origin Site를 고려해야 한다. 모든 사이트가 명시된 경우 각 Origin Site마다 다음 최소 요구량을 계산한다.

```text
원본 사이트 최소 사본 = max(origin, 해당 site 값)
나머지 사이트 최소 사본 = 해당 site 값
필요 total = 각 Origin 경우에 대한 최소 사본 합의 최댓값
```

일부 사이트만 명시되었다면 공식 문서의 규칙에 따라 `total`은 명시 사이트 값의 합과 `origin`을 더한 값 이상이어야 한다. 추가 사본은 비명시 사이트 등 클러스터의 배치 규칙에 따라 결정된다.

SF의 Origin 및 total은 RF의 해당 값 이하로 설정한다. SF에 특정 사이트를 명시하려면 RF의 명시 사이트에도 포함되어야 하며 해당 RF 값을 초과할 수 없다. 각 사이트에는 필요한 만큼 서로 다른 Peer가 있어야 한다.

정책 A에서는 Site 1과 Site 2가 각각 Origin이 될 수 있으므로 양쪽에 두 대 이상의 Peer가 필요하다. 기본 Single-Site 설정인 `replication_factor=3`, `search_factor=2`가 남아 있을 경우 작은 사이트에서 초기 상태 문제가 발생할 수 있다. 신규 구성 예제에서는 두 값을 모두 2로 지정한다. 기존 클러스터를 전환할 때는 기존 Bucket의 정책과 마이그레이션 요구조건을 별도로 확인한다.

---

## 3. Search Affinity의 동작 원리

### 3.1. 사이트별 Primary

Search Affinity는 Search Head가 가능한 한 같은 사이트의 검색 가능 사본으로부터 결과를 받게 하는 기능이다. 사이트에 전체 검색 가능 사본이 있고 해당 사이트에 Search Head가 존재하면 CM이 해당 사이트의 Primary 집합을 관리한다.

검색을 시작한 SH는 클러스터 전체 Peer에 요청을 전달한다. 정상적인 로컬 검색 상태에서는 같은 사이트의 Primary를 보유한 Peer가 해당 Bucket을 검색하여 결과를 반환한다. 같은 Bucket이 여러 사이트에 존재해도 검색에 적용된 Generation과 Primary 선택으로 중복 집계를 방지한다.

따라서 정상 상태에서도 관리 통신 및 검색 요청의 WAN 사용은 가능하다. 절감되는 핵심 비용은 원격 Peer의 검색 처리 및 결과 전송이다.

### 3.2. 원격 검색과 site0

로컬 사이트에서 필요한 Primary를 제공할 수 없으면 원격 사이트의 검색 가능 사본을 활용할 수 있다. 로컬 복구가 끝난 뒤 새 검색은 다시 로컬 사본을 우선한다. 원격에도 필요한 검색 가능 사본이 없다면 누락 또는 재구축 지연이 발생한다.

Search Head의 `site = site0`은 Search Affinity를 비활성화한다. 이 경우 클러스터 전역의 site0 Primary를 기준으로 검색하므로 사이트마다 서로 다른 Primary를 사용하지 않는다.

SHC와 Multisite Indexer Cluster를 연동할 때 Splunk 공식 문서는 SHC 멤버를 site0으로 설정하는 것을 권장한다. SHC 자체에는 사이트 인식 기능이 없다. 로컬 Search Affinity가 필요한 독립 SH와 SHC의 구성 기준을 구분한다.

---

## 4. 사이트 장애와 재해 복구

![Site 1 장애 이후 수집 우회, Site 2 검색 및 관리 계층 보호](/images/splunk/ch02-2-8-multisite-cluster-fig02.svg)

*그림 2. Site 2에 검색 가능 사본이 이미 존재하고 활성 CM 및 전환 경로가 생존한 경우의 DR 시나리오.*

### 4.1. Site 1 전체 장애

패턴 A 또는 B의 정책을 충족한 상태에서 Site 1을 잃었다고 가정한다.

1. CM은 장애를 감지하고 필요한 Primary와 Generation을 갱신한다. Site 2에서 기존 검색 가능 사본을 이용할 수 있다. 장애 당시 진행 중인 검색은 영향을 받을 수 있다.
2. 생존 Forwarder는 구성된 사이트 장애 전환 정책에 따라 Site 2로 전송 대상을 바꾼다. 원본 서버 자체가 중단되었다면 그 서버의 신규 로그 생성 및 수집까지 유지할 수는 없다.
3. Site 2의 SH 또는 별도 SHC로 사용자 접속을 전환한다. DNS, GSLB, LB 상태 확인 및 인증 구성이 실제로 동작해야 한다.
4. Site 1이 복구되면 CM은 누락된 사본의 Fix-up을 조율한다. WAN 복구, Peer 재등록, 복제량 및 사이트별 정책 충족 상태를 확인한다.

명시된 사이트에 사본을 배치할 수 없으면 클러스터는 해당 사이트 복귀에 대비해 일부 사본 배치를 유보한다. 생존 사이트의 Peer 수가 충분해도 사이트별 RF/SF 정책은 미충족일 수 있다. 검색 가능 상태와 완전한 복제 상태를 구분해야 한다.

### 4.2. RPO와 RTO

| 지표 | 의미 | 검증 기준 |
| :--- | :--- | :--- |
| RPO | 허용 가능한 데이터 손실 시점 | 재해 직전 어느 이벤트까지 복구 가능한지 |
| RTO | 서비스 복구 목표 시간 | 수집과 검색이 정상 수준으로 돌아오는 시간 |

복제된 사본을 활용하면 RPO와 RTO를 줄일 수 있다. 그러나 재해 직전 원격 사이트에 반영되지 않은 데이터, Forwarder 큐, 원본 보존, ACK 정책 및 검색 전환 시간에 따라 실제 결과가 달라진다. RF/SF만으로 RPO 0 또는 무중단을 보장할 수 없다.

Indexer ACK(`useACK=true`)도 사이트 간 복제 완료의 절대 보장은 아니다. CM의 ACK 정책과 장애 당시 실제 사본 분포를 함께 확인한다.

### 4.3. Cluster Manager 보호

활성 CM이 중단되면 기존 수집과 검색이 가능한 범위에서 유지되지만 Primary 재지정, Fix-up, Discovery 갱신 등 새로운 조율이 제한된다.

관리 장애 영역을 데이터 사이트와 분리하거나 Splunk의 Cluster Manager Redundancy 기능을 이용한다. 자동 또는 수동 전환 모드, Standby 간 설정 동기화, 공통 접속 주소 전환과 TLS를 함께 설계한다. 자동 Manager 선출을 구성하더라도 DNS 등의 클라이언트 접속 전환은 별도 준비가 필요하다. 독립 위치의 단일 CM도 자체 장애점이 될 수 있다.

사이트가 내려간 상태에서 CM을 재기동하면 전체 복제 정책을 만족할 Peer가 부족해 인덱싱 시작이 차단될 수 있다. 공식 복구 절차의 `splunk set indexing-ready`는 이 조건에서 인덱싱을 허용하는 예외 조치다. 데이터 보호 수준이 저하된 상태에서 실행하는 작업이므로 장애 대응 승인과 상태 확인을 거친다.

### 4.4. SHC의 정족수와 사이트 배치

SHC는 Indexer의 사이트별 RF/SF와 다른 과반수 조건을 사용한다.

| SHC 배치 | 사이트 장애 후 Captain 선출 가능성 |
| :--- | :--- |
| 2 + 2 (4대) | 어느 사이트 장애에도 2/4만 남아 과반수 3 미충족 |
| 2 + 2 + 1 (5대) | 어느 한 사이트 장애에도 최소 3/5 생존 |
| 사이트별 독립 SHC | 각 클러스터 내부 정족수 유지 여부에 따름 |

2+2+1 배치는 단일 사이트 장애의 정족수 계산 예시다. WAN 지연, 아티팩트 RF, KV Store 가용성 및 버전별 요구조건까지 충족해야 한다.

별도 SHC를 두면 사이트 장애 영역을 나눌 수 있다. 다만 Deployer 배포와 Git을 통한 App 관리만으로 UI에서 생성한 모든 지식 객체, 사용자 상태, KV Store 및 예약 검색 결과가 자동 동기화되지는 않는다. 별도 백업·동기화와 중복 예약 알림 방지 정책이 필요하다. SHC의 site0 권장 사항도 적용하여 설계를 검토한다.

### 4.5. WAN과 복제 비용

복제 트래픽뿐 아니라 검색 요청 및 결과, Knowledge Bundle, 재해 후 Fix-up에 필요한 대역폭과 지연을 계산한다. WAN 혼잡은 복제 지연과 큐 적체를 유발할 수 있다. 회선의 실제 처리량, 패킷 손실, ACK 지연 및 복구 시 추가 부하를 측정한다.

---

## 5. 설정 구조와 검증

### 5.1. CM과 Peer 설정

신규 로컬 스토리지 기반 실습 환경에서 Site 1과 Site 2에 각각 Peer 두 대, 독립 SH를 배치한다고 가정한다. 기존 클러스터에는 공식 마이그레이션 절차를 사용한다.

```ini
# CM: $SPLUNK_HOME/etc/system/local/server.conf
[general]
site = site1

[clustering]
mode = manager
multisite = true
available_sites = site1,site2
replication_factor = 2
search_factor = 2
site_replication_factor = origin:2, site1:1, site2:1, total:3
site_search_factor = origin:1, site1:1, site2:1, total:2
forwarder_site_failover = site1:site2, site2:site1
pass4SymmKey = REPLACE_WITH_CLUSTER_SECRET
cluster_label = prod_multisite_cluster

[indexer_discovery]
pass4SymmKey = REPLACE_WITH_DISCOVERY_SECRET
```

관리 노드의 논리적 `site` 값과 물리적 위치를 구분한다. `forwarder_site_failover`는 각 사이트에 전송하도록 지정된 Discovery Forwarder의 대체 사이트를 정의한다. 두 공유 비밀값은 서로 다른 값을 사용한다.

```ini
# Site 2 Peer: server.conf
[general]
site = site2

[clustering]
mode = peer
manager_uri = https://cm-01.example.com:8089
pass4SymmKey = REPLACE_WITH_CLUSTER_SECRET

[replication_port://9887]
```

Site 1 Peer에는 `site = site1`을 지정한다. 각 Peer의 S2S 수신 포트 및 CM의 공용 인덱스 설정(`repFactor = auto`)도 필요하다. 위 복제 리스너는 기본 구조 예시이며 운영에서는 앞 절에서 다룬 TLS 복제 설정을 검토한다.

### 5.2. Search Head 및 Forwarder 설정

```ini
# Site 2 독립 Search Head: server.conf
[general]
site = site2

[clustering]
mode = searchhead
multisite = true
manager_uri = https://cm-01.example.com:8089
pass4SymmKey = REPLACE_WITH_CLUSTER_SECRET
```

SHC 멤버에 적용할 때는 site0 권장 구성을 참고한다.

```ini
# Site 1 Forwarder: server.conf
[general]
site = site1
```

```ini
# Forwarder: outputs.conf
[indexer_discovery:prod_cm]
pass4SymmKey = REPLACE_WITH_DISCOVERY_SECRET
manager_uri = https://cm-01.example.com:8089

[tcpout]
defaultGroup = prod_peers

[tcpout:prod_peers]
indexerDiscovery = prod_cm
useACK = true
```

Indexer Discovery에서 Forwarder의 site를 지정하면 기본적으로 그 사이트로만 전송한다. 사이트의 모든 대상이 불가할 때 다른 사이트를 사용하려면 CM의 장애 전환 정책이 필요하다. Forwarder의 site0은 모든 사이트를 수신 후보로 사용한다.

비밀값 자리표시자는 실제 환경에 맞게 안전하게 설정하고, S2S TLS 및 관리 인증서 신뢰 체인은 별도 구성한다. 노드별 초기화와 재시작은 공식 순서를 따르며 운영 중인 Peer에 일반 restart를 임의로 실행하지 않는다.

### 5.3. 정상 상태 확인

CM에서 클러스터 상태를 확인한다.

```bash
/opt/splunk/bin/splunk show cluster-status --verbose
```

각 노드에서 병합된 사이트와 클러스터 설정을 확인한다.

```bash
/opt/splunk/bin/splunk btool server list general --debug
/opt/splunk/bin/splunk btool server list clustering --debug
```

Forwarder에서는 실제 전송 연결을 확인한다.

```bash
/opt/splunkforwarder/bin/splunk list forward-server
```

CM 대시보드에서 사이트별 Peer와 Bucket 사본, 검색 가능 상태, RF/SF 충족 여부를 확인한다. 출력 형식은 버전에 따라 다를 수 있다. btool은 디스크 설정의 병합 결과를 보여 주므로 실제 실행 상태는 연결 및 상태 조회로 검증한다.

### 5.4. Search Affinity 및 DR 검증

각 사이트의 독립 SH에서 권한이 있는 테스트 인덱스를 검색한다.

```spl
index=web_idx earliest=-15m
| stats count by splunk_server
```

정상적인 로컬 검색 상태라면 해당 사이트의 Peer가 결과를 반환하는지 확인한다. 결과에 원격 Peer가 포함될 경우 site 설정, Primary 배치, 검색 가능 사본 누락 및 Fix-up 상태를 조사한다. 이 SPL만으로 모든 Bucket의 복제 상태나 WAN 트래픽 부재를 증명할 수는 없다.

격리된 실습 환경에서 고유한 이벤트 ID를 가진 테스트 로그를 사용하여 다음 항목을 기록한다.

| 검증 단계 | 확인할 내용 |
| :--- | :--- |
| 정상 | 양쪽 사이트의 Bucket 배치 및 이벤트 수 |
| 사이트 장애 | 생존 CM과 Forwarder 연결 전환, 사용자 접속 |
| 장애 중 | 누락 이벤트, 신규 적재, 예약 검색, 복구 소요 시간 |
| 복구 후 | Fix-up, 사이트별 RF/SF 회복, 중복 및 누락 확인 |

실제 장애를 유발하는 시험은 운영 승인, 원본 데이터 보호 및 롤백 계획을 전제로 한다. 본문의 구성과 명령은 학습 예시이며 실제 클러스터에서 실행한 결과는 아니다.

---

## 핵심 내용 정리

Multisite Indexer Cluster는 사이트별 RF/SF로 Bucket 사본을 여러 장애 영역에 배치하고 Search Affinity를 이용해 원격 검색 결과 전송을 줄인다. DR을 완성하려면 Forwarder 전환, Manager 가용성, SHC 정족수, 사용자 접속 경로 및 WAN 복구까지 검증해야 한다.

**관련 글:** [Indexer Cluster의 구조와 동작 원리](/posts/00-splunk-learning/ch02-2-5-indexer-cluster/) · [Search Head Cluster의 구조와 동작 원리](/posts/00-splunk-learning/ch02-2-6-search-head-cluster/)

## 참고 자료

- [Splunk Enterprise 10.6 — Multisite indexer cluster architecture](https://help.splunk.com/en/data-management/manage-splunk-enterprise-indexers/10.6/overview-of-indexer-clusters-and-index-replication/multisite-indexer-cluster-architecture)
- [Configure the site replication factor](https://help.splunk.com/en/data-management/manage-splunk-enterprise-indexers/10.6/deploy-and-configure-a-multisite-indexer-cluster/configure-the-site-replication-factor)
- [Configure the site search factor](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.6/deploy-and-configure-a-multisite-indexer-cluster/configure-the-site-search-factor)
- [Configure multisite indexer clusters with server.conf](https://help.splunk.com/en/data-management/manage-splunk-enterprise-indexers/10.6/deploy-and-configure-a-multisite-indexer-cluster/configure-multisite-indexer-clusters-with-server.conf)
- [Implement search affinity](https://help.splunk.com/en/data-management/manage-splunk-enterprise-indexers/10.6/deploy-and-configure-a-multisite-indexer-cluster/implement-search-affinity-in-a-multisite-indexer-cluster)
- [Use indexer discovery](https://help.splunk.com/en/data-management/manage-splunk-enterprise-indexers/10.6/get-data-into-the-indexer-cluster/use-indexer-discovery-to-connect-forwarders-to-peer-nodes)
- [Deploy a search head cluster in a multisite environment](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/deploy-search-head-clustering/deploy-a-search-head-cluster-in-a-multisite-environment)
- [Implement cluster manager redundancy](https://help.splunk.com/en/data-management/manage-splunk-enterprise-indexers/10.6/configure-the-manager-node/implement-cluster-manager-redundancy)
- [Restart indexing after manager restart or site failure](https://help.splunk.com/en/data-management/manage-splunk-enterprise-indexers/10.6/manage-a-multisite-indexer-cluster/restart-indexing-in-multisite-cluster-after-manager-restart-or-site-failure)
- [Migrate a single-site cluster to multisite](https://help.splunk.com/en/data-management/manage-splunk-enterprise-indexers/10.6/deploy-and-configure-a-multisite-indexer-cluster/migrate-an-indexer-cluster-from-single-site-to-multisite)
