---
title: "Splunk 분산 환경의 관리 서버"
description: "관리 서버 5종(Deployment Server, Cluster Manager, Deployer, License Manager, Monitoring Console)의 역할, 설정 배포 방식, 역할 조합 및 장애 영향을 정리한다."
publishedAt: "2026-12-17T13:07:44+09:00"
category: 00-splunk-learning
chapter: 2
section: 4
tags: ["Splunk", "SplunkArchitecture", "DeploymentServer", "ClusterManager", "Deployer", "LicenseManager", "MonitoringConsole"]
draft: false
---

## 개요

분산 검색 환경에서 수집 대상 서버가 수백 대로 늘어나고 Indexer와 Search Head가 클러스터로 확장되면 중앙 설정 배포, 데이터 복제 조율, 라이선스 관리와 상태 점검이 필요해진다. 각 데이터 처리 노드에 개별 접속해 설정을 수정하는 방식은 누락과 설정 불일치의 위험을 높인다.

이 글에서는 분산 환경의 제어 계층(Control Plane)을 구성하는 <strong>관리 서버 5종(Deployment Server, Cluster Manager, Deployer, License Manager, Monitoring Console)</strong>의 역할과 통신 구조, 배포 절차, 노드 조합 및 장애 영향을 살펴본다.

Splunk Enterprise 10.x, 특히 10.6 문서를 중심으로 설명한다. 10.0부터 Deployment Server는 **Agent Management**, Deployment Client는 **Agent**라는 명칭으로 변경되었다. 기존 CLI와 설정 파일에는 종전 용어가 남아 있으므로 이 글에서는 실무에서 익숙한 DS 명칭을 병기한다. 호스트명과 구성은 학습용 가상 예시다.

---

## 1. 데이터 계층과 관리 계층(Control Plane)의 분리

분산 아키텍처는 실제 데이터를 수집·저장·검색하는 데이터 계층(Data Plane)과 설정 배포, 클러스터 제어, 라이선스, 상태 점검을 담당하는 관리 계층(Control Plane)으로 구분해 이해할 수 있다. 관리 서버들은 일반 Splunk Enterprise 인스턴스에 필요한 역할을 구성하여 사용한다. 관리 통신은 주로 TCP 8089를 이용하며, 실제 포트와 TLS 및 인증 설정은 환경에 따라 확인해야 한다.

![Splunk 분산 환경의 관리 서버 5종과 대상 노드 간 통신 구조도](/images/splunk/ch02-2-4-management-servers-fig01.svg)

*그림 1. DS·CM·Deployer·LM·MC의 주요 관리 대상과 통신 관계. 업무 데이터 전송 및 Bucket 복제 경로는 생략한 관리 계층 개념도다.*

---

## 2. 분산 환경 관리 서버 5종의 역할과 통신 구조

### 2.1. Deployment Server (DS) — 중앙 설정 배포 서버

<strong>Deployment Server(Agent Management)</strong>는 여러 UF, HF 및 지원되는 비클러스터 Enterprise 인스턴스에 App과 설정을 배포하는 역할이다. Forwarder 설정 배포에 주로 활용한다.

- **필요한 이유:** 업무 서버 300대에 새로운 로그 경로를 추가할 때 중앙에서 변경 사항을 관리할 수 있다.
- **핵심 단위:** Server Class는 클라이언트 그룹과 배포 App을 연결한다. 호스트명, IP, 머신 유형 등 매칭 조건을 `serverclass.conf` 또는 관리 UI에서 구성하고 배포할 App을 기본적으로 `$SPLUNK_HOME/etc/deployment-apps/`에 배치한다.
- **통신 대상:** Deployment Client가 DS의 관리 포트로 먼저 연결하고, 적용 대상 App과 변경 상태를 확인한 후 필요한 내용을 내려받는다.

예를 들어 `linux_web` Server Class에 웹 서버의 UF만 포함시키고 `TA_web_inputs` App을 배포하면 해당 그룹에서만 수집 경로를 관리할 수 있다. 대상 App의 설정에 따라 reload 또는 재시작이 필요할 수 있다.

### 2.2. Cluster Manager (CM) — Indexer Cluster 제어 서버

**Cluster Manager**(과거 Master Node)는 Indexer Cluster의 Peer Node 상태와 Bucket 복제, 검색 가용성을 조율한다.

- **클러스터 상태 관리:** Peer의 heartbeat와 Bucket 상태 보고를 바탕으로 Replication Factor(RF), Search Factor(SF)의 충족 여부를 관리하고 필요한 Fix-up을 지시한다.
- **검색 조율:** 각 Bucket의 검색 가능한 사본 중 Primary로 지정한 사본을 이용해 중복 검색을 방지한다. 연결된 Search Head에 검색 대상 Peer 목록과 관련 정보를 제공한다.
- **공용 설정 배포:** `$SPLUNK_HOME/etc/manager-apps/`에 Peer용 App을 배치하고 `splunk apply cluster-bundle` 명령으로 배포를 시작한다. Peer가 Bundle을 받아 검증하고 필요 시 순차 재시작한다. 배포된 App은 Peer의 `etc/peer-apps/`에 위치한다.

CM이 Bucket 원본을 직접 저장하거나 복제 데이터를 대신 전송하는 것은 아니다. 실제 복제는 Peer 간에 일어난다. RF/SF와 Primary 지정은 2.5에서 다룬다.

### 2.3. Deployer — Search Head Cluster 전용 App 배포 서버

**Deployer**는 SHC 멤버가 아닌 외부 Enterprise 인스턴스에서 Search Head Cluster에 App과 비런타임 설정을 배포한다.

- **필요한 이유:** SHC 멤버의 지원되는 런타임 지식 객체 변경은 클러스터 내부에서 복제된다. 관리자가 설치할 App이나 파일 기반 설정은 Deployer를 통해 일관되게 배포해야 한다.
- **배포 방식:** `$SPLUNK_HOME/etc/shcluster/apps/`에 App을 준비한 후 `splunk apply shcluster-bundle` 명령으로 배포한다. Push mode에 따라 default 구성은 멤버에 직접 전달되고, local·user 구성은 Captain을 통해 복제될 수 있다. 신규 또는 재합류 멤버의 동기화도 지원한다.
- **통신 대상:** SHC 멤버의 관리 포트(기본 TCP 8089). 멤버의 `conf_deploy_fetch_url` 등 관련 설정을 확인한다.

Deployer와 Captain은 서로 다른 역할이다. Deployer는 외부 설정 배포를, Captain은 클러스터 내부 조율과 지원되는 런타임 설정 복제를 담당한다. 상세 구조는 2.6에서 다룬다.

### 2.4. License Manager (LM) — 라이선스 및 사용량 관리

**License Manager**(과거 License Master)는 분산 Enterprise 인스턴스의 라이선스와 사용량을 중앙 관리한다.

- **필요한 이유:** 각 License Peer의 라이선스를 개별 관리하는 대신 중앙의 라이선스 Stack과 Pool에 따라 사용량을 관리할 수 있다.
- **담당 작업:** 라이선스 종류에 따른 사용량 보고, Pool 할당, 경고 및 위반 상태 관리. 일일 인덱싱 GB 집계는 ingest 기반 라이선스를 설명하는 대표적인 예다. 실제 측정·제한 정책은 라이선스 계약에 따라 달라진다.
- **통신 대상:** Indexer뿐 아니라 라이선스가 필요한 다른 Enterprise 인스턴스도 License Peer가 될 수 있다. Peer가 LM의 관리 URI로 연결한다.

LM은 App 배포나 이벤트 필터링을 담당하지 않는다. License Peer는 Indexer Cluster Peer와 다른 개념이다.

### 2.5. Monitoring Console (MC) — 통합 상태 및 성능 관제

**Monitoring Console**은 Splunk Enterprise 자체의 토폴로지, 리소스, 인덱싱 큐, 검색 부하, 클러스터 상태 등을 확인하는 운영 도구다.

- **담당 작업:** 분산 모드에서 Enterprise 인스턴스를 Search Peer로 연결하고 역할과 검색 그룹을 설정하여 내부 로그 및 플랫폼 계측 정보를 조회한다. `_internal`, `_introspection` 등의 데이터를 이용한 대시보드와 Health Check를 제공한다.
- **Indexer Cluster 연동:** MC가 CM과 별도 인스턴스라면 CM을 Search Peer로 추가하고 MC를 해당 Indexer Cluster의 Search Head로 연결하는 절차를 따른다.
- **Forwarder 관제:** UF를 일반 Search Peer로 직접 등록하지 않는다. Forwarder Monitoring 설정을 활성화하면 수신 Indexer의 `metrics.log` 등으로 연결 상태를 파악한다.

MC의 대시보드 갱신 및 가용 데이터 범위는 예약 수집 주기, 내부 로그의 보존 및 접근 권한에 영향을 받는다.

### 관리 서버 5종 핵심 비교

| 관리 서버 | 주요 대상 | 관리 방식 | 주요 통신 방향(기본 포트) | 핵심 경로 / 기능 |
| :--- | :--- | :--- | :--- | :--- |
| **DS** | UF · 비클러스터 HF 등 | 주기적 Phone Home | Client → DS (8089) | `deployment-apps/`, `serverclass.conf` |
| **CM** | Indexer Cluster Peer, 연동 SH | 관리자 주도 Bundle 배포 및 복제 조율 | Peer/SH ↔ CM (8089) | `manager-apps/`, RF/SF, Primary 관리 |
| **Deployer** | SHC 멤버 | 관리자 주도 Bundle 배포 | Deployer ↔ SHC (8089) | `shcluster/apps/`, App 배포 |
| **LM** | License Peer | 라이선스 관리 | Peer → LM (8089) | Stack, Pool, 사용량·위반 관리 |
| **MC** | Enterprise 노드, Forwarder 관제 | 분산 검색·상태 조회 | MC → Enterprise 대상 (8089) | 내부 로그, Health Check |

---

## 3. DS의 Pull과 CM·Deployer의 Push 배포 방식

세 역할은 모두 App과 설정을 배포하지만 변경을 시작하는 시점과 적용을 조율하는 방식이 다르다.

![DS의 Phone Home 방식과 CM·Deployer의 관리자 주도 Bundle 배포 비교도](/images/splunk/ch02-2-4-management-servers-fig02.svg)

*그림 2. DS의 클라이언트 주도 조회와 CM·Deployer의 관리자 주도 Bundle 배포. 실제 파일 전송에는 Peer의 다운로드나 멤버 동기화도 포함된다.*

### 3.1. DS: 클라이언트 주도 Pull

Forwarder는 업무 서버 증설, 폐기 또는 네트워크 상태 변화에 따라 수시로 변할 수 있다. DS는 각 클라이언트가 먼저 연락하는 구조로 이를 관리한다.

1. Client가 `deploymentclient.conf`의 `phoneHomeIntervalInSecs`에 따라 DS에 주기적으로 접속한다. 기본 주기는 60초다.
2. DS가 Server Class 매칭 결과 및 배포 App 상태를 알려준다.
3. Client가 필요한 App을 다운로드하고 설정에 따라 반영하거나 재시작한다.

연결 개시 방향은 Client → DS이며 응답 트래픽도 허용되어야 한다. 변경 적용 시각은 각 Client의 접속 시점과 배포 상태에 따라 다르다. 대규모 배포에서는 단계적 적용과 재시작 영향을 고려한다.

### 3.2. CM·Deployer: 관리자 주도 Bundle 배포

클러스터 공용 설정은 노드 간 호환성과 가용성을 고려하여 관리해야 한다.

- **CM:** 관리자가 `splunk validate cluster-bundle --check-restart` 등으로 사전 검증하고 `splunk apply cluster-bundle`로 배포를 시작한다. Peer별 다운로드·검증과 필요 시 Rolling Restart가 수행된다.
- **Deployer:** 관리자가 App 내용, 호환성, Push mode와 클러스터 상태를 검토한 후 `splunk apply shcluster-bundle`로 배포한다. Captain과 멤버 간 복제, 필요 시 재시작 과정이 이어진다.

Push라는 표현은 관리자가 배포를 시작한다는 의미로 사용한다. 모든 네트워크 연결을 CM이나 Deployer가 먼저 시작한다는 뜻은 아니다. Rolling Restart 역시 일관된 변경 절차와 가용성 유지를 돕지만 모든 작업의 무중단을 보장하지는 않는다.

> **배포 경계:** Indexer Cluster Peer에 대한 공용 App은 CM으로, SHC 멤버에 대한 App은 Deployer로 배포한다. DS에서 Peer나 SHC 멤버로 직접 배포하지 않는다. 공식적으로 DS에서 별도 CM의 Bundle 원본 경로로 App을 공급하는 구성은 가능하며, 최종 Peer 배포는 CM을 거쳐야 한다.

---

## 4. 역할 조합 배치(Co-location)와 장애 영향

### 4.1. 관리 서버를 반드시 별도 서버로 구성해야 하는가?

관리 역할 5종이 반드시 물리 서버 5대를 뜻하지는 않는다. 다만 지원 조건과 각 역할의 부하, 동시 장애 범위를 고려해야 한다. 다음은 10.6 문서에 따른 설계 기준이다.

| 역할 조합 | 설계 기준 |
| :--- | :--- |
| DS + CM | **동일 인스턴스 배치 금지** |
| CM + Indexer 또는 업무용 SH | 클러스터 역할 분리 |
| Deployer + SHC 멤버 | **동일 인스턴스 배치 금지** |
| DS + 기타 역할 | 관리 대상이 50개 이하인 제한적인 환경에서 각 역할의 조합 조건 검토. 50개 초과 시 전용 인스턴스 사용 |
| CM + LM / MC / Deployer | CM이 30개 Indexer, 100,000개 Bucket, 10개 Index, 10개 Search Head 미만이라는 제한 등 모든 관련 조건을 충족할 때 검토 |
| LM + MC 또는 Deployer | 역할별 조건과 충분한 리소스가 확보되면 검토 |

LM, MC, Deployer 세 역할을 무조건 한 노드에 통합하는 정책은 피한다. 세 가지 이상 역할 조합은 일반적으로 권장되지 않으며 낮은 사용량 등의 조건을 별도로 검토해야 한다. MC 자체도 검색을 수행하므로 모니터링 부하를 산정한다.

예를 들어 관리 대상 Forwarder가 300대인 환경에서는 DS와 CM을 각각 전용 인스턴스로 배치하고, 나머지 관리 역할은 공식 조합 조건과 장애 격리 요구에 따라 설계한다. MC를 독립 노드로 구성하면 운영 검색 계층 장애 시 진단 접근 경로를 확보하는 데 도움이 된다.

### 4.2. 관리 서버별 장애 발생 시 서비스 영향

아래 표는 각 역할이 분리된 정상 상태에서 해당 관리 인스턴스만 장애가 난 경우를 가정한다. 동일 인스턴스에 여러 역할이 있다면 영향 범위가 확대될 수 있다.

| 장애 서버 | 초기 영향 | 장기화 또는 추가 장애 시 | 대응 |
| :--- | :--- | :--- | :--- |
| **DS** | 기존 App을 사용하는 Client의 수집·전송은 지속 가능 | App 변경 및 신규 Client 설정 배포 지연 | 배포 App·Server Class와 관련 구성 백업, 연결 복구 |
| **CM** | 기존 Peer의 인덱싱·복제와 검색이 일정 기간 지속 가능 | 복제 대상 갱신, Fix-up, Primary 재지정, Peer 목록 및 검색 세대 갱신 문제. 데이터 검색 누락 위험 | CM 신속 복구, 지원되는 active/standby redundancy 설계 |
| **Deployer** | 정상 SHC의 기존 검색·런타임 복제 지속 가능 | 신규 App 배포 및 멤버 동기화에 영향 | `etc/shcluster/` 등 구성 백업, Deployer 연결 복구 |
| **LM** | 기존 라이선스 상태에 따라 데이터 처리가 지속될 수 있음 | 통신 두절 72시간 이상이면 라이선스 위반 및 검색 제한 가능 | LM 연결과 라이선스 상태 확인, 신속 복구 |
| **MC** | 별도 데이터 계층의 수집·검색은 지속 가능 | 통합 관제, 모니터링 예약 작업 및 플랫폼 알림 중단 | 독립 관제 및 대체 상태 점검, MC 복구 |

72시간은 Splunk Enterprise 10.4 공식 라이선스 위반 문서의 통신 두절 기준이다. 문서에 따르면 해당 Peer는 위반 상태가 되어 일반 검색이 제한되지만 인덱싱은 지속된다. 내부 인덱스 검색은 진단에 활용할 수 있다. 일일 사용량 초과 경고와 LM 통신 실패는 별도 상황이므로 실제 설치 버전과 라이선스 정책을 확인한다.

특히 CM 장애는 단순히 설정 배포를 못 하는 상태가 아니다. 시간이 지나거나 추가 Peer 장애가 발생하면 검색 데이터의 완전성과 복제 상태가 악화될 수 있으므로 심각한 운영 장애로 취급한다. 10.6은 Active/Standby CM Redundancy 구성을 지원하며, 자동 또는 수동 전환을 포함한 별도의 설계가 필요하다.

---

## 5. 실무 구성 및 검증 포인트

### 5.1. Forwarder → DS 연결 설정

신규 UF의 `$SPLUNK_HOME/etc/system/local/deploymentclient.conf` 또는 전용 관리 App에 다음과 같이 설정할 수 있다. 기존 설정과 TLS·인증 정책을 검토한 뒤 적용한다.

```ini
[deployment-client]
clientName = uf-web-01.example.com
phoneHomeIntervalInSecs = 60

[target-broker:deploymentServer]
targetUri = ds-01.example.com:8089
```

`clientName`은 Server Class 매칭과 클라이언트 식별에 사용할 수 있으며, 다른 UF와 혼동되지 않도록 관리한다. 대규모 환경에서는 `phoneHomeIntervalInSecs = 300` 같은 간격 조정을 검토할 수 있다. 접속 빈도는 감소하지만 App 변경 전파도 느려지므로 실제 DS 부하와 변경 요구 시간을 기준으로 결정한다. 기존 설정을 변경한 뒤에는 필요한 재시작과 Client 등록 상태를 확인한다.

### 5.2. 관리 서버별 상태 점검

아래 명령은 해당 역할을 수행하는 Linux 인스턴스에서 서비스 계정과 적절한 Splunk 인증 권한으로 실행하는 조회 예시다.

```bash
# DS: 등록된 Client 확인
/opt/splunk/bin/splunk list deploy-clients

# CM: 클러스터 상태와 구성 확인
/opt/splunk/bin/splunk show cluster-status
/opt/splunk/bin/splunk list cluster-peers
/opt/splunk/bin/splunk show cluster-bundle-status

# LM: 라이선스 Peer, Pool 및 메시지 확인
/opt/splunk/bin/splunk list licenser-peers
/opt/splunk/bin/splunk list licenser-pools
/opt/splunk/bin/splunk list licenser-messages

# UF: 디스크의 병합된 DS 설정
/opt/splunkforwarder/bin/splunk btool deploymentclient list --debug

# SHC 멤버: 클러스터 상태 확인
/opt/splunk/bin/splunk show shcluster-status
```

- DS에서는 마지막 Phone Home 시각과 적용 App 버전, 연결 실패 원인을 확인한다. `btool`은 디스크의 설정 병합 상태를 보여주므로 실제 접속까지 보장하지 않는다.
- CM에서는 RF/SF 충족 여부, Peer 상태, Bundle 배포 상태 및 검색 가능 여부를 함께 확인한다.
- Deployer에서는 배포 작업 결과와 SHC 멤버 상태, MC의 Search Head Clustering: App Deployment 화면을 확인한다.
- LM에서는 Peer 접속 상태, 라이선스 유형과 Pool 사용량, 경고 및 위반 여부를 확인한다.
- MC에서는 Settings의 General Setup에서 역할과 검색 대상을 확인하고 Forwarder Monitoring의 활성화 여부를 점검한다.

명령어와 구성은 학습용 예시이며 실제 운영 서버에서 수행한 결과는 아니다.

---

## 핵심 내용 정리

Splunk 분산 환경에서 DS는 중앙 App 배포, CM은 Indexer Cluster 조율, Deployer는 SHC App 배포, LM은 라이선스 관리, MC는 통합 관제를 담당한다. DS의 주기적 Phone Home과 클러스터의 관리자 주도 Bundle 배포를 구분하고, 각 역할의 조합 조건과 장애 영향을 이해해야 안정적인 운영 구조를 설계할 수 있다.

- **다음 편:** `2.5 Indexer Cluster의 구조와 동작 원리` (작성 예정)
- **관련 글:** `2.6 Search Head Cluster의 구조와 동작 원리` (작성 예정)

## 참고 자료

- [Splunk Enterprise 10.6 — About agent management](https://help.splunk.com/en/splunk-enterprise/administer/update-your-deployment/10.6/agent-management/about-agent-management)
- [Splunk Enterprise 10.6 — Plan a deployment](https://help.splunk.com/en/splunk-enterprise/administer/update-your-deployment/10.6/configure-the-agent-management-system/plan-a-deployment)
- [Splunk Enterprise 10.6 — deploymentclient.conf](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/deploymentclient.conf)
- [Splunk Enterprise 10.6 — Update common peer configurations and apps](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.6/configure-the-peers/update-common-peer-configurations-and-apps)
- [Splunk Enterprise 10.6 — Use the deployer to distribute apps and configuration updates](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/update-search-head-cluster-members/use-the-deployer-to-distribute-apps-and-configuration-updates)
- [Splunk Enterprise 10.6 — Components that help to manage your deployment](https://help.splunk.com/en/splunk-enterprise/administer/distributed-deployment-manual/10.6/overview-of-splunk-enterprise-distributed-deployments/components-that-help-to-manage-your-deployment)
- [Splunk Enterprise 10.6 — Indexer cluster system requirements and deployment considerations](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.6/deploy-the-indexer-cluster/system-requirements-and-other-deployment-considerations-for-indexer-clusters)
- [Splunk Enterprise 10.6 — What happens when the manager node goes down](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.6/how-indexer-clusters-work/what-happens-when-the-manager-node-goes-down)
- [Splunk Enterprise 10.6 — Implement cluster manager redundancy](https://help.splunk.com/en/data-management/manage-splunk-enterprise-indexers/10.6/configure-the-manager-node/implement-cluster-manager-redundancy)
- [Splunk Enterprise 10.4 — About license violations](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.4/manage-splunk-licenses/about-license-violations)
- [Splunk Enterprise 10.6 — Manage licenses from the CLI](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/manage-splunk-licenses/manage-licenses-from-the-cli)
- [Splunk Enterprise 10.6 — Add Splunk Enterprise instances to the Monitoring Console](https://help.splunk.com/en/splunk-enterprise/administer/monitor/10.6/configure-the-monitoring-console/add-splunk-enterprise-instances-to-the-monitoring-console)
- [Splunk Enterprise 10.6 — Forwarders dashboards](https://help.splunk.com/en/data-management/monitor-data-onboarding/monitor-data-in-splunk-enterprise/10.6/monitoring-console-dashboard-reference/forwarders)
