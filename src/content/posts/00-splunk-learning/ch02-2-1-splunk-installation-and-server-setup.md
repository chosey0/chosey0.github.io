---
title: "Splunk Enterprise 설치 및 서버 구성"
description: "Linux 서버의 시스템 요구사항, OS 초기 튜닝(ulimit, THP, UDP 버퍼), 패키지 설치, non-root 서비스 계정, systemd 및 핵심 디렉터리와 프로세스 점검 방법을 정리한다."
publishedAt: "2026-12-17T11:09:14+09:00"
category: 00-splunk-learning
chapter: 2
section: 1
tags: ["Splunk", "SplunkEnterprise", "Linux", "Installation", "OS_Tuning", "systemd", "ulimit", "THP"]
draft: false
---

## 개요

Splunk Enterprise는 설치 패키지를 해제하고 실행하는 것만으로 기동할 수 있다. 하지만 운영 환경에서는 사전 OS 튜닝, 전용 서비스 계정, 스토리지 설계를 함께 검토해야 한다. 수집량과 검색량이 증가하면 파일 디스크립터 고갈(`Too many open files`), 검색 지연, 디스크 여유 공간 부족 등의 장애가 발생할 수 있기 때문이다.

이 글은 #02의 첫 번째 편으로, **Linux 서버의 시스템 요구사항과 OS 초기 튜닝(`ulimit`, `THP`, UDP 버퍼)**, **전용 서비스 계정 및 `systemd` 등록 절차**, **`$SPLUNK_HOME` 디렉터리 구조와 실행 프로세스 검증 방법**을 정리한다.

Splunk Enterprise 10.x의 공식 문서를 참고하며, 명령은 systemd를 사용하는 x86_64 Linux 신규 설치 환경을 가정한다. GRUB 관련 예시는 RHEL 계열용이다. 실제 배포판·Splunk 버전의 지원 여부를 확인하고 운영 서버의 설정을 변경하기 전 승인, 백업, 영향도 및 원복 절차를 준비한다. 모든 구성과 명령은 학습용 가상 예시이며 실제 서버에서 실행한 결과는 아니다.

---

## 1. Linux 설치 환경과 시스템 요구사항

Splunk Enterprise는 지원되는 Windows 및 Linux 환경에 설치할 수 있다. 이 글에서는 분산 구축에 널리 사용하는 64비트 Linux를 기준으로 한다. 설치 대상 OS의 정확한 배포판·버전과 CPU 아키텍처를 공식 지원표에서 확인한다. Enterprise 10.6 기준 ARM은 지원하지 않으며, Universal Forwarder의 ARM 지원과 구분해야 한다.

### 1.1. 하드웨어 리소스 기준 (Reference Hardware)

Splunk 성능은 CPU, RAM, 스토리지 I/O 및 동시 검색량에 영향을 받는다. 다음 수치는 Splunk Enterprise 10.0 Reference Hardware 문서의 운영 환경 사이징 기준이다. 실습 VM의 설치 가능 최소 사양이나 모든 운영 환경의 충분 조건을 의미하지 않는다.

| 항목 | Single Instance / Indexer | Search Head | 설계 포인트 |
| :--- | :--- | :--- | :--- |
| **CPU** | 12 물리 코어 또는 24 vCPU | 16 물리 코어 또는 32 vCPU | x86_64, 코어당 2GHz 이상 기준 |
| **RAM** | 12GB | 12GB | 수집량, 검색 동시성, ES/ITSI 등 부하에 따라 증설 |
| **스토리지** | Hot/Warm에 SSD 권장 | 전용 300GB 이상, 높은 검색 부하에는 SSD 권장 | Splunk 설치 볼륨의 기준은 지속 800 IOPS 이상이며, 실제 인덱서 부하는 별도 산정 |
| **파일시스템** | 지원되는 로컬 또는 블록 스토리지의 ext4/xfs 등 | 지원되는 파일시스템 | Hot/Warm 저장소의 성능·락·지연 검증, Cold/Frozen은 별도 정책 |
| **네트워크** | 1Gb Ethernet 기준 | 1Gb Ethernet 기준 | 수집 및 검색·복제 트래픽에 따라 용량 산정 |

특히 800 IOPS를 모든 인덱서의 목표치로 해석해서는 안 된다. Hot/Warm은 읽기와 쓰기가 동시에 발생하므로 실제 수집·검색 패턴으로 성능을 검증한다. 단일 인스턴스, Indexer, Search Head는 서로 다른 역할을 수행하므로 같은 사양을 일률적으로 적용하지 않는다.

### 1.2. 시간 동기화(NTP / Chrony)와 호스트명

여러 서버의 로그를 시간순으로 상관 분석하고 분산 노드의 통신을 안정적으로 유지하기 위해 시스템 시간을 동기화한다. 타임존은 운영 정책에 맞추고, DNS 또는 `/etc/hosts`에서 통신에 필요한 호스트명 해석을 확인한다. 역방향 DNS는 사용하는 기능과 환경에 따라 점검한다.

```bash
uname -m
cat /etc/os-release
lscpu
free -h
lsblk -f
df -h
timedatectl
chronyc tracking
chronyc sources -v
hostname -f
getent hosts splunk-node-01.example.com
```

`chronyc` 명령은 Chrony를 사용하는 환경의 예시다. 시스템 시각 동기화가 정상인지 확인하는 것과 로그의 타임존 파싱 규칙을 설정하는 것은 별개의 작업이다.

---

## 2. 설치 전 Linux OS 초기 튜닝

Linux의 기본 리소스 제한은 배포판과 서비스 실행 방식에 따라 달라진다. 설치 전에 리소스 한도, THP 상태, UDP 수집 환경의 버퍼 설정을 점검한다.

![Splunk Enterprise Linux 설치 및 서버 구성 표준 절차도](/images/splunk/ch02-2-1-splunk-installation-fig01.svg)

*그림 1. OS 요구사항 확인, 커널 튜닝, 전용 계정 설치와 systemd 등록, 기동 검증의 흐름.*

### 2.1. `ulimit` 상향 (Open Files · Max User Processes)

Splunk는 Bucket 파일, 검색 작업 임시 파일, 네트워크 소켓 등 많은 파일 디스크립터를 사용한다. 파일 디스크립터 또는 프로세스 한도가 부족하면 수집·검색 작업에서 오류가 발생할 수 있다.

| 항목 | 의미 | 예제 설정 |
| :--- | :--- | :--- |
| `nofile` | 프로세스가 열 수 있는 파일 디스크립터 수 | 65536 |
| `nproc` | 실제 사용자 ID 기준의 프로세스/스레드 제한(Linux) | 16384 |
| `TasksMax` | systemd 서비스 cgroup의 태스크 제한 | 부하와 기존 설정 확인 후 산정 |

Splunk 10.6 시스템 요구사항의 Open Files 기준과 공식 systemd 예제를 참고해 `65536`을 실습값으로 사용한다. `16384` 역시 이 글의 설정 예시이며, 모든 버전과 환경에 적용되는 공식 최솟값을 의미하지 않는다. `LimitDATA`, `LimitFSIZE` 등도 설치 버전의 요구사항과 대조한다.

로그인 셸의 PAM limits 설정과 systemd 서비스의 실행 한도는 적용 경로가 다르다. `/etc/security/limits.conf`만 수정해서는 systemd 서비스에 해당 값이 반영된다고 가정할 수 없다. 서비스 등록 후 `sudo systemctl edit Splunkd.service`를 사용해 아래 drop-in을 적용한다.

```ini
# /etc/systemd/system/Splunkd.service.d/override.conf
[Service]
LimitNOFILE=65536
LimitNPROC=16384
```

서비스 이름은 실제 생성된 unit에 맞춘다. 설정을 변경한 뒤에는 daemon-reload와 서비스 재시작을 거쳐 실행 중인 프로세스의 한도를 검증한다. 운영 중인 서비스의 재시작은 승인된 작업 시간에 수행한다.

### 2.2. THP(Transparent Huge Pages) 비활성화

**THP**는 Linux가 큰 메모리 페이지를 자동으로 활용하는 기능이다. 일반적인 x86_64 환경에서는 4KiB 기본 페이지를 2MiB 큰 페이지로 사용할 수 있다. 메모리 단편화 정리 등 추가 비용이 Splunk 인덱싱과 검색에 영향을 줄 수 있으므로 Splunk는 THP 비활성화를 권고한다. 성능 저하율은 워크로드와 커널에 따라 다르므로 특정 수치를 보장할 수 없다.

```bash
# 현재 부팅 세션에서 적용 (해당 sysfs 파일이 존재하는 경우)
echo never | sudo tee /sys/kernel/mm/transparent_hugepage/enabled
echo never | sudo tee /sys/kernel/mm/transparent_hugepage/defrag

# RHEL 계열에서 grubby를 사용하는 경우: 다음 부팅부터 적용
sudo grubby --update-kernel=ALL --args="transparent_hugepage=never"
```

`grubby`는 모든 배포판에서 사용할 수 있는 명령이 아니다. Ubuntu 등 다른 환경에서는 해당 배포판의 부트로더 설정 절차를 따른다. 재부팅 후 enabled와 defrag를 모두 확인하고, tuned 등의 정책이 설정을 다시 변경하지 않는지도 점검한다. 필요한 경우 배포판에 맞는 영구 설정을 추가한다.

### 2.3. UDP 수신 버퍼 크기 확장

UDP Syslog 수신 노드에서는 버스트 트래픽이 발생할 때 소켓 수신 버퍼가 가득 차 패킷이 유실될 수 있다. 아래 값은 25MiB 크기의 튜닝 예시이며, 직접 UDP 수신을 수행하는 서버에서 실제 트래픽과 메모리 사용량을 검토한 뒤 적용한다.

```ini
# /etc/sysctl.d/99-splunk.conf
net.core.rmem_default = 26214400
net.core.rmem_max = 26214400
```

```bash
# 이 파일만 반영 (다른 sysctl 설정의 불필요한 재적용 방지)
sudo sysctl -p /etc/sysctl.d/99-splunk.conf

# 실제 커널 설정 및 UDP 통계 확인
sysctl net.core.rmem_default net.core.rmem_max
ss -ulnm
nstat -az | grep -E 'Udp(InErrors|RcvbufErrors)'
```

Splunk가 직접 UDP 포트를 수신하면 `inputs.conf`의 해당 `[udp://...]` stanza에서 `_rcvbuf` 설정도 확인한다. OS의 상한을 높이는 것만으로 기존 소켓의 실제 버퍼가 자동으로 확장되거나 유실이 방지되는 것은 아니다. Syslog Collector가 수신하는 구조라면 Collector 쪽에서 점검하며, 가능하면 신뢰성 있는 전달 방식과 버퍼링을 함께 고려한다. 자세한 수집 구성은 3.5에서 다룬다.

---

## 3. 설치 패키지 선택과 서비스 계정 구성

### 3.1. non-root 전용 서비스 계정(`splunk`) 생성

운영 환경에서는 가능한 한 전용 비특권 계정으로 Splunk를 실행한다. 관리자 권한은 패키지 설치, 파일 소유권 조정, systemd 등록 등 필요한 작업에 한해 사용한다.

- root로 실행하면 취약점이나 스크립트 오류의 영향이 OS 전체로 확대될 수 있다.
- 기존 splunk 계정으로 운영하던 인스턴스를 root로 기동하면 새로 생성되거나 변경된 파일의 소유권이 달라져 이후 권한 오류가 발생할 수 있다.
- 일부 10.x Sidecar 등 기능에는 별도의 실행 계정 요구사항이 있으므로 해당 버전 문서를 확인한다.

```bash
# 신규 설치 예시: 기존 계정과 그룹이 없는지 먼저 확인
getent group splunk
getent passwd splunk

# 없는 경우에만 각각 실행
sudo groupadd -r splunk
sudo useradd -r -g splunk -d /opt/splunk -M -s /bin/bash splunk
```

서비스 계정의 셸과 로그인 허용 정책은 조직의 보안 기준에 맞춘다. 이 예제는 관리자가 sudo로 명령을 실행하는 구성을 가정하며, 직접 SSH 로그인을 허용한다는 뜻은 아니다.

### 3.2. 설치 패키지 방식 비교 (`.tgz` vs `.rpm` / `.deb`)

| 구분 | `.tgz` (Tarball) | `.rpm` / `.deb` (OS 패키지) |
| :--- | :--- | :--- |
| **설치 경로** | 압축 해제 위치 선택 가능 | 기본 /opt/splunk, 패키지별 경로 변경 지원 확인 |
| **서비스 계정** | 계정·소유권 직접 준비 | 설치 스크립트의 계정 생성·권한 동작을 버전별 확인 |
| **패키지 이력** | 별도 버전 관리 필요 | rpm 또는 dpkg 패키지 DB로 추적 가능 |
| **활용 환경** | 커스텀 경로 및 자동화 설치 | OS 패키지 표준 정책을 적용하는 환경 |

공식 다운로드 페이지에서 OS·CPU에 맞는 패키지를 확보하고, 제공되는 체크섬으로 파일의 무결성을 확인한다. 기존 설치 경로가 있으면 덮어쓰지 않고 신규 설치와 업그레이드 절차를 구분한다.

### 3.3. 설치, 최초 기동 및 `systemd` 등록 절차 (`.tgz` 기준)

아래는 신규 서버의 `/opt/splunk`에 설치하는 예시다. 다운로드한 정확한 파일명으로 `PACKAGE` 값을 변경한다.

```bash
# 1) 설치 파일과 대상 경로 확인
PACKAGE="/tmp/splunk-<version>-<build>-linux-x86_64.tgz"
ls -lh "$PACKAGE"
tar -tzf "$PACKAGE" | head
test ! -e /opt/splunk && echo "신규 설치 경로 확인"
```

대상 경로가 기존 인스턴스 또는 마운트 지점이면 먼저 해당 환경의 설치 계획을 확인한다. 다음 명령은 확인을 마친 신규 설치 디렉터리를 대상으로 한다.

```bash
# 2) 압축 해제 및 소유권 지정
sudo tar -xzf "$PACKAGE" -C /opt
sudo chown -R splunk:splunk /opt/splunk

# 3) 최초 기동 및 초기 admin 계정 설정
# 라이선스 조건 확인 및 동의 후 진행
sudo -H -u splunk /opt/splunk/bin/splunk start --accept-license

# 4) 최초 기동 확인 후 중지, 관리자 권한으로 systemd 등록
sudo -H -u splunk /opt/splunk/bin/splunk stop
sudo /opt/splunk/bin/splunk enable boot-start -systemd-managed 1 -user splunk -group splunk

# 5) 생성된 unit 확인 및 2.1의 drop-in 설정 적용
sudo systemctl cat Splunkd.service
sudo systemctl edit Splunkd.service

# 6) 서비스 설정 반영, 부팅 자동 시작 및 기동
sudo systemctl daemon-reload
sudo systemctl enable --now Splunkd.service
```

초기 admin 비밀번호는 대화형 입력 등 안전한 방법으로 설정하며 명령 이력이나 공개 저장소에 남기지 않는다. `systemd` 등록 이후에는 서비스 기동·정지·재시작을 `systemctl`로 관리하면 서비스 상태 및 리소스 정책을 일관되게 확인할 수 있다. 등록된 서비스 이름과 실제 실행 계정을 먼저 확인한다.

---

## 4. `$SPLUNK_HOME` 디렉터리 구조와 디스크 여유 공간 제약

Splunk Enterprise 설치 루트를 `$SPLUNK_HOME`으로 표현한다. 기본 경로는 `/opt/splunk`이며 셸 환경 변수가 자동으로 정의되어 있다고 가정해서는 안 된다. 운영 엔지니어가 자주 확인하는 구조는 `bin`, `etc`, `var`다.

![SPLUNK_HOME 3대 디렉터리와 Linux 핵심 실행 프로세스 계층도](/images/splunk/ch02-2-1-splunk-installation-fig02.svg)

*그림 2. 설치 디렉터리와 systemd 서비스, 주요 프로세스의 개념적 관계. 실제 프로세스 계층과 포트는 버전·역할·기능 설정에 따라 달라질 수 있다.*

| 디렉터리 | 핵심 역할 | 주요 경로 및 운영 포인트 |
| :--- | :--- | :--- |
| **`$SPLUNK_HOME/bin`** | 실행 파일·CLI·도구 | `splunk`, `splunkd`, `splunk btool`, 내장 Python 관련 실행 파일 |
| **`$SPLUNK_HOME/etc`** | 설정 파일·App·인증서 | `etc/system/local/`, `etc/apps/`, `etc/auth/`, `etc/licenses/` |
| **`$SPLUNK_HOME/var`** | 데이터·로그·검색 작업 파일 | `var/lib/splunk/`, `var/log/splunk/`, `var/run/splunk/dispatch/` |

`var/lib/splunk`은 기본 인덱스 저장 경로의 상위 위치다. 실제 데이터 저장소는 `$SPLUNK_DB`와 `indexes.conf`의 경로 설정으로 변경할 수 있다.

### `dispatch`와 인덱스 저장소의 최소 여유 공간

`server.conf`의 `[diskUsage]`에는 기본값이 5000MB(약 5GB)인 `minFreeSpace` 안전장치가 있다.

- 인덱싱: 설정된 인덱스 저장소의 관련 파일시스템이 여유 공간 한도에 도달하면 Indexer는 공간이 확보될 때까지 인덱싱을 중단할 수 있다.
- 검색: 새 검색 작업 시작 전 `$SPLUNK_HOME/var/run/splunk/dispatch`가 위치한 파일시스템의 여유 공간을 확인한다. 여유가 부족하면 검색 실행이 거부될 수 있다.
- 두 경로가 같은 파일시스템을 사용한다면 동시에 영향을 받을 수 있지만, OS의 모든 `/var` 경로에 일률적으로 5GB가 적용되는 것은 아니다.

```ini
# server.conf의 기본 정책 예시
[diskUsage]
minFreeSpace = 5000
```

운영 환경에서는 OS 및 swap 용량과 인덱스 데이터 저장소의 경합을 줄이도록 별도 스토리지나 파일시스템을 검토한다. 사용률 80% 같은 조기 경고와 절대 여유 공간, 증가 속도를 함께 모니터링한다. 임계값을 낮추거나 Bucket을 직접 삭제하기 전에 데이터 보존 정책과 장애 영향을 확인해야 한다.

---

## 5. Splunk 핵심 프로세스 구조

Splunk Enterprise 기동 후에는 역할과 활성화된 기능에 따라 여러 프로세스가 동작한다.

| 구성 요소 | 주요 역할 | 포트 및 확인 사항 |
| :--- | :--- | :--- |
| **`splunkd`** | 데이터 파이프라인, 검색 제어, 관리 REST API 등 핵심 엔진 | 기본 관리 TCP 8089 |
| **Splunk Web / App Server** | 브라우저 UI와 웹 앱 처리 | 기본 Web TCP 8000, 내부 App Server 관련 TCP 8065 |
| **`mongod`** | MongoDB 기반 App KV Store 데이터 관리 | 기본 TCP 8191, 기능 및 버전에 따라 실행 여부 확인 |
| **검색 워커(`splunkd search` 등)** | 검색 작업 실행 | 검색 및 실행 환경에 따라 생성·종료 |
| **`splunk-supervisor` / Sidecar** | 별도 기능을 제공하는 보조 프로세스 관리 | Sidecar별 포트, 10.x 세부 버전과 기능에 따라 상이 |

10.6에서는 Supervisor가 `manifest.yaml`의 기능 요구사항에 따라 Sidecar 시작 여부를 결정한다. 모든 인스턴스에서 동일한 Sidecar가 실행되는 것은 아니다. 상세 내용은 2.9에서 다룬다. 위 표의 포트는 구성 확인에 사용하는 기본값이며, 모든 포트를 외부 방화벽에 개방하라는 의미가 아니다.

---

## 6. 실무 검증 및 점검 포인트

설치 완료 후 웹 화면뿐 아니라 서비스 상태, 실제 리소스 한도, 파일시스템 여유 공간, 로그를 확인한다.

### 6.1. 서비스·실행 계정 및 리소스 확인

```bash
sudo systemctl status Splunkd.service --no-pager
systemctl show Splunkd.service -p MainPID -p User -p Group -p LimitNOFILE -p LimitNPROC -p TasksMax
ps -eo user,pid,ppid,args | grep -E '[s]plunkd|[m]ongod|[s]plunk-supervisor'

# systemd가 추적하는 PID와 실제 프로세스 확인
SPLUNK_PID=$(systemctl show -p MainPID --value Splunkd.service)
if [ "$SPLUNK_PID" -gt 0 ]; then
  ps -p "$SPLUNK_PID" -o user,pid,ppid,args
  sudo grep -E "Max open files|Max processes" "/proc/$SPLUNK_PID/limits"
fi
```

MainPID가 실제 splunkd인지 확인하고, 실행 래퍼 등 다른 프로세스라면 앞의 프로세스 목록에서 splunkd의 PID를 찾아 해당 `/proc/<PID>/limits`도 확인한다. `ulimit -a`는 현재 셸의 한도를 보여주므로 서비스 프로세스 한도 검증을 대신할 수 없다.

### 6.2. THP, 저장소 및 소유권 확인

```bash
cat /sys/kernel/mm/transparent_hugepage/enabled
cat /sys/kernel/mm/transparent_hugepage/defrag

df -h /opt/splunk/var/run/splunk/dispatch /opt/splunk/var/lib/splunk
findmnt -T /opt/splunk/var/run/splunk/dispatch
sudo -H -u splunk /opt/splunk/bin/splunk btool server list diskUsage --debug
sudo -H -u splunk /opt/splunk/bin/splunk btool indexes list --debug

# 소유권 이상 후보 확인 (무조건 변경하지 않음)
sudo find /opt/splunk ! -user splunk -ls | head -n 20
```

THP 상태에서 `[never]`가 선택되어 있는지 확인한다. 별도의 인덱스 경로를 지정했다면 실제 homePath/coldPath 등을 대상으로도 `df`를 실행한다. 발견한 소유권 차이는 파일의 목적과 서비스 권한 정책을 확인한 후 수정한다.

### 6.3. 포트와 초기 로그 확인

```bash
sudo ss -lntp
sudo journalctl -u Splunkd.service -n 50 --no-pager
sudo grep -Ei 'ulimit|THP|transparent huge|minFreeSpace|permission denied' /opt/splunk/var/log/splunk/splunkd.log | tail -n 30
```

허용된 관리 네트워크에서 설정된 HTTP/HTTPS 방식에 맞춰 Splunk Web에 로그인한다. Search & Reporting에서 다음 검색으로 내부 로그 수집 상태도 확인할 수 있다.

```spl
index=_internal earliest=-15m
| stats count by host sourcetype
```

**기대 결과:** 서비스가 active 상태이고, 실행 계정 및 리소스 한도가 설정과 일치하며, 관련 저장소에 충분한 공간이 있고, 내부 로그가 검색된다. 로그에 경고가 없다는 사실만으로 모든 설정이 정상이라는 결론을 내리지는 않는다.

---

## 핵심 내용 정리

Splunk Enterprise 설치는 패키지 배치와 함께 Linux 리소스 한도, THP, 수집 환경별 UDP 버퍼, non-root 계정, 스토리지와 systemd 서비스 관리 체계를 구성하는 과정이다. 실제 실행 프로세스와 데이터 저장 경로를 기준으로 검증해야 이후 분산 환경으로 확장할 때 권한 오류와 리소스 병목의 위험을 줄일 수 있다.

- **이전 편:** [Splunk의 기본 사용 환경과 주요 개념](/posts/00-splunk-learning/ch01-1-4-splunk-environment-and-concepts/)
- **다음 편:** [Splunk 인스턴스의 종류와 역할](/posts/00-splunk-learning/ch02-2-2-splunk-instance-roles/)
- **관련 글:** `2.9 Splunk 10.x Sidecar 아키텍처와 운영 점검` (작성 예정)

## 참고 자료

- [Splunk Enterprise 10.0 — Reference hardware](https://help.splunk.com/en/splunk-enterprise/get-started/deployment-capacity-manual/10.0/performance-reference/reference-hardware)
- [Splunk Enterprise 10.6 — System requirements](https://help.splunk.com/en/splunk-enterprise/get-started/install-and-upgrade/10.6/plan-your-splunk-enterprise-installation/system-requirements-for-use-of-splunk-enterprise-on-premises)
- [Splunk Enterprise 10.6 — Install on Linux](https://help.splunk.com/en/splunk-enterprise/get-started/install-and-upgrade/10.6/install-splunk-enterprise-on-linux-or-macos/install-on-linux)
- [Splunk Enterprise 10.6 — Run as a systemd service](https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/10.6/start-splunk-enterprise-and-perform-initial-tasks/run-splunk-enterprise-as-a-systemd-service)
- [Splunk Enterprise — Transparent huge memory pages and Splunk performance](https://help.splunk.com/en/splunk-enterprise/release-notes-and-updates/release-notes/10.6/known-issues-for-this-release/transparent-huge-memory-pages-and-splunk-performance)
- [Splunk Enterprise 10.6 — Get data from TCP and UDP ports](https://help.splunk.com/en/splunk-enterprise/get-started/get-data-in/10.6/get-data-from-network-sources/get-data-from-tcp-and-udp-ports)
- [Splunk Enterprise 10.6 — server.conf](https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/server.conf)
- [Splunk Enterprise — Set limits on disk usage](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/9.0/indexing-overview/manage-index-storage/set-limits-on-disk-usage)
- [Splunk Enterprise 10.4 — Components and their relationship with the network](https://help.splunk.com/en/splunk-enterprise/administer/inherit-a-splunk-deployment/10.4/inherited-deployment-tasks/components-and-their-relationship-with-the-network)
- [Splunk Enterprise 10.6 — Sidecar startup requirements](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/splunk-sidecars/sidecar-startup-requirements)
