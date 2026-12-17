---
title: "Splunk 10.x Sidecar 아키텍처와 운영 점검"
description: "Splunk Enterprise 10.x의 Supervisor와 Sidecar 제어 구조, 기능별 기동 조건, SHC의 Nascent·etcd 구성 및 Linux 운영 점검 방법을 정리한다."
category: 00-splunk-learning
publishedAt: "2026-12-17T13:53:27+09:00"
chapter: 2
section: 9
tags: [Splunk, Splunk10, SplunkArchitecture, Sidecar, Nascent, etcd, SHC]
draft: false
---

## 개요

Splunk Enterprise의 프로세스를 점검할 때는 메인 데몬인 `splunkd`뿐 아니라 기능별 보조 프로세스도 확인해야 한다. Sidecar는 9.4 공식 문서에도 등장하며, 10.x에서는 데이터 관리, SPL2, 분산 상태 관리 등 지원 기능과 운영 방식이 확장되었다.

이 글은 Splunk Enterprise 10.6의 Linux 환경을 기준으로 Sidecar의 기동 구조, Kubernetes Sidecar와의 차이, SHC의 Nascent와 etcd 구성, 운영 점검 방법을 정리한다. 설치 버전, 노드 역할, 기능 활성화 여부에 따라 실제 프로세스는 달라진다. 호스트명과 명령어는 학습용 예시다.

---

## 1. Splunk Sidecar와 Kubernetes Sidecar

Sidecar는 주 프로세스의 보조 기능을 분리하는 설계 개념이다. Kubernetes에서는 컨테이너 단위로, Splunk에서는 호스트의 보조 프로세스 단위로 이 개념을 구현한다.

| 비교 항목 | Kubernetes Sidecar | Splunk Sidecar |
| :--- | :--- | :--- |
| 실행 단위 | 동일 Pod의 보조 컨테이너 | splunkd 계층의 OS 프로세스 |
| 관리 주체 | kubelet 등 Kubernetes 구성 요소 | Splunk Supervisor |
| 자원 공유 | Pod 네트워크, 선택적으로 볼륨 공유 | 호스트 자원과 내부 통신 사용 |
| 활용 예 | 로그 수집, 프록시, 설정 보조 | 스토리지, SPL2, 분산 상태 관리 |
| 수명주기 | 컨테이너별 관리 | Splunk 서비스와 Supervisor에 연계 |

Kubernetes의 로그 수집 컨테이너는 여러 Sidecar 활용 사례 중 하나다. UF를 사용하는 예라면 S2S로 Indexer에 전송할 수 있다. OpenTelemetry Collector의 전송 방식은 설정한 Exporter에 따라 달라진다.

---

## 2. splunkd와 Supervisor의 제어 구조

![Splunk Sidecar 프로세스 계층과 Kubernetes Sidecar 비교](/images/splunk/ch02-2-9-sidecar-architecture-fig01.svg)

*그림 1. splunkd가 Supervisor를 기동하고 Supervisor가 기능별 Sidecar를 관리하는 구조. 우측은 UF 로그 수집 컨테이너의 배치 예시다.*

### 2.1. 기동 및 상태 감시

1. splunkd가 Supervisor를 시작한다. 10.6의 대표 프로세스명은 `splunk-supervisor`이며, `server.conf [teleport_supervisor]`에서 관련 설정을 확인할 수 있다. 10.0 문서에서는 `compsup`이라는 이름도 사용한다.
2. Supervisor는 패키지 설정에 포함된 Sidecar를 기동한다. 패키지 정의와 서명 정보는 `$SPLUNK_HOME/etc/packages/manifest.yaml`에 있으며 tarball은 `$SPLUNK_HOME/opt/packages/`에 있다.
3. 기동한 프로세스의 상태를 모니터링하고 메트릭을 전달한다. 비정상 상태나 종료를 감지하면 재시작을 시도할 수 있다.

프로세스 자동 재시작은 근본 원인 해결을 보장하지 않는다. 반복 종료가 발생한다면 로그, 환경 호환성, 포트 충돌 및 기능 설정을 조사한다.

### 2.2. 10.6의 조건부 기동

10.6부터 manifest에 연결된 기능의 요구조건을 평가하여 실행할 패키지를 선택한다. Supervisor는 Splunk HTTP API를 통해 관련 설정값을 읽는다. 기능에 연결되지 않은 패키지와 FIPS 모드의 호환성 조건도 구분하여 판단한다.

예를 들어 Storage의 활성화 조건은 `server.conf [postgres]`의 설정과 연결될 수 있다. 목록에 존재하는 Sidecar가 실행되지 않는 상황만으로 장애라고 판단하면 안 된다.

manifest는 제품이 제공하는 파일로 취급한다. 체크섬 불일치나 잘못된 패키지 참조는 기동 문제를 유발할 수 있으므로 일반 운영 변경은 공식 설정 파일을 통해 수행한다.

### 2.3. 주요 Sidecar

| 기능 | 10.6 대표 프로세스명 | 역할 |
| :--- | :--- | :--- |
| Supervisor | `splunk-supervisor` | 기동과 상태 감시 |
| IPC Broker | `ipc_broker` | 내부 서비스 주소 할당 및 탐색 |
| Spotlight | `splunk-spotlight` | 운영 메트릭 수집 |
| Storage | `postgres` | 내장 PostgreSQL 기반 저장 기능 |
| Data Orchestration | `cmp-orchestrator` | SPL2 검색과 모듈 관리 |
| Nascent | `nascent` | SHC의 etcd 구성 관리 |
| SCIM | `splunk-identity` | IdP 사용자 관리 연동 |
| Edge Processor | `splunk-edge` | Edge Processor 수명주기 관리 |
| Edge Control Plane | `splunk-edge-processor-config` | Edge Processor 제어 |
| OpAmp | `splunk-opamp-svc` | 원격 에이전트 관리 |
| Agent Management | `splunk-agent-manager` | 에이전트 관리 |
| Topology | `splunk-topology` | 토폴로지 조회 API |
| PDL | `kvstore-pdl` | splunkd와 PostgreSQL 사이 KV Store 데이터 관리 |

위 목록은 모든 서버에서 동시에 실행된다는 뜻이 아니다. 데이터 관리 기능 중 Linux 전용 기능이 있으며 Edge Processor Control Plane과 OpAmp 등은 단독 Search Head 등의 지원 조건을 확인해야 한다.

Spotlight의 기본 메트릭 파일은 `$SPLUNK_HOME/var/log/spotlight/spotlight_metrics.ext`다. 이름과 경로는 이전 버전과 달라질 수 있다.

---

## 3. SHC의 Nascent와 etcd

### 3.1. Single SH와 SHC

단독 Search Head에서 지원되는 Storage 기반 기능의 경우 해당 기능 문서에 따라 `[postgres]`의 `enable_clustered_mode = false` 조건을 확인한다. 이 설정을 SHC에 일괄 적용하면 안 된다.

SHC에서는 Nascent가 분산 키-값 저장소인 etcd를 관리한다. etcd는 Raft 합의로 상태의 일관성을 유지하는 구성 요소이며, SHC 자체의 Captain 선출 및 검색 아티팩트 복제와는 별도의 역할을 가진다.

![SHC의 Nascent full 및 proxy 구성과 운영 점검 원칙](/images/splunk/ch02-2-9-sidecar-architecture-fig02.svg)

*그림 2. SHC 7대에서 etcd 서버 5대와 게이트웨이 2대가 배정된 예시. 실제 역할 배정은 Nascent가 관리한다.*

### 3.2. 노드 역할과 정족수

Nascent는 SHC의 각 멤버에 etcd 서버 또는 게이트웨이 역할을 배정한다.

| 역할 | 동작 |
| :--- | :--- |
| full | etcd 서버 실행, etcd_data 저장·복제, Raft 합의 참여 |
| proxy | etcd 게이트웨이로서 서버에 요청 전달 |

full 노드는 최대 5대이며 나머지 멤버는 proxy가 된다. 예를 들어 SHC가 7대이고 full이 5대라면 etcd의 정족수는 3이다. proxy 두 대는 이 정족수에 포함되지 않는다. 같은 환경의 SHC Captain 선출 정족수는 등록 멤버 7대 기준 4다.

이 두 정족수와 아티팩트 복제 계수, KV Store 가용성은 각각 확인한다. etcd가 정상이라는 사실만으로 SHC의 모든 기능이 정상이라는 결론을 내릴 수 없다.

### 3.3. 역할 기록과 스냅샷

Nascent의 역할 배정은 `$SPLUNK_HOME/var/run/nascent/node_flavor.json`에서 확인할 수 있다. 파일에 기록된 full 및 proxy 목록을 멤버 간 비교하되 직접 편집하여 역할을 바꾸지 않는다.

기본적으로 etcd 데이터의 스냅샷은 5분마다 `$SPLUNK_HOME/var/run/nascent/backup/`에 생성된다. 백업 주기는 `server.conf [cluster_state_server]`의 `etcd_backup_interval`로 관리된다. 스냅샷의 존재만으로 복구 가능성이나 RPO를 확정할 수 없으므로 생성 시각과 실제 복구 절차를 별도로 검증한다.

10.6의 Cohosted KV Store는 PostgreSQL 기반이며 PDL이 관련 데이터 관리를 담당한다. Nascent의 etcd는 이 KV Store의 전체 데이터를 대신 저장하는 구성 요소가 아니다.

---

## 4. 운영 시 지켜야 할 네 가지 원칙

### 4.1. 전체 프로세스와 포트 확인

`postgres`, `nascent`, `etcd`, `ipc_broker` 등은 프로세스명에 splunk가 없을 수 있다. 프로세스 트리, 실행 계정, 실행 파일 경로 및 리스닝 주소를 함께 확인한다.

EDR 경보가 발생하면 설치된 패키지와 프로세스의 출처를 대조한다. 보안팀과 정상 프로세스 및 통신 목록을 공유하되 이름만으로 광범위한 예외를 등록하거나 보안 경보를 무시하지 않는다.

### 4.2. 서비스 수명주기로 관리

Sidecar를 개별적으로 강제 종료하면 Supervisor의 재시작 동작과 충돌할 수 있다. splunkd가 비정상 종료하거나 Sidecar 종료가 지연된 경우 잔여 프로세스가 남을 가능성도 있다.

재시작이 필요한 경우 로그를 먼저 확보하고 정상 서비스 제어 절차를 따른다. systemd 환경은 실제 등록된 유닛을 사용하며 CLI 환경은 Splunk의 제어 명령을 사용한다. SHC 및 Indexer Cluster에서는 전체 노드의 동시 재시작을 피하고 정족수와 복제 상태를 확인한 후 지원되는 Rolling Restart 절차를 따른다.

정상 재시작 후에도 잔여 프로세스가 있다면 PID, 부모 프로세스, 실행 경로 및 로그를 확인한다. 임의의 강제 종료나 상태 파일 삭제 대신 공식 장애 대응 절차를 사용한다.

### 4.3. non-root 서비스 계정과 OS 호환성

Storage 등 관련 프로세스의 정상 기동에는 non-root 계정 운영이 중요하다. PostgreSQL은 root로 실행할 수 없다.

설치된 버전의 지원 OS 및 아키텍처 요구사항과 라이브러리 호환성을 확인하고 서비스 계정의 파일 접근 권한을 검증한다. 기존 설치 디렉터리의 소유권을 무조건 재귀 변경하면 다른 서비스나 인증서 권한을 손상시킬 수 있다. 문제 파일과 필요한 변경 범위를 먼저 파악한다.

### 4.4. manifest 및 통신 보안

Sidecar의 활성화 상태는 공식 .conf 설정을 통해 관리한다. 기본 설정 디렉터리나 manifest를 일반적인 튜닝 대상으로 편집하지 않는다.

IPC Broker는 고정 또는 가용 포트를 할당한다. 앞 절의 네트워크 포트 예시는 모든 환경에 개방할 포트 목록이 아니다.

| 통신 유형 | TLS 설정 확인 위치 |
| :--- | :--- |
| Splunk REST API (8089) | `server.conf [sslConfig]` |
| Sidecar 직접 포트 | `server.conf [dataplaneSslConfig]` |

직접 통신의 데이터 플레인 인증서는 `serverCertDataplane` 설정과 관련된다. 데이터 관리 Sidecar의 로컬 루프백 통신에는 일부 인증 옵션의 지원 제약이 있으므로 기존 S2S 또는 관리 통신 설정을 그대로 복사하지 않는다. 실제 바인딩과 기능별 통신 요구사항을 확인하고 불필요한 외부 접근을 제한한다. Splunk Security Advisories를 확인하여 지원되는 보안 패치 수준을 유지한다.

---

## 5. Linux 및 SPL 운영 검증

### 5.1. 프로세스와 리스너 점검

systemd의 기본 Splunkd 유닛과 /opt/splunk 설치를 가정한다. 실행 계정 또는 유닛 이름이 다르면 실제 값에 맞춘다.

```bash
sudo systemctl status Splunkd --no-pager
ps -u splunk -o pid,ppid,user,comm,args --forest

# 확인한 splunkd PID의 하위 프로세스 조회
read -r -p "splunkd PID: " SPLUNKD_PID
if [[ "$SPLUNKD_PID" =~ ^[1-9][0-9]*$ ]]; then
  pstree -ap "$SPLUNKD_PID"
fi

# 모든 리스너 및 프로세스 정보 조회
sudo ss -lntup

# 동적 포트 범위 확인
sysctl net.ipv4.ip_local_port_range

# OS 및 라이브러리 확인
cat /etc/os-release
uname -m
getconf GNU_LIBC_VERSION
```

위 ps 출력에서 확인한 메인 splunkd의 PID를 입력한다. 프로세스명 검색만으로 리스너를 제한하지 않고 먼저 전체 정보를 확인하면 누락을 줄일 수 있다.

### 5.2. 설정 및 로그 확인

```bash
SPLUNK_HOME=/opt/splunk

"$SPLUNK_HOME/bin/splunk" version
"$SPLUNK_HOME/bin/splunk" btool server list teleport_supervisor --debug
"$SPLUNK_HOME/bin/splunk" btool server list ipc_broker --debug
"$SPLUNK_HOME/bin/splunk" btool server list postgres --debug
"$SPLUNK_HOME/bin/splunk" btool server list cluster_state_server --debug

ls -l "$SPLUNK_HOME/etc/packages/manifest.yaml"
ls -l "$SPLUNK_HOME/var/log/splunk/"*nascent* 2>/dev/null
```

btool은 디스크 설정의 병합 결과를 보여 준다. 실행 중인 프로세스의 상태와 별도로 확인한다. 비밀값을 포함할 수 있는 설정 출력이나 진단 자료는 외부 공유 전에 검토한다.

| 로그 또는 파일 | 확인 내용 |
| :--- | :--- |
| supervisor.log | Supervisor 기동·종료·재시작 관련 상태 |
| sup-pkg-nascent.log | Nascent 기동과 역할 배정, 상태 검사 |
| etcd.log | full 노드의 etcd 관련 오류 |
| splunkd.log | proxy 노드 등 Splunk 측 관련 상태 |
| spotlight_metrics.ext | Sidecar 운영 메트릭 |

```bash
tail -n 30 /opt/splunk/var/log/splunk/supervisor.log
tail -n 30 /opt/splunk/var/log/splunk/sup-pkg-nascent.log

# Nascent 활성 SHC에서 확인
cat /opt/splunk/var/run/nascent/node_flavor.json
ls -lh /opt/splunk/var/run/nascent/backup/
```

노드의 역할, 기능 및 버전에 따라 로그와 파일이 없을 수 있다. 특히 proxy의 문제는 splunkd.log도 확인한다.

### 5.3. Nascent 상태 SPL

SHC의 내부 로그가 검색 가능한 인덱서로 전달되고 검색 권한이 있다고 가정한다. 다음 SPL로 최근 15분 동안 정상 상태 로그를 남긴 호스트와 마지막 시간을 확인한다.

```spl
index=_internal source="*/sup-pkg-nascent*" "MonitorEtcdHealth: Cluster status ok" earliest=-15m
| stats count AS ok_count latest(_time) AS last_ok by host
| eval age_sec=now()-last_ok
| eval last_ok=strftime(last_ok, "%Y-%m-%d %H:%M:%S")
```

결과에 나타난 host를 실제 SHC 멤버 목록 및 역할 배정과 비교한다. 정상 로그가 없는 호스트는 결과에서 사라지므로 결과 행 수만으로 전체 멤버의 정상 여부를 판단할 수 없다. 로그 수집 지연, 검사 주기, host 매핑과 실제 health 상태를 확인한다.

멤버의 상태를 확인하려면 SHC 상태와 KV Store 상태도 별도로 조회한다.

```bash
/opt/splunk/bin/splunk show shcluster-status --verbose
/opt/splunk/bin/splunk show kvstore-status
```

### 5.4. 장애 진단 순서

| 증상 | 우선 확인 |
| :--- | :--- |
| 기대한 Sidecar 없음 | 버전, 기능 요구조건, manifest, supervisor.log |
| 반복 재시작 | 패키지 로그, 리소스, 권한, 포트 충돌 |
| Nascent 이상 | 역할 배정, SHC 상태, etcd 로그 및 통신 |
| Storage 기동 실패 | 실행 계정, OS 호환성, PostgreSQL 관련 로그 |
| TLS 연결 실패 | 관리·데이터 플레인 설정 및 인증서 신뢰 |

Splunkd Health Report에서도 Sidecar 상태를 확인할 수 있다. 문제가 지속되면 지원 절차에 맞춰 진단 자료를 확보한다. 본문의 명령과 SPL은 학습 예시로, 실제 10.6 SHC에서 실행한 결과는 아니다.

---

## 핵심 내용 정리

Splunk의 Sidecar는 Supervisor가 관리하는 보조 프로세스이며, 10.6에서는 기능 요구조건에 따라 실행 여부가 결정된다. SHC의 Nascent는 최대 5개의 etcd 서버와 나머지 게이트웨이를 관리한다. 운영 점검에서는 프로세스 트리, 서비스 수명주기, 실행 계정 및 통신 보안을 함께 확인한다.

이 글로 #02. Server Configuration & Instance Architecture를 마무리한다. 다음 챕터에서는 실제 데이터 수집과 파싱을 다룬다.

**관련 글:** [Splunk Enterprise 설치 및 서버 구성](/posts/00-splunk-learning/ch02-2-1-splunk-installation-and-server-setup/) · [Search Head Cluster의 구조와 동작 원리](/posts/00-splunk-learning/ch02-2-6-search-head-cluster/) · [Splunk 네트워크 포트 및 TLS 통신](/posts/00-splunk-learning/ch02-2-7-network-ports-and-tls/)

## 참고 자료

- [Splunk Enterprise 9.4 — About Splunk sidecars](https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/9.4/splunk-sidecars/about-splunk-sidecars)
- [Splunk Enterprise 10.6 — About Splunk sidecars](https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/10.6/splunk-sidecars/about-splunk-sidecars)
- [Sidecar startup requirements](https://help.splunk.com/en/splunk-cloud-platform/administer/admin-manual/10.6/understand-splunk-sidecars/sidecar-startup-requirements)
- [Sidecar configuration settings (10.6)](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/splunk-sidecars/sidecar-configuration-settings)
- [Sidecar configuration settings (10.0)](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.0/splunk-sidecars/sidecar-configuration-settings)
- [Inter-sidecar communication](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/splunk-sidecars/inter-sidecar-communication)
- [Sidecar troubleshooting](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/splunk-sidecars/sidecar-troubleshooting)
- [Troubleshoot the Nascent sidecar](https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/10.6/splunk-sidecars/troubleshoot-the-nascent-sidecar)
- [Kubernetes — Sidecar Containers](https://kubernetes.io/docs/concepts/workloads/pods/sidecar-containers/)
- [Splunk Security Advisories](https://advisory.splunk.com/)
