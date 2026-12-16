---
title: "[Linux] Splunk 운영을 위한 Linux 명령어 실습"
description: "가상 Linux 실습 환경에서 시스템 리소스와 프로세스를 점검하고, grep과 find로 로그 및 Splunk 설정 파일을 검색하는 방법과 실수 사례를 정리합니다."
category: 03-hands-on-labs
publishedAt: "2026-12-16T10:35:21+09:00"
tags: [Linux, Splunk, HandsOn, 시스템점검, ps, grep, find]
draft: false
---

## 개요

Linux 서버에서 Splunk 검색이 느려지거나 로그 수집이 멈추면, 서버의 부하와 디스크, 메모리, 프로세스, 로그를 차례로 점검하여 원인 후보를 좁힐 수 있다.

이 글에서는 가상 실습 VM에서 **시스템 리소스 점검 및 해석, 프로세스 조회와 종료, 로그 필터링, 설정 파일 검색**을 실습하며 확인한 명령어와 실수 사례를 정리한다.

실습은 Bash와 GNU/Linux 명령어를 기준으로 한다. Splunk 설치 없이 기본 과제를 수행할 수 있으며, Splunk 관련 추가 점검 명령은 설치된 환경에서만 실행한다. 로그와 앱 구조는 실습용으로 구성한 가상 데이터이며, 터미널 출력은 제공된 실습 기록을 바탕으로 정리한 예시다. 실제 출력은 환경과 실행 시점에 따라 달라질 수 있다.

## 0. 실습 환경 구성

시스템 파일에 영향을 주지 않도록 `/tmp/linux_lab2` 아래에 샘플 `splunkd.log`와 앱 디렉터리를 구성한다.

기존에 같은 경로가 있으면 아래 초기화 명령은 실패하고 중단된다. 기존 데이터를 확인한 후 다른 경로를 사용하거나 실습용 폴더임을 확인하고 정리한다.

```bash
(
  set -e
  mkdir -m 700 /tmp/linux_lab2
  mkdir -p /tmp/linux_lab2/logs /tmp/linux_lab2/apps/{app_a,app_b}/local

  cat << 'EOF' > /tmp/linux_lab2/logs/splunkd.log
2026-12-16 09:00:01 INFO  ServerConfig - Splunkd starting
2026-12-16 09:00:05 INFO  TcpInputProc - Listening on port 9997
2026-12-16 09:01:10 WARN  TcpOutputProc - Queue is 80% full
2026-12-16 09:01:22 ERROR IndexProcessor - Disk space low on /var
2026-12-16 09:02:00 INFO  Metrics - group=queue, name=parsingqueue, blocked=false
2026-12-16 09:02:35 WARN  AuthManager - Failed login for user=guest
2026-12-16 09:03:11 ERROR TcpOutputProc - Connection refused to indexer-01:9997
2026-12-16 09:03:40 INFO  Metrics - group=queue, name=indexqueue, blocked=true
2026-12-16 09:04:05 ERROR IndexProcessor - Cannot write hot bucket
2026-12-16 09:05:00 INFO  ServerConfig - Health check passed
EOF

  touch /tmp/linux_lab2/apps/app_a/local/{inputs.conf,props.conf,web.conf}
  touch /tmp/linux_lab2/apps/app_b/local/{inputs.conf,outputs.conf,transforms.conf}
)
```

## 1. 시스템 리소스 점검 및 수치 해석

전체 부하, 디스크, 메모리 순으로 상태를 조회하고 각 지표를 운영 관점에서 해석한다.

### 1.1. CPU 수 대비 Load Average 확인

**과제:** 최근 1분, 5분, 15분의 평균 부하와 사용 가능한 CPU 수를 확인하고 서버의 부하 수준을 판단한다.

<details class="lab-answer">
<summary>실행 결과 및 해설</summary>

```bash
$ uptime
 09:49:45 up 52 min,  2 users,  load average: 0.03, 0.13, 0.16

$ nproc
2
```

`load average`는 최근 1분, 5분, 15분 동안 CPU에서 실행 중이거나 실행을 기다리는 작업과 인터럽트 불가능한 대기 상태(D state, 주로 I/O 대기)의 평균 수를 나타낸다.

`nproc`는 현재 프로세스가 사용할 수 있는 논리 CPU 수를 출력한다. 예시의 평균 부하는 0.03부터 0.16까지로 CPU 수 2보다 낮고, 최근 1분 평균이 15분 평균보다 낮다. 이 시점의 전체 부하는 낮은 편이다. Load Average만으로 CPU 사용률이나 개별 프로세스의 병목까지 확정할 수는 없다.

</details>

### 1.2. 디스크 여유 공간 및 하위 용량 점검

**과제:** 파일시스템의 사용률과 가용 공간을 확인하고, `/tmp` 하위 항목의 디스크 점유량을 조사한다. Splunk 검색과 인덱싱에 필요한 여유 공간도 고려한다.

<details class="lab-answer">
<summary>실행 결과 및 해설</summary>

```bash
$ df -h
Filesystem            Size  Used Avail Use% Mounted on
/dev/mapper/rlm-root   16G   12G  3.9G  76% /
/dev/nvme0n1p2        2.0G  304M  1.7G  16% /boot

$ du -sh /tmp/* 2>/dev/null
4.0K    /tmp/linux_lab2
16K     /tmp/vi_lab
```

`df -h`는 파일시스템 단위로 사용량과 여유 공간을 표시한다. `du -sh`는 지정한 파일이나 디렉터리의 실제 디스크 점유량을 요약한다.

루트 파일시스템의 사용률은 76%지만, **Splunk에서는 사용률과 함께 절대 가용 공간을 확인해야 한다.** `server.conf`의 `[diskUsage]` 스탠자에 있는 `minFreeSpace` 기본값은 5000MB(약 5GB)다. 검색 작업의 dispatch 디렉터리가 속한 파일시스템의 여유 공간이 임계치보다 낮으면 새 검색이 제한될 수 있으며, 인덱서의 인덱스 저장 경로가 속한 파일시스템에서 임계치에 도달하면 인덱싱이 중단될 수 있다.

Splunk가 설치되어 있고 `SPLUNK_HOME`이 `/opt/splunk`라면 다음과 같이 확인한다.

```bash
df -h /opt/splunk/var/run/splunk/dispatch
/opt/splunk/bin/splunk btool server list diskUsage --debug
```

`btool`은 디스크에 있는 설정 파일을 병합한 값과 출처를 보여준다. 실행 중인 Splunk가 변경된 설정을 이미 적용했는지는 별도로 확인해야 한다. 인덱스 저장 경로가 다른 파일시스템에 있다면 해당 경로도 점검한다.

`du` 예시에서 출력된 두 디렉터리의 점유량은 작다. 단, `/tmp/*`는 숨김 항목을 포함하지 않으며 `2>/dev/null`은 권한 오류 등 표준 오류를 숨긴다. 따라서 이 출력만으로 `/tmp` 전체 사용량이 작다고 단정할 수 없다. 전체를 확인하려면 적절한 권한으로 `du -sh /tmp`를 실행하고 오류도 확인한다.

</details>

### 1.3. 가용 메모리와 Swap 사용량 해석

**과제:** 전체 메모리와 사용 가능한 메모리, Swap 사용량을 확인하고 실제 메모리 부족 여부를 판단하는 방법을 설명한다.

<details class="lab-answer">
<summary>실행 결과 및 해설</summary>

```bash
$ free -h
               total        used        free      shared  buff/cache   available
Mem:           3.5Gi       2.0Gi       247Mi        26Mi       1.6Gi       1.6Gi
Swap:          2.0Gi       6.5Mi       2.0Gi
```

`free` 값이 247Mi로 적어 보이더라도 즉시 메모리 부족이라고 판단할 수는 없다. Linux는 남는 메모리를 디스크 캐시 등에 활용하며, 필요한 경우 회수 가능한 캐시를 회수한다.

`available`은 Swap을 사용하지 않고 새 애플리케이션에 제공할 수 있는 메모리의 추정치다. 예시에서는 약 1.6Gi가 남아 있고 Swap 사용량도 6.5Mi로 작아, 이 시점에 심각한 메모리 부족을 나타내는 뚜렷한 징후는 없다.

Swap 입출력이 지속되는지 추가로 확인한다.

```bash
vmstat 1 5
```

`si`는 Swap에서 메모리로 읽어 오는 양, `so`는 메모리에서 Swap으로 내보내는 양이다. 첫 번째 출력은 부팅 이후의 평균이므로 이후 행을 중심으로 지속적인 입출력이 발생하는지 확인한다. Swap에 데이터가 남아 있다는 사실만으로 현재 메모리 부족을 확정할 수 없다.

</details>

## 2. 프로세스 추적·모니터링·종료

**과제:** 테스트 프로세스를 백그라운드에서 실행한 후 PID, 실행 계정, 부모 PID를 확인한다. 실시간 시스템 상태를 모니터링하고 테스트 프로세스에 종료 신호를 보낸 뒤 종료 여부를 검증한다.

실제 Splunk 프로세스 대신 `sleep 600`을 사용한다.

<details class="lab-answer">
<summary>실행 결과 및 해설</summary>

```bash
# 테스트 프로세스 실행 및 PID 기록
sleep 600 &
test_pid=$!

# 프로세스 조회
ps -ef | grep '[s]leep'
ps -p "$test_pid" -o user,pid,ppid,args

# 확인한 테스트 프로세스에만 SIGTERM 전송
kill "$test_pid"

# 종료 대기 및 확인
wait "$test_pid"
ps -p "$test_pid" -o user,pid,ppid,args
```

프로세스 조회 결과 예시:

```text
splunk     33620   22001  0 09:52 pts/0    00:00:00 sleep 600
```

종료 후 해당 PID의 프로세스 정보가 표시되지 않으면 테스트 프로세스가 종료된 것이다. `wait`는 SIGTERM에 의한 종료 상태를 반환할 수 있다.

### 프로세스 조회 시 확인할 항목

`ps -ef | grep sleep`은 `grep sleep` 명령어 자체도 결과에 포함할 수 있다. `grep '[s]leep'`의 대괄호 패턴은 정규표현식에서 `sleep`과 일치하지만 grep의 명령행에 있는 `[s]leep` 자체와는 일치하지 않는다. 작은따옴표는 셸의 파일명 패턴 확장을 방지한다.

종료 전에는 실행 계정(`UID`), PID, 명령어(`CMD`)를 확인한다. 부모 프로세스 번호(`PPID`)를 따라가면 반복 생성되는 프로세스의 상위 실행 주체를 추적할 수 있다.

### top 실시간 모니터링

```bash
top
```

| 키 | 동작 |
| --- | --- |
| `P` | CPU 사용률 순으로 정렬 |
| `M` | 메모리 사용률 순으로 정렬 |
| `1` | 논리 CPU별 사용률 표시 전환 |
| `q` | 종료 |

`%Cpu(s)`의 `wa`(iowait)가 높다면 I/O 병목 가능성을 의심할 수 있다. 이 값만으로 디스크 장애를 확정할 수 없으므로 필요하면 `iostat -xz 1`(sysstat 패키지 필요) 등의 지표를 함께 조사한다.

### kill과 kill -9의 차이

기본 `kill PID`는 `SIGTERM`을 전송하여 프로세스에 종료를 요청한다. 프로세스는 이 신호를 처리하여 자원을 정리할 수 있지만 종료가 보장되지는 않는다. `kill -9 PID`는 `SIGKILL`을 보내 정리 절차 없이 강제로 종료한다.

실제 Splunk 서비스는 운영 절차에 맞추어 `$SPLUNK_HOME/bin/splunk stop`과 같은 정상 종료 방법을 우선 사용한다. 인덱서에 강제 종료를 적용하면 진행 중인 쓰기 작업과 데이터 처리에 영향을 줄 수 있으므로 최후의 수단으로만 고려한다.

</details>

## 3. 로그 파일 조회 및 파이프 필터링

**과제:** 샘플 로그의 처음과 마지막 3줄을 확인한다. 전체 로그에서 ERROR 메시지를 찾아 이동하고, WARN 또는 ERROR가 포함된 줄의 개수를 집계한다.

<details class="lab-answer">
<summary>실행 결과 및 해설</summary>

```bash
head -n 3 /tmp/linux_lab2/logs/splunkd.log
tail -n 3 /tmp/linux_lab2/logs/splunkd.log
less /tmp/linux_lab2/logs/splunkd.log
```

`less`에서 `/ERROR`를 입력하고 Enter를 누르면 오류 문자열을 찾을 수 있다. `n`으로 다음 일치 위치로 이동하고 `q`로 종료한다.

### 트러블슈팅: grep "ERROR|WARN"이 0을 반환한 이유

처음에는 옵션 없이 실행하여 예상과 달리 0이 출력되었다.

```bash
$ grep "ERROR|WARN" /tmp/linux_lab2/logs/splunkd.log | wc -l
0
```

기본 `grep`은 기본 정규표현식(BRE) 모드에서 이스케이프하지 않은 `|`를 일반 문자로 취급한다. 로그에 `ERROR|WARN`이라는 문자열이 없기 때문에 일치하는 줄이 없다.

`-E` 옵션으로 확장 정규표현식(ERE)을 사용하면 `|`를 OR 연산자로 해석할 수 있다.

```bash
$ grep -E 'ERROR|WARN' /tmp/linux_lab2/logs/splunkd.log
2026-12-16 09:01:10 WARN  TcpOutputProc - Queue is 80% full
2026-12-16 09:01:22 ERROR IndexProcessor - Disk space low on /var
2026-12-16 09:02:35 WARN  AuthManager - Failed login for user=guest
2026-12-16 09:03:11 ERROR TcpOutputProc - Connection refused to indexer-01:9997
2026-12-16 09:04:05 ERROR IndexProcessor - Cannot write hot bucket

$ grep -E 'ERROR|WARN' /tmp/linux_lab2/logs/splunkd.log | wc -l
5

$ grep -Ec 'ERROR|WARN' /tmp/linux_lab2/logs/splunkd.log
5
```

GNU grep에서는 BRE 패턴 `'ERROR\|WARN'` 또는 복수의 `-e` 옵션을 사용하는 방법도 있다. 위 결과는 문자열을 포함하는 **줄의 수**이며 한 줄에 여러 번 나타나는 문자열의 총 개수는 아니다.

### 실시간 로그 모니터링

```bash
tail -f /tmp/linux_lab2/logs/splunkd.log
```

실제 운영 서버에서 로그 회전까지 고려하여 Splunk 오류와 경고를 모니터링하려면 다음과 같이 실행할 수 있다.

```bash
tail -F /opt/splunk/var/log/splunk/splunkd.log | grep --line-buffered -E 'ERROR|WARN'
```

`tail -F`는 파일 이름을 기준으로 다시 열기를 시도하며, `--line-buffered`는 grep의 출력을 줄 단위로 버퍼링한다. `Ctrl+C`로 종료한다. 문자열 필터이므로 다른 필드에 포함된 WARN이나 ERROR도 일치할 수 있다.

</details>

## 4. find 경로 지정 및 OR 조건 설정 파일 검색

**과제:** `/tmp/linux_lab2/apps` 아래에서 파일명이 `inputs.conf` 또는 `props.conf`인 일반 파일만 검색한다. 탐색 경로를 생략하면 어떤 차이가 발생하는지도 확인한다.

<details class="lab-answer">
<summary>실행 결과 및 해설</summary>

### 트러블슈팅: find 뒤에 경로를 빠뜨렸을 때의 동작

홈 디렉터리에서 탐색 경로를 생략한 경우의 예시다. 다른 실습 폴더가 있을 때 다음과 같이 의도하지 않은 파일이 검색될 수 있다.

```bash
$ find -type f \( -name "inputs.conf" -o -name "props.conf" \)
./other_lab/original/inputs.conf
./other_lab/original/props.conf
```

GNU `find`에서 시작 경로를 생략하면 현재 작업 디렉터리(`.`)를 탐색한다. 따라서 `pwd`로 현재 위치를 확인하거나 검색 시작 경로를 명시해야 한다.

```bash
$ find /tmp/linux_lab2/apps -type f \( -name "inputs.conf" -o -name "props.conf" \)
/tmp/linux_lab2/apps/app_a/local/inputs.conf
/tmp/linux_lab2/apps/app_a/local/props.conf
/tmp/linux_lab2/apps/app_b/local/inputs.conf
```

위 세 파일이 검색되어야 하며 출력 순서는 환경에 따라 달라질 수 있다.

`-type f`는 일반 파일, `-name`은 파일명 조건, `-o`는 OR 연산자를 의미한다. AND(생략 가능한 `-a`)의 우선순위가 OR보다 높으므로 두 이름 조건을 `\( ... \)`로 묶어야 `-type f`가 양쪽에 적용된다. 괄호를 셸이 해석하지 않도록 백슬래시로 이스케이프하고 각 인수를 공백으로 구분한다.

</details>

## 실습 정리

이번 실습에서 중요한 점은 명령어의 출력값과 기본 동작을 이해하고, 이를 Splunk의 운영 조건과 함께 해석하는 것이다. 장애 점검 시 단일 지표에 의존하지 않고 대상 경로와 프로세스를 정확히 식별한 후 여러 지표를 비교하는 습관이 필요하다.

## 참고 자료

- [Splunk Enterprise 10.6 — server.conf](https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/server.conf)
- [Splunk Enterprise — Set limits on disk usage](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/9.0/indexing-overview/manage-index-storage/set-limits-on-disk-usage)
- [Linux manual — proc_loadavg(5)](https://man7.org/linux/man-pages/man5/proc_loadavg.5.html)
- [Linux manual — free(1)](https://man7.org/linux/man-pages/man1/free.1.html)
- [Linux manual — vmstat(8)](https://man7.org/linux/man-pages/man8/vmstat.8.html)
- [GNU grep manual](https://www.gnu.org/software/grep/manual/html_node/index.html)
- [GNU findutils manual](https://www.gnu.org/software/findutils/manual/html_mono/find.html)
