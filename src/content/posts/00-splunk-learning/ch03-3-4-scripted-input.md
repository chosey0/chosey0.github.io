---
title: "Scripted Input을 이용한 데이터 수집"
description: "Scripted Input의 실행 구조, stdout과 stderr의 분리, interval 및 Cron 설정, Shell Script 작성과 SPL 검증 방법을 정리한다."
category: 00-splunk-learning
publishedAt: "2026-12-17T17:10:30+09:00"
chapter: 3
section: 4
tags: [Splunk, ScriptedInput, inputs_conf, ShellScript, Cron, ExecProcessor, UniversalForwarder]
draft: false
---

## 개요

디스크 사용률(df), 열린 소켓 수(ss), 프로세스 상태, 인증서 만료일처럼 명령어를 실행해야 얻을 수 있는 데이터도 운영 모니터링의 대상이다. Scripted Input은 Splunk가 스크립트를 실행하고 표준 출력(stdout)을 입력으로 수집하는 방식이다. 임시 로그 파일과 별도의 OS Cron 작업 없이 주기적인 스냅샷을 수집할 수 있다.

이 글에서는 Splunk Enterprise와 Universal Forwarder 10.6의 설정 명세를 기준으로 실행 구조, 실행 주기, 오류 처리 및 검증을 설명한다. Linux GNU coreutils와 Bash를 사용하는 가상 실습 환경을 가정한다.

---

## 1. Scripted Input의 실행 구조

Scripted Input은 수집 노드의 ExecProcessor가 스크립트의 실행을 관리하는 입력이다. 스크립트가 출력한 바이트 스트림은 입력 파이프라인으로 전달되고 데이터 형식에 따라 이벤트로 분리된다.

![ExecProcessor의 실행 및 표준 출력과 표준 오류 분리 구조](/images/splunk/ch03-3-4-scripted-input-fig01.svg)

*그림 1. 스크립트의 stdout은 수집 데이터로, stderr는 실행 진단 로그로 전달되는 개념도.*

### 1.1. stdout과 stderr

| 출력 | 용도 | 처리 경로 |
| :--- | :--- | :--- |
| stdout (표준 출력) | 실제 수집할 데이터 | 입력 파이프라인 → 대상 인덱스 |
| stderr (표준 오류) | 실행 오류 및 진단 메시지 | 로컬 Splunk 내부 로그 |
| 종료 코드 | 실행 성공·실패 표시 | 실행 상태 확인 및 오류 진단 |

stderr는 기본적으로 해당 스크립트의 업무 데이터로 수집되지 않는다. 오류는 일반적으로 `$SPLUNK_HOME/var/log/splunk/splunkd.log`의 ExecProcessor 관련 메시지에서 확인한다. 내부 로그가 별도로 수집되면 `_internal`에서도 조회할 수 있다. 실제 메시지와 심각도는 상황에 따라 달라진다.

```bash
printf '%s\n' 'status=ok'
printf '%s\n' 'disk check failed' >&2
```

첫 줄은 수집 대상 데이터이고 두 번째 줄은 진단 메시지다. `2>&1`을 사용하면 stderr가 stdout에 섞여 업무 데이터로 유입될 수 있으므로 두 스트림을 구분한다. 실패한 명령의 부분 출력까지 저장되지 않게 하려면 결과를 임시로 보관하고 종료 상태를 확인한 후 stdout으로 내보낸다.

### 1.2. 실행 계정과 환경 변수

스크립트는 Splunk 서비스의 OS 계정 권한으로 동작한다. 실습에서는 splunk 계정을 사용한다. 로그인 셸과 서비스의 PATH, 로케일, 작업 디렉터리 및 라이브러리 환경이 다를 수 있으므로 필요한 환경을 명시하고 해당 계정으로 사전 실행한다.

UF에는 Enterprise의 내장 Python 인터프리터가 포함되지 않는다. OS에 설치한 인터프리터를 이용할 수는 있으나 의존성과 호환성을 별도로 관리해야 한다. 단순한 OS 조회에는 Shell Script가 적합하며, 복잡한 API 인증·체크포인트 관리에는 지원되는 Add-on 또는 Modular Input을 검토한다.

---

## 2. script 스탠자와 실행 주기

스크립트는 Splunk가 허용하는 위치에 배치한다. 전용 App을 구성할 때에는 해당 App의 bin/ 디렉터리에 실행 파일을, local/ 디렉터리에 입력 설정을 둔다.

```text
$SPLUNK_HOME/etc/apps/demo_os_scripted/
├── bin/
│   └── check_disk_usage.sh
└── local/
    └── inputs.conf
```

`[script://./bin/check_disk_usage.sh]`의 선행 점(.)은 현재 App을 나타낸다. 설치 경로가 달라도 App 내부 경로를 참조할 수 있다. 입력을 정의한 App의 위치와 스크립트 내부에서 사용하는 상대 경로는 서로 다른 문제이므로 스크립트 내부의 파일 경로는 명시적으로 관리한다.

![Scripted Input의 네 가지 실행 주기와 App 배치 구조](/images/splunk/ch03-3-4-scripted-input-fig02.svg)

*그림 2. 양수, Cron, 0, -1의 동작과 스크립트 실행 전 점검 기준.*

### 2.1. interval의 네 가지 설정

| 설정 | 예시 | 동작 | 활용 |
| :--- | :--- | :--- | :--- |
| 양수(초) | `interval = 300` | 지정된 초 단위로 반복 실행 | OS 상태 수집 |
| Cron(5필드) | `interval = */5 * * * *` | 예약 시각에 실행 | 5분 단위 점검 |
| 0 | `interval = 0` | 계속 실행, 종료 시 다시 시작 | 상주 입력 |
| -1 | `interval = -1` | Splunk 시작 시 한 번 실행 | 초기 인벤토리 |
| 입력 비활성화 | `disabled = true` | 입력을 비활성화 | 수집 중지 |

기본 interval은 60초이며 양수에는 소수도 사용할 수 있다. `0`은 일회성 수집 설정이 아니다. 즉시 종료되는 스크립트에 0을 지정하면 반복 실행으로 서버 부하가 증가할 수 있다. `-1`도 비활성화 설정이 아니므로 수집을 중단할 때에는 disabled를 사용한다.

### 2.2. Cron 표현식

```text
분  시  일  월  요일
*/5  *   *   *   *    # 매 5분
0    2   *   *   *    # 매일 02:00
```

Cron 방식은 Splunk 기동 직후에 즉시 실행하지 않고 예약 시각을 따른다. 위 주기는 입력이 실행되는 서버의 시간대와 시계 설정을 확인해야 하며, 예약 시각에 리소스 부족이나 실행 지연이 발생할 수 있다. 입력 Cron은 월·요일 이름을 지원하지 않으므로 숫자를 사용한다.

실행 시간이 주기보다 길면 기대한 스냅샷이 누락되거나 지연될 수 있다. 같은 스탠자와 별개 스탠자의 실행을 혼동하지 않고, 실행 상태와 소요 시간을 점검한다. 명령어에는 timeout 등 제한 시간을 두되 OS 커널의 중단 불가능한 I/O 대기까지 모두 해소할 수 있는 것은 아니다.

---

## 3. 실습: 파일시스템 사용률 수집

### 3.1. 준비 조건

실습용 Linux 서버에서 UF가 splunk 계정으로 실행되고, Indexer로의 포워딩이 정상이라고 가정한다. 수신 노드에 Event Index인 os_idx를 생성하고 검색 계정에 권한을 부여한다. 이 예제는 수치 정보를 담은 일반 이벤트이며 Metric Index 입력은 별도의 주제로 다룬다.

App 디렉터리는 새 실습 App에만 생성한다. 기존 디렉터리가 있으면 아래 생성 명령을 중단하고 기존 설정을 검토한다.

```bash
app=/opt/splunkforwarder/etc/apps/demo_os_scripted
sudo mkdir -m 0750 "$app" &&
sudo mkdir -m 0750 "$app/bin" "$app/local" &&
sudo chown root:splunk "$app" "$app/bin" "$app/local"
```

### 3.2. Shell Script 작성

다음 내용을 App의 bin/check_disk_usage.sh에 저장한다. GNU df의 로컬 파일시스템 조회 옵션(-l), 1024바이트 블록 단위(-k), 한 줄 형식(-P), 파일시스템 종류 표시(-T)를 사용한다. 명령이 실패하거나 예상 형식과 다른 행이 있으면 진단 메시지를 stderr로 보내고 스냅샷을 출력하지 않는다.

```bash
#!/bin/bash
set -euo pipefail
export PATH=/usr/bin:/bin
export LC_ALL=C

now=$(date '+%Y-%m-%dT%H:%M:%S%z')
if data=$(timeout -k 2s 10s df -l -k -P -T -x tmpfs -x devtmpfs -x squashfs); then
    :
else
    rc=$?
    printf 'disk_usage: df failed (exit=%s)\n' "$rc" >&2
    exit "$rc"
fi

rows=()
while read -r filesystem fstype size used avail pct mount; do
    [[ $filesystem == Filesystem ]] && continue
    if [[ ! $size =~ ^[0-9]+$ || ! $used =~ ^[0-9]+$ || ! $avail =~ ^-?[0-9]+$ || ! $pct =~ ^[0-9]+%$ || -z $mount ]]; then
        printf 'disk_usage: unexpected df row\n' >&2
        exit 1
    fi
    if [[ $filesystem == *'"'* || $filesystem == *'\'* || $mount == *'"'* || $mount == *'\'* ]]; then
        printf 'disk_usage: unsupported path characters\n' >&2
        exit 1
    fi
    printf -v row '%s metric_type=disk_usage filesystem="%s" fstype="%s" size_kb=%s used_kb=%s avail_kb=%s use_pct=%s mount="%s"' \
        "$now" "$filesystem" "$fstype" "$size" "$used" "$avail" "${pct%%%}" "$mount"
    rows+=("$row")
done <<< "$data"
if ((${#rows[@]} == 0)); then
    printf 'disk_usage: no eligible filesystems\n' >&2
    exit 1
fi
printf '%s\n' "${rows[@]}"
```

`timeout -k 2s 10s`는 10초 후 종료 신호를 보내고 추가 2초 뒤에도 프로세스가 종료되지 않으면 강제 종료를 시도한다. df 결과를 변수에 저장하고 종료 코드를 확인하기 때문에 오류 메시지나 불완전한 출력이 정상 스냅샷으로 섞이지 않는다.

이 예제는 일반적인 공백 없는 파일시스템 장치명과 한 줄 마운트 경로를 가정한다. 마지막 read 변수 mount에는 나머지 경로가 들어가므로 일반적인 공백을 포함하는 마운트도 처리할 수 있다. 따옴표, 백슬래시 등 별도 이스케이프가 필요한 경로와 특수한 df 출력은 실습 범위에서 제외한다. 복잡한 운영 환경에서는 구조화된 출력 및 전용 수집기를 검토한다.

### 3.3. 권한 및 단독 실행 확인

스크립트를 저장한 뒤 파일 소유자와 실행 권한을 설정한다. 이 예제는 root가 파일을 관리하고 splunk 그룹이 읽기와 실행을 할 수 있도록 구성한다.

```bash
script=/opt/splunkforwarder/etc/apps/demo_os_scripted/bin/check_disk_usage.sh
sudo chown root:splunk "$script"
sudo chmod 750 "$script"
sudo -u splunk bash -n "$script"
sudo -u splunk "$script"
```

기대 출력 예시는 다음과 같다. 실제 장치, 시각 및 사용률은 실행 환경에 따라 달라진다.

```text
2026-12-17T16:45:00+0900 metric_type=disk_usage filesystem="/dev/sda2" fstype="xfs" size_kb=52403200 used_kb=18421000 avail_kb=33982200 use_pct=36 mount="/"
2026-12-17T16:45:00+0900 metric_type=disk_usage filesystem="/dev/sdb1" fstype="xfs" size_kb=209612800 used_kb=142536704 avail_kb=67076096 use_pct=68 mount="/var"
```

한 줄이 하나의 파일시스템 스냅샷이다. 동일 실행에서 같은 시각을 사용하고 key=value 형식으로 필드를 구성한다. size_kb 등의 값은 GNU df의 1024바이트 단위이며, 파일시스템 예약 공간 때문에 전체 크기와 사용·가용 공간의 관계가 단순 합계와 다를 수 있다.

### 3.4. inputs.conf 및 props.conf 구성

UF App의 local/inputs.conf에 아래 설정을 작성한다. 파일은 splunk 서비스 계정에서 읽을 수 있어야 한다.

```ini
[script://./bin/check_disk_usage.sh]
disabled = false
index = os_idx
sourcetype = demo:os:disk_usage
source = script://./bin/check_disk_usage.sh
interval = */5 * * * *
start_by_shell = false
```

source를 명시하여 실습에서 일정한 출처 값을 사용한다. host는 각 UF의 기본 호스트 설정을 사용하며 DS로 여러 서버에 배포할 때 동일한 가상 host를 하드코딩하지 않는다. `start_by_shell = false`는 OS 셸을 통한 명령어 확장을 사용하지 않는 직접 실행 설정이다. 스크립트가 실행 가능하고 shebang이 올바르게 지정되어 있어야 한다.

UF가 Indexer로 비파싱 Cooked 데이터를 직접 전송하는 경우, Indexer의 관리 App에 다음 파싱 설정을 배치한다. 중간 HF가 첫 파싱 노드라면 그 HF에 적용한다.

```ini
[demo:os:disk_usage]
SHOULD_LINEMERGE = false
LINE_BREAKER = ([\r\n]+)
TIME_PREFIX = ^
TIME_FORMAT = %Y-%m-%dT%H:%M:%S%z
MAX_TIMESTAMP_LOOKAHEAD = 24
```

Search Head의 검색 설정 App에서는 자동 Key-Value 필드 추출을 사용한다.

```ini
[demo:os:disk_usage]
KV_MODE = auto
```

위 두 props.conf 설정은 적용 단계가 다르다. LINE_BREAKER와 시간 추출은 인덱싱 시점, KV_MODE는 검색 시점에 적용된다. 분산 검색에서는 관련 검색 설정이 검색 피어에 전달될 수 있다. Indexer Cluster의 파싱 설정은 CM의 manager-apps를 통해 관리한다.

### 3.5. 설정 검증과 적용

첫 파싱 노드와 Search Head의 설정을 먼저 배포한다. UF에서 병합 설정과 서비스를 확인한다.

```bash
sudo -u splunk /opt/splunkforwarder/bin/splunk btool inputs list 'script://./bin/check_disk_usage.sh' --debug
sudo -u splunk /opt/splunkforwarder/bin/splunk btool check
systemctl list-unit-files | grep -i splunk
```

실제 서비스 유닛이 SplunkForwarder이며 systemd로 운영하는 경우, 승인된 점검 시간에 재시작한다.

```bash
sudo systemctl restart SplunkForwarder
sudo -u splunk /opt/splunkforwarder/bin/splunk list exec
sudo -u splunk /opt/splunkforwarder/bin/splunk list forward-server
grep -E 'ExecProcessor|check_disk_usage.sh' \
    /opt/splunkforwarder/var/log/splunk/splunkd.log | tail -n 30
```

관리 CLI에는 Splunk 인증이 필요할 수 있다. btool은 저장된 설정을 확인하며, list exec는 등록된 입력을 점검하는 수단이다. 오류 로그가 없다고 실행이나 유입 성공이 입증되는 것은 아니므로 Cron 시각 이후 실제 이벤트를 검색한다.

### 3.6. SPL 검증

실습 서버의 실제 host 값을 확인한다. 아래는 가상 호스트 app-01.example.com의 예시다. 최근 15분 동안 수집된 이벤트의 원문과 필드를 비교한다.

```spl
index=os_idx sourcetype="demo:os:disk_usage" host="app-01.example.com" earliest=-15m latest=now
| table _time host source mount fstype use_pct avail_kb filesystem _raw
| sort 0 -_time mount
```

파싱 결과에서 마운트별 이벤트가 한 줄씩 나뉘고, source 및 host가 의도한 값이며, 숫자와 경로 필드가 추출되는지 확인한다. 다음 검색은 가장 최근 스냅샷을 기준으로 80% 이상 사용 중인 파일시스템을 표시한다.

```spl
index=os_idx sourcetype="demo:os:disk_usage" earliest=-10m latest=now
| eval use_pct=tonumber(use_pct), avail_kb=tonumber(avail_kb)
| where isnotnull(use_pct) AND isnotnull(avail_kb)
| sort 0 -_time
| dedup host mount
| eval avail_gib=round(avail_kb/1024/1024, 1)
| where use_pct>=80
| table _time host mount use_pct avail_gib
| sort -use_pct
```

avail_gib는 1024 기반 GiB 값이다. 최신 이벤트가 10분 범위 안에 없는 파일시스템은 결과에서 누락될 수 있으므로 수집 공백도 별도로 감시한다. 예제의 두 파일시스템은 모두 80% 미만이므로 두 행만 수집된 상태라면 경보 검색 결과는 0건이 기대된다.

---

## 4. 트러블슈팅과 보안 점검

| 증상 | 확인할 원인 | 조치 |
| :--- | :--- | :--- |
| Permission denied | 실행·읽기 권한 또는 상위 디렉터리 접근 불가 | 소유권·그룹·ACL 확인 |
| command not found | 서비스 실행 환경의 PATH 차이 | 안전한 PATH 또는 절대 경로 지정 |
| 파일이 있는데 실행 불가 | CRLF 개행 또는 없는 인터프리터 | file 및 shebang 확인, LF 변환 |
| 주기 수집 중단 | 장기 실행, I/O 대기, 실행 오류 | 프로세스 상태·종료 코드·timeout 점검 |
| 여러 행이 한 이벤트 | 줄바꿈 규칙 불일치 | 첫 파싱 노드의 props.conf 검증 |
| 필드가 비어 있음 | 검색 시점 필드 추출 설정 | KV_MODE 및 검색 모드 확인 |

root 소유 자체는 실행 실패 원인이 아니다. splunk 서비스 계정이 경로를 탐색하고 스크립트를 읽고 실행할 수 있는지 확인한다. chmod 755도 일반적으로 소유자만 쓰기가 가능하지만, 디렉터리와 ACL의 실제 쓰기 권한을 함께 확인해야 한다.

Deployment Server로 관리할 경우 스크립트와 입력 설정을 배포 App 원본에서 변경하고 배포된 실행 권한을 확인한다. 스크립트나 App 디렉터리에 불필요한 쓰기 권한을 부여하면 서비스 계정 권한으로 임의 코드가 실행될 수 있다. 인증 정보는 평문으로 하드코딩하지 않고 지원되는 비밀 관리 방식을 사용한다.

Scripted Input은 순간적으로 생성되는 출력이므로 원본 파일이 남지 않는 경우가 많다. 네트워크 단절에 대비해 입력의 queueSize, persistentQueueSize, 전송 ACK를 검토할 수 있지만 이러한 설정만으로 모든 손실이나 중복을 방지할 수는 없다.

---

## 핵심 내용 정리

Scripted Input은 실행 결과를 주기적으로 수집할 때 적합하다. interval의 특별한 값 0과 -1을 정확히 구분하고, stdout과 stderr를 분리하며, 서비스 계정에서 스크립트를 실행해 본 뒤 설정을 배포한다. 이벤트 파싱과 검색 시점 필드 추출은 각 처리 노드에서 검증한다.

다음 절에서는 TCP·UDP와 Syslog를 이용해 에이전트 설치가 어려운 장비의 데이터를 수집하는 방법을 살펴본다.

**관련 글:** [Splunk 데이터 수집 방식의 종류](/posts/00-splunk-learning/ch03-3-1-data-ingestion-methods/) · [File Monitor를 이용한 로그 수집](/posts/00-splunk-learning/ch03-3-3-file-monitor-log-collection/)

## 참고 자료

- [inputs.conf — Splunk Enterprise 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/inputs.conf)
- [Get data from APIs and other remote data interfaces through scripted inputs — 9.3](https://help.splunk.com/en/splunk-enterprise/get-started/get-data-in/9.3/get-other-kinds-of-data-in/get-data-from-apis-and-other-remote-data-interfaces-through-scripted-inputs)
- [Writing reliable scripts — 10.2](https://help.splunk.com/en/splunk-enterprise/developing-views-and-apps-for-splunk-web/10.2/build-scripted-inputs/writing-reliable-scripts)
- [props.conf — Splunk Enterprise 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/props.conf)
- [Configure automatic key-value field extraction — 10.0](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.0/use-the-configuration-files-to-configure-field-extractions/configure-automatic-key-value-field-extraction)
- [Administrative CLI commands — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/administer-splunk-enterprise-with-the-command-line-interface-cli/administrative-cli-commands)
