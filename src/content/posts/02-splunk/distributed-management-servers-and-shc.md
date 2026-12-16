---
title: "분산 환경 관리 서버와 SHC 아키텍처"
description: "Splunk 분산 환경의 DS, CM, Deployer, LM 역할과 설정 배포 방식, Search Head Cluster의 Captain 선출 및 고가용성 구조를 정리한다."
category: 02-splunk
publishedAt: "2026-12-16T14:24:46+09:00"
tags: [Splunk, SplunkArchitecture, SHC, DeploymentServer, ClusterManager, Deployer, Captain]
draft: false
---

## 개요

소규모 분산 환경에서는 Forwarder, Indexer, Search Head 세 가지 기본 구성 요소만으로 Splunk를 운영할 수 있다. Forwarder는 Indexer로 데이터를 전송하고, Search Head는 Indexer에 검색 요청을 보내 결과를 받는다. 하지만 수집 대상 서버가 수십~수백 대로 늘어나고 동시 접속자와 데이터 저장량이 커지면, 개별 서버에 직접 접속해 설정을 관리하거나 단일 Search Head로 모든 검색을 감당하기 어려워진다.

이 글에서는 Splunk 분산 환경에서 운영·배포·집계를 전담하는 **관리 서버 4종(DS·CM·Deployer·LM)**의 역할과 배포 방식 차이, 그리고 검색 계층의 고가용성을 위한 **Single Search Head와 Search Head Cluster(SHC) 아키텍처**의 동작 원리를 정리한다. *(본문의 구성도는 공식 아키텍처 개념을 바탕으로 일반화해 재구성한 예시다.)*

---

## 1. 분산 환경 관리 서버 4종 (DS · CM · Deployer · LM)

규모가 커진 분산 환경에서는 데이터 처리 노드(Forwarder, Indexer, Search Head) 외에 **관리를 전담하는 4종류의 서버 역할**이 각각의 대상을 맡는다. 실제 서버 대수와 역할의 겸용 여부는 배포 규모 및 공식 구성 요건에 따라 달라진다.

```text
[DS] ◀── Phone Home ── [Forwarder (UF) 다수]
     ─── App 전송 ────▶

[CM] ─── 번들 배포 ───▶ [Indexer Cluster (Peer)]

[Deployer] ── 번들 배포 ──▶ [SHC 멤버 / Captain]

[LM] ◀── 사용량 보고 ── [Indexer 등 License Peer]
     ─── 라이선스 관리 ─▶
```

### 1.1. 각 관리 서버의 역할과 담당 대상

- **Deployment Server (DS) — 설정 및 App 배포 서버**
  - 수십~수백 대의 Universal Forwarder(UF)에 일일이 접속해 `inputs.conf`를 수정하는 대신, DS 한 곳에 App과 수집 설정을 올려두고 일괄 배포한다.
  - 각 UF는 `deploymentclient.conf`에 DS 주소를 등록해 연결한다.
  - UF뿐 아니라 HF, 비클러스터 Indexer, 비클러스터 Search Head에도 배포할 수 있다. Indexer Cluster의 Peer와 SHC 멤버에 대한 공통 설정 배포에는 각각 CM과 Deployer를 사용한다.

- **Cluster Manager (CM) — Indexer Cluster 총괄 서버**
  - 여러 Indexer를 묶어 운영하는 Indexer Cluster에서 각 Indexer(Peer Node)의 상태를 감시한다.
  - 장애 시 데이터 유실을 방지하기 위한 복제(Replication)를 조율하고, `indexes.conf` 같은 클러스터 공용 설정 번들을 전체 Indexer에 일괄 배포한다.

- **Deployer — Search Head Cluster 전용 배포 서버**
  - Search Head Cluster(SHC) 바깥의 Splunk Enterprise 인스턴스에서 동작하며, 클러스터 전체 멤버에게 신규 App과 기본 `.conf` 설정 번들을 일괄 배포한다.

- **License Manager (LM) — 라이선스 및 사용량 집계 서버**
  - Splunk 라이선스를 중앙에서 관리한다. 데이터 인입량 기반 라이선스의 경우, 각 Indexer가 보고하는 일일 인덱싱 데이터 용량(GB)을 집계하고 라이선스 풀을 관리한다. 설정이나 App 배포는 수행하지 않는다.

### 1.2. 왜 DS는 Pull이고, CM·Deployer는 Push일까?

| 관리 서버 | 담당 대상 | 배포 방식 | 동작 방식 |
| --- | --- | --- | --- |
| **Deployment Server (DS)** | Forwarder 등 배포 클라이언트 | **Pull (가져오기)** | 클라이언트가 주기적으로 DS에 먼저 접속해 변경된 App을 받아감 |
| **Cluster Manager (CM)** | Indexer Cluster (Peer) | **Push (관리자 주도 배포)** | 관리자가 배포 명령을 실행하면 CM이 전체 Peer에 번들 배포 절차를 시작함 |
| **Deployer** | Search Head Cluster (SHC) | **Push (관리자 주도 배포)** | 관리자가 배포 명령을 실행하면 Deployer가 SHC에 번들을 배포함 |
| **License Manager (LM)** | Indexer 등 License Peer | **배포 없음** | 라이선스 사용량 집계 및 라이선스 관리 |

- **DS가 Pull 방식인 이유:** Forwarder는 수백 대 이상으로 흩어져 있고 신규 증설이나 일시 중단이 잦다. 중앙에서 일일이 접속해 밀어 넣기보다, 각 UF가 `deploymentclient.conf`의 `phoneHomeIntervalInSecs` 주기에 맞춰 DS에 주기적으로 연락(Phone Home)하고 변경된 App을 받아가는 구조다.
- **CM과 Deployer가 Push 방식인 이유:** Indexer Cluster와 SHC는 여러 노드가 하나의 시스템처럼 맞물려 동작한다. 노드마다 제각각 다른 시점에 설정이 바뀌거나 재시작되면 복제·검색에 영향을 줄 수 있으므로, 관리자가 작업 가능한 시점에 배포 명령을 실행해 클러스터 전체에 적용한다.

여기서 Push는 **관리자가 중앙에서 배포를 시작하는 방식**을 의미한다. 실제 전송 과정에는 Peer가 CM에서 번들을 다운로드하는 동작도 포함된다. Deployer 역시 Push 모드에 따라 기본 설정 번들을 멤버에게 직접 보내거나 로컬 설정 번들을 Captain을 통해 복제한다.

CM은 `splunk apply cluster-bundle`, Deployer는 `splunk apply shcluster-bundle` 명령을 사용한다. 설정에 따라 재시작이 필요할 수 있으며, 신규 또는 재합류 노드가 최신 번들을 가져오는 경우도 있다.

---

## 2. Single Search Head vs Search Head Cluster (SHC)

실무에서 **Single**은 서버 1대에 여러 역할을 올린 단독 인스턴스(Single Instance)를 뜻하기도 하지만, SHC와 대비할 때는 주로 검색 창구인 Search Head를 1대만 운영하는 비클러스터 구성(Single Search Head)을 가리킨다.

### 2.1. Single Search Head의 한계와 SHC 구조

Single Search Head는 구조가 단순하고 Deployer 없이 해당 서버에 직접 App과 설정을 적용할 수 있어 관리가 쉽다. 반면 동시 사용자와 예약 검색이 늘어나면 부하가 집중되고, 해당 1대가 장애나 점검으로 중단되면 전체 검색·대시보드 서비스가 멈추는 단일 장애점(SPOF)이 된다.

이를 해결하기 위해 Search Head를 일반적으로 **3대 이상**으로 묶어 고가용성을 확보하는 것이 Search Head Cluster(SHC)다. 사용자 접속을 여러 멤버에 분산하려면 앞단에 로드밸런서를 구성할 수 있다. 로드밸런서는 SHC 자체의 필수 구성 요소는 아니다.

```text
                  [ Deployer ]
                       │
          ┌────────────┼────────────┐
          ▼            ▼            ▼
    ┌──────────┐ ┌──────────┐ ┌──────────┐
    │   SH1    │ │   SH2    │ │   SH3    │
    │  Member  │↔│ Captain  │↔│  Member  │
    └──────────┘ └──────────┘ └──────────┘
          ▲            ▲            ▲
          └────────────┼────────────┘
                  [ Load Balancer ]
                       ▲
                     Users
```

위 구성도는 멤버 간 복제와 사용자 접속 분산을 단순화한 예시다. SHC의 모든 멤버는 서로 통신할 수 있어야 하며, Deployer의 상세 배포 경로는 Push 모드에 따라 달라진다. 각 Search Head는 검색을 수행하기 위해 Indexer(Search Peer)와 통신한다.

### 2.2. SHC가 고가용성을 위해 최소 3대를 사용하는 이유

SHC는 클러스터 내부 멤버 중 1대를 리더 역할인 **Captain**으로 선출해 운영하며, 선출에는 **전체 멤버의 과반수(50% 초과) 합의**가 필요하다.

- **2대 구성의 문제:** 1대가 장애로 내려가면 남은 1대는 전체의 딱 50%이므로 과반수를 충족하지 못해 정상적인 선출이 불가능하다. 두 서버 사이 네트워크만 단절되어도 과반수를 확보할 수 없다. 과반수 규칙은 서로 단절된 그룹이 동시에 Captain을 선출하는 충돌(Split-brain)을 방지한다.
- **3대 구성의 이점:** 3대 중 1대에 장애가 발생해도 남은 2대가 과반수(2/3)를 유지한다. 장애 노드가 Captain이었다면 새 Captain을 자동 선출할 수 있다. 다만 선출에는 일반적으로 1~2분이 소요되므로 모든 검색 및 예약 작업의 무중단을 보장하지는 않는다.

홀수 구성은 필수 조건이 아니며, 같은 장애 허용 수준을 더 적은 노드로 충족하는 데 유리하다. 예를 들어 3대와 4대는 모두 1대 장애를 허용하지만, 5대는 2대 장애까지 과반수를 유지한다. 필요한 멤버 수는 최소 3대이면서 SHC의 복제 계수(Replication Factor) 이상이어야 한다.

예외적으로 향후 확장을 위한 초기 단일 멤버 SHC도 구성할 수 있지만, 이 경우 고가용성을 제공하지 못한다.

---

## 3. SHC 내부 운영 원리: Captain vs Deployer

Search Head가 여러 대로 늘어나면 두 가지 운영 과제가 생긴다. *"예약 알림이 3대에서 중복 실행되지 않게 누가 분배하는가?"*와 *"새 App과 대시보드를 모든 멤버에 어떻게 똑같이 맞추는가?"*이다. SHC는 이 역할을 **내부의 Captain**과 **외부의 Deployer**로 분리한다.

### 3.1. Captain (내부 조율자)과 Deployer (외부 배포자)

| 구분 | 위치 | 핵심 역할 |
| --- | --- | --- |
| **Captain** | SHC **내부** 멤버 중 1대 | 1. **예약 검색·알림 분배:** 스케줄된 리포트·알림의 실행을 조율하고 멤버에 배정<br/>2. **사용자 작업 동기화 조율:** 특정 멤버에서 생성·수정한 대시보드 등 복제 대상 지식 객체를 나머지 멤버로 전파 |
| **Deployer** | SHC **외부** 인스턴스 | 관리자가 준비한 신규 App 및 기본 `.conf` 설정 번들을 SHC 멤버에 일괄 Push 배포 |

사용자가 Splunk Web에서 변경한 복제 대상 설정은 Captain을 거쳐 다른 멤버에 전파된다. 이는 비동기 복제이므로 모든 변경 사항이 즉시 반영된다고 보장할 수 없다. 파일 시스템에서 직접 수정한 설정도 모두 자동 복제되는 것은 아니다.

### 3.2. Captain 자동 선출 메커니즘 (Raft 합의 알고리즘)

Captain 선출은 관리자가 매번 개입하지 않아도 SHC의 Raft 기반 합의 메커니즘에 따라 자동으로 수행된다.

```text
[1. 평소] SH2(Captain) 정상 동작 ── SH1, SH3과 통신

[2. 장애] SH2 다운 ──▶ 선출 타이머 만료
                        SH1이 후보로 전환

[3. 투표] SH1 ── 투표 요청 ──▶ SH3
          SH1 ◀── 투표 응답 ── SH3

[4. 완료] 과반수(SH1 + SH3 = 2/3) 확보
          ──▶ SH1이 새 Captain으로 전환
```

1. **정상 상태 유지:** 현재 Captain과 멤버는 서로 통신하며 클러스터의 정상 상태를 유지한다.
2. **무작위 타이머 만료:** Captain 장애 등으로 선출이 시작되면 각 멤버에 설정된 무작위 타이머 중 먼저 만료된 멤버가 후보자가 된다.
3. **투표 요청:** 후보자가 다른 멤버에게 투표를 요청한다. 설정 복제 상태가 동기화되지 않은 멤버는 기본적으로 Captain으로 선출되지 않도록 제어된다.
4. **과반수 확보 및 전환:** 전체 멤버의 과반수 표를 확보한 후보자가 Captain 역할을 맡는다. *(서버 점검 등으로 계획된 교체가 필요할 때는 관리자가 `splunk transfer shcluster-captain` 명령어로 Captain 역할을 수동 이전할 수도 있다.)*

위 과정은 Splunk 공식 문서에서 확인할 수 있는 선출 동작을 개념적으로 표현한 것이다. 구체적인 패킷 내용이나 내부 투표 검증 조건은 일반 Raft 알고리즘의 세부 구현과 동일하다고 단정할 수 없다.

과반수를 잃어 Captain을 선출하지 못하는 경우, 살아 있는 멤버는 독립적으로 일반 검색(Ad hoc Search)을 수행할 수 있다. 그러나 예약 리포트·알림 실행과 설정 및 검색 결과물 복제는 중단된다.

---

## 4. Single Search Head vs SHC 한눈에 비교

| 비교 항목 | Single Search Head | Search Head Cluster (SHC) |
| --- | --- | --- |
| **구성 대수** | 1대 | **고가용성 기준 최소 3대** (홀수 구성 효율적, 복제 계수 고려) |
| **고가용성 (장애 대응)** | 1대 장애 시 검색 서비스 중단 | 과반수 유지 시 클러스터 운영 가능, Captain 재선출 중 일부 기능 중단 가능 |
| **부하 분산** | 단일 서버에서 전체 처리 | 다중 멤버 분산 처리, 로드밸런서 구성 가능 |
| **App·기본 설정 배포** | 해당 서버에 직접 설치·수정 또는 DS 활용 | 외부 **Deployer**에서 Push 일괄 배포 |
| **예약 검색·지식 객체 복제** | 단독 수행 (멤버 간 복제 없음) | 내부 **Captain**이 자동 분배 및 복제 조율 |

분산 환경 운영 시에는 어떤 설정을 어느 서버에서 관리해야 하는지 혼동하지 않는 것이 중요하다. Forwarder 수집 설정은 **DS(Pull)**, Indexer 복제 및 인덱스 설정은 **CM(Push)**, SHC 공통 App·설정은 **Deployer(Push)**, 그리고 사용자가 웹 UI에서 만든 복제 대상 대시보드·예약 검색 설정의 동기화와 예약 검색 분배는 **SHC 내부 Captain**이 조율한다는 경계를 기준으로 잡으면 전체 아키텍처와 장애 지점을 명확하게 추적할 수 있다.

## 참고 자료

- [Deployment server architecture](https://help.splunk.com/en/splunk-enterprise/administer/update-your-deployment/9.4/deployment-server-and-forwarder-management/deployment-server-architecture)
- [About deployment server and forwarder management](https://help.splunk.com/en/splunk-enterprise/administer/update-your-deployment/9.3/deployment-server-and-forwarder-management/about-deployment-server-and-forwarder-management)
- [deploymentclient.conf](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/deploymentclient.conf)
- [Update common peer configurations and apps](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.6/configure-the-peers/update-common-peer-configurations-and-apps)
- [Configuration bundle issues](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.2/troubleshoot-indexers-and-clusters-of-indexers/configuration-bundle-issues)
- [How Splunk Enterprise licensing works](https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/10.6/configure-splunk-licenses/how-splunk-enterprise-licensing-works)
- [Search head clustering architecture](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/9.4/overview-of-search-head-clustering/search-head-clustering-architecture)
- [System requirements and other deployment considerations for search head clusters](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/9.0/deploy-search-head-clustering/system-requirements-and-other-deployment-considerations-for-search-head-clusters)
- [Deploy a single-member search head cluster](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/9.1/deploy-search-head-clustering/deploy-a-single-member-search-head-cluster)
- [Use a load balancer with search head clustering](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/deploy-search-head-clustering/use-a-load-balancer-with-search-head-clustering)
- [Use the deployer to distribute apps and configuration updates](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/9.4/update-search-head-cluster-members/use-the-deployer-to-distribute-apps-and-configuration-updates)
- [Configuration updates that the cluster replicates](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/9.4/update-search-head-cluster-members/configuration-updates-that-the-cluster-replicates)
- [Handle Raft issues](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/9.3/troubleshoot-search-head-clustering/handle-raft-issues)
- [Control captaincy](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.4/manage-search-head-clustering/control-captaincy)
