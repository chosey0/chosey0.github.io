---
title: "File Monitor를 이용한 로그 수집"
description: "monitor 스탠자의 경로와 필터 설정, fishbucket의 파일 추적 및 로그 로테이션 원리, 예제 로그 생성부터 inputs.conf 적용과 SPL 검증까지 정리한다."
category: 00-splunk-learning
publishedAt: "2026-12-17T16:54:00+09:00"
chapter: 3
section: 3
tags: [Splunk, DataIngestion, FileMonitor, inputs_conf, Fishbucket, LogRotation, UniversalForwarder]
draft: false
---

## 개요

File Monitor는 서버의 로그 파일을 지속적으로 읽어 Splunk에 전달하는 대표적인 입력 방식이다. 원본 파일을 보존하고 읽은 위치를 추적할 수 있어 네트워크 장애와 서비스 재시작에 대응하기 쉽다. 다만 파일 삭제, 로테이션 및 체크포인트 충돌에 따라 수집 누락이나 중복이 발생할 수 있다.

이 글에서는 Splunk Enterprise 및 Universal Forwarder 10.6의 설정 명세를 기준으로 파일 입력 경로, 필터링, fishbucket, 로그 로테이션 및 검증 절차를 설명한다. 로그와 호스트명, 경로는 학습용 가상 예시이며 Linux 실습 환경을 가정한다.

---

## 1. File Monitor와 입력 설정

File Monitor는 수집 노드의 TailingProcessor가 지정된 파일을 탐색하고 읽는 방식이다. UF, HF 및 Splunk Enterprise에서 사용할 수 있다. 일반적으로 관리되는 App의 local/inputs.conf에 모니터 입력을 정의한다.

![File Monitor의 파일 탐색, 필터링, 체크포인트 및 전송 흐름](/images/splunk/ch03-3-3-file-monitor-fig01.svg)

*그림 1. 전체 경로 필터와 파일 수정 시각을 검사하고 체크포인트를 조회한 뒤 새로운 데이터를 수집하는 개념도. 실제 내부 검사 순서를 고정적으로 나타낸 것은 아니다.*

### 1.1. 파일과 디렉터리 경로 지정

| 모니터 경로 | 수집 범위 |
| :--- | :--- |
| `[monitor:///var/log/nginx/access.log]` | 지정 파일 |
| `[monitor:///var/log/app]` | 디렉터리와 하위 디렉터리의 파일 |
| `[monitor:///var/log/app/*/error.log]` | 한 경로 구간 아래의 error.log |
| `[monitor:///var/log/app/.../error.log]` | 여러 깊이의 하위 경로에 있는 error.log |

`*`는 경로 구분자를 넘지 않는 와일드카드이고 `...`는 여러 디렉터리 깊이에 걸쳐 탐색한다. 디렉터리 입력은 기본적으로 재귀적으로 탐색한다. 경로의 와일드카드는 PCRE 정규표현식과 구분하며, 와일드카드로 생성된 암묵적 허용 조건과 명시적 whitelist의 관계도 확인한다. Windows에서는 해당 운영체제에 맞는 경로를 사용한다.

> **Batch 입력 주의:** `[batch://...]`와 `move_policy = sinkhole`는 파일을 일회성으로 읽은 뒤 원본을 삭제하는 입력이다. 일반 운영 로그에는 원본을 보존하는 `[monitor://...]`를 사용한다. Batch는 별도의 폐기 가능한 실습 파일과 검증된 운영 절차에서만 사용한다.

### 1.2. inputs.conf 핵심 속성

| 속성 | 역할 | 예시 |
| :--- | :--- | :--- |
| `disabled` | 입력 활성화 여부 | `false` |
| `index` | 대상 인덱스 | `web_idx` |
| `sourcetype` | 데이터 형식과 파싱 규칙 연결 | `demo:web:access` |
| `whitelist` | 경로 허용 정규표현식 | `\.log$` |
| `blacklist` | 경로 제외 정규표현식 | `\.(gz\|zip\|bak)$` |
| `recursive` | 하위 디렉터리 탐색 | `true` |
| `ignoreOlderThan` | 파일 수정 시각 기준 제외 | `7d` |
| `host` | 입력 이벤트의 호스트 지정 | `web-01.example.com` |
| `host_segment` | 경로 세그먼트에서 host 추출 | `4` |
| `host_regex` | 경로 캡처 그룹에서 host 추출 | `/logs/([^/]+)/` |

일반 Monitor 입력에서 별도 인덱스 기본값을 지정하지 않으면 main으로 들어갈 수 있다. 명시적으로 대상 인덱스를 지정하고 수신 노드에 해당 인덱스를 준비한다. host를 경로에서 추출할 때에는 실제 경로와 세그먼트 번호를 확인한다.

`ignoreOlderThan`은 이벤트의 타임스탬프가 아니라 파일의 수정 시각(mtime)에 적용된다. 제외 목록에 들어간 파일은 나중에 수정되어도 재시작 또는 입력 재구성 전까지 다시 확인하지 않을 수 있다. 오래된 파일에 간헐적으로 로그가 추가되는 환경에서는 누락 위험을 검토한다.

### 1.3. 전체 경로 필터링

whitelist와 blacklist는 파일 경로에 대한 정규표현식 조건이다. 예를 들어 `^access\.log$`는 전체 절대 경로와 일치하지 않는다. 파일명 경계를 지정하려면 다음처럼 작성할 수 있다.

```ini
whitelist = (?:^|/)access\.log$
blacklist = \.(gz|bak|tmp)$
```

두 조건에 모두 일치할 경우 제외 조건이 우선한다. 동일 스탠자에 여러 blacklist 줄을 반복하는 대신 하나의 정규표현식에 필요한 조건을 결합한다.

| 가상 후보 파일 | 결과 |
| :--- | :--- |
| `/var/log/demo_web/access.log` | 허용 (최근 수정) |
| `/var/log/demo_web/access.log.1.gz` | 제외 (압축 파일) |
| `/var/log/demo_web/error.log` | 제외 (허용 조건 불일치) |
| `/var/log/demo_web/archive/access.log` | 제외 (mtime 7일 초과 가정) |

마지막 예시의 파일명은 허용 조건과 일치하므로 `ignoreOlderThan`의 효과를 구별할 수 있다. 위 설정은 현재 access.log만 허용한다. 회전된 비압축 파일까지 추적할 필요가 있다면 `(?:^|/)access\.log(?:\.\d+)?$` 같은 조건을 검토하고 실제 로테이션 방식으로 검증한다.

---

## 2. fishbucket과 로그 로테이션

![fishbucket 체크포인트, 파일 이름 변경 및 CRC 충돌 해결 원리](/images/splunk/ch03-3-3-file-monitor-fig02.svg)

*그림 2. 초기 CRC와 읽기 위치를 이용한 파일 추적 예시. 같은 헤더를 가진 파일은 독립적인 추적에 실패할 수 있으므로 설정 변경의 재수집 위험도 확인해야 한다.*

### 2.1. 파일 추적 정보

fishbucket은 파일 입력의 체크포인트를 관리하는 로컬 추적 데이터베이스다. 일반적인 위치는 `$SPLUNK_DB/fishbucket/splunk_private_db/`이며 UF 기본 설치 환경에서는 `$SPLUNK_HOME/var/lib/splunk/fishbucket/splunk_private_db/`에 해당한다.

| 정보 | 의미 |
| :--- | :--- |
| `initCRC` | 기본 첫 256바이트 내용으로 계산하는 파일 식별 지문 |
| `seekAddress` (seekPtr) | 읽은 위치를 나타내는 바이트 오프셋 |
| `seekCRC` | 저장된 읽기 위치 부근의 내용 확인용 지문 |

Splunk는 이전에 본 초기 CRC와 해당 위치의 내용 및 파일 크기를 비교한다. 동일 파일에 내용이 추가된 경우 저장된 읽기 위치부터 읽기를 이어갈 수 있다. 초기 CRC가 다르면 새 파일로 처리할 수 있다. 초기 CRC가 같아도 위치의 CRC가 다르면 기존 내용이 수정되었거나 헤더가 동일한 별개 파일일 수 있으므로 무조건 처음부터 다시 읽는다고 판단할 수 없다.

fishbucket은 입력의 읽기 상태를 관리한다. Indexer에 데이터가 모두 저장되었음을 증명하는 전송 ACK와는 구분한다.

### 2.2. 파일 이름 변경과 로테이션

다음은 일반적인 rename/create 로테이션의 개념적 사례다.

1. `access.log`의 84,200바이트까지 읽은 상태에서 체크포인트가 저장된다.
2. 기존 파일이 `access.log.1`으로 이름이 변경된다. 같은 초기 CRC와 일치하는 읽기 위치가 확인되면 이미 읽은 데이터를 다시 읽지 않는다.
3. 새 `access.log`에 서로 다른 내용이 기록된다. 새 지문으로 식별되면 처음부터 수집한다.

이 사례는 해당 파일들이 입력의 탐색 범위에 있고 체크포인트가 유지되며 신규 파일의 초기 CRC가 다른 경우를 전제로 한다. 미처 읽지 못한 파일의 즉시 압축·삭제, copytruncate 방식의 복사와 잘라내기 사이에 발생한 쓰기, 너무 짧은 원본 보존 기간 등은 누락이나 중복을 유발할 수 있다.

파일 로테이션 및 재시작 시험에는 파일 생성·이름 변경·추가 기록을 포함하고, 원천 이벤트의 고유 ID를 이용해 수집 수량과 중복을 확인한다.

### 2.3. 동일 헤더로 인한 CRC 충돌

날짜별로 생성되는 두 파일의 앞 300바이트에 같은 배너나 CSV 헤더가 있으면 기본 CRC 계산 범위인 256바이트가 동일하다. 두 파일의 독립적인 읽기 이력을 구분하기 어려워지고 누락 또는 예상하지 못한 재수집이 발생할 수 있다.

| 설정 | 적합한 조건 | 주의사항 |
| :--- | :--- | :--- |
| `initCrcLength = 1024` | 고정 헤더 이후에 서로 다른 내용 존재 | 파일 길이 및 기존 체크포인트 영향 확인 |
| `crcSalt = <SOURCE>` | 파일 경로가 고유하고 이름이 변경되지 않는 입력 | 이름·경로가 변경되면 같은 내용도 다시 읽을 수 있음 |

`initCrcLength`의 기본값은 256이며 허용 범위는 256부터 1,048,576바이트까지다. 값이 커지면 파일 식별에 필요한 초기 데이터 양이 늘어나므로 작은 파일의 수집이 지연되거나 누락될 수 있다. 기존 입력의 값을 변경하면 지문이 바뀌어 이미 수집한 파일을 재수집할 위험도 있다.

`crcSalt = <SOURCE>`는 전체 파일 경로를 지문 계산에 포함한다. 이름이 변경되는 로테이션 파일에는 일반적으로 사용하지 않는다. 파일명만 고유하더라도 다른 위치로 복사되어 다시 감시되거나 같은 경로가 재사용되는 경우를 고려해야 한다.

> **운영 주의:** CRC 관련 설정 변경이나 fishbucket 초기화는 재수집 및 라이선스 사용량 증가로 이어질 수 있다. 체크포인트를 임의로 삭제하거나 btprobe의 reset 옵션을 일상적인 복구 명령으로 사용하지 않는다.

---

## 3. 실습: 웹 접근 로그 수집

### 3.1. 준비 조건 및 예제 로그

기존 운영 로그와 분리된 Linux 실습 서버에서 진행한다. UF는 splunk 계정으로 실행되며 Indexer의 수신 및 UF의 outputs.conf 전송 설정이 정상이라고 가정한다. Indexer에 web_idx를 생성하고 검색 사용자에게 해당 인덱스의 검색 권한을 부여한다. 이미 다른 입력이 실습 경로를 감시하고 있지 않은지도 확인한다.

다음은 가상의 로그 형식이다.

```text
203.0.113.14 - - [17/Dec/2026:14:20:01 +0900] "GET /api/v1/products HTTP/1.1" 200 1842 0.034
203.0.113.29 - - [17/Dec/2026:14:20:04 +0900] "POST /api/v1/checkout HTTP/1.1" 503 412 1.842
198.51.100.77 - - [17/Dec/2026:14:20:09 +0900] "GET /healthz HTTP/1.1" 200 15 0.002
```

실습 시에는 현재 시각으로 로그를 생성한다. 다음 명령은 지정 디렉터리가 이미 존재하면 중단하도록 구성했으며, 기존 파일을 덮어쓰지 않는다. Linux GNU date와 ACL 도구가 설치된 환경을 가정한다.

```bash
(
  set -eu
  set -o noclobber
  sudo mkdir -m 0750 /var/log/demo_web
  sudo chown "$(id -u):$(id -g)" /var/log/demo_web
  umask 027
  ts=$(LC_ALL=C date '+%d/%b/%Y:%H:%M:%S %z')
  printf '%s\n' \
    "203.0.113.14 - - [$ts] \"GET /api/v1/products HTTP/1.1\" 200 1842 0.034" \
    "203.0.113.29 - - [$ts] \"POST /api/v1/checkout HTTP/1.1\" 503 412 1.842" \
    "198.51.100.77 - - [$ts] \"GET /healthz HTTP/1.1\" 200 15 0.002" \
    > /var/log/demo_web/access.log
  sudo setfacl -m u:splunk:rx /var/log/demo_web
  sudo setfacl -m u:splunk:r /var/log/demo_web/access.log
)
```

실습 로그는 총 3행이다. 다음 명령으로 크기와 서비스 계정의 접근 가능 여부를 확인한다.

```bash
wc -l -c /var/log/demo_web/access.log
namei -l /var/log/demo_web/access.log
sudo -u splunk head -n 3 /var/log/demo_web/access.log
```

디렉터리의 탐색에는 실행 권한(x), 파일의 읽기에는 읽기 권한(r)이 필요하다. 디렉터리 목록 탐색에는 읽기 권한도 필요하다. 상위 디렉터리까지 접근 가능한지 점검한다. 운영에서는 로그 작성 프로세스의 권한과 보안 정책에 맞추어 그룹 또는 ACL을 사용하고, 새로 생성되는 로테이션 파일에도 읽기 권한이 유지되도록 설계한다.

### 3.2. UF 입력 설정

UF의 `$SPLUNK_HOME/etc/apps/demo_web_inputs/local/inputs.conf`에 다음 스탠자를 작성한다. 기존 App을 수정하는 경우에는 변경 전 백업과 배포 관리 정책을 확인한다.

```ini
[monitor:///var/log/demo_web]
disabled = false
index = web_idx
host = web-01.example.com
sourcetype = demo:web:access
whitelist = (?:^|/)access\.log$
blacklist = \.(gz|bak|tmp)$
ignoreOlderThan = 7d
```

실습 파일에는 긴 고정 헤더가 없으므로 `initCrcLength`는 기본값을 유지한다. 위 3행은 256바이트를 넘지만 512바이트보다 작으므로 원고의 512 설정을 그대로 사용하면 파일 식별에 필요한 데이터가 부족할 수 있다.

운영 환경에서는 Deployment Server에서 App을 관리하는 경우 배포 원본에서 수정하고 서버 클래스와 재시작 정책을 확인한다.

### 3.3. 첫 파싱 노드의 props.conf

일반 UF는 비파싱 Cooked 데이터를 보내므로 줄바꿈과 시간 설정은 첫 파싱 HF 또는 Indexer에 적용한다. 이 실습에서는 UF가 Indexer에 직접 전달한다는 전제하에 Indexer App의 local/props.conf에 다음을 구성한다.

```ini
[demo:web:access]
SHOULD_LINEMERGE = false
LINE_BREAKER = ([\r\n]+)
TIME_PREFIX = \[
TIME_FORMAT = %d/%b/%Y:%H:%M:%S %z
MAX_TIMESTAMP_LOOKAHEAD = 26
```

시간대 오프셋이 로그에 포함되어 있다. `TIME_PREFIX`는 타임스탬프 직전 여는 대괄호를 찾고 `TIME_FORMAT`은 뒤따르는 날짜와 시간 형식을 해석한다. 클러스터에서는 CM의 manager-apps를 통해 공용 설정을 배포한다.

### 3.4. 설정 확인 및 적용

설정 명세와 병합 결과를 확인한다. 수신 측의 파싱 설정을 먼저 적용한 다음 UF 입력을 활성화하는 순서로 진행한다.

```bash
# Indexer (첫 파싱 노드)
sudo -u splunk /opt/splunk/bin/splunk btool props list 'demo:web:access' --debug
```

```bash
# UF
sudo -u splunk /opt/splunkforwarder/bin/splunk btool inputs list 'monitor:///var/log/demo_web' --debug
sudo -u splunk /opt/splunkforwarder/bin/splunk btool check
systemctl list-unit-files | grep -i splunk
```

실제 서비스 이름과 관리 방식을 확인한 후 승인된 점검 시간에 재시작한다. 다음은 systemd 유닛 이름이 SplunkForwarder인 경우의 예시다.

```bash
sudo systemctl restart SplunkForwarder
sudo -u splunk /opt/splunkforwarder/bin/splunk list monitor
sudo -u splunk /opt/splunkforwarder/bin/splunk list inputstatus
sudo -u splunk /opt/splunkforwarder/bin/splunk list forward-server
```

CLI 관리 명령에는 Splunk 인증이 필요할 수 있다. btool은 디스크에 저장된 병합 설정을 보여 주며 실제 데이터 수신 성공을 확인하는 도구는 아니다.

### 3.5. SPL 검증

생성 직후 15분 이내에 Search Head에서 검색한다. 시간이 지난 뒤 실습을 검증할 경우 시간 범위를 넓힌다.

```spl
| tstats count latest(_time) AS last_event
  where index=web_idx sourcetype="demo:web:access"
  host="web-01.example.com" earliest=-15m latest=now
  by host source sourcetype
| eval last_event=strftime(last_event, "%Y-%m-%d %H:%M:%S %z")
```

```spl
index=web_idx sourcetype="demo:web:access" host="web-01.example.com" earliest=-15m latest=now
| eval event_time=strftime(_time, "%Y-%m-%d %H:%M:%S %z"),
       index_time=strftime(_indextime, "%Y-%m-%d %H:%M:%S %z"),
       latency_sec=_indextime-_time
| table event_time index_time latency_sec host source sourcetype _raw
```

실습 파일을 한 번만 적재했다면 기대 결과는 3건이며 source는 /var/log/demo_web/access.log다. 각 행이 개별 이벤트로 구분되고 로그의 시간대가 올바르게 해석되어야 한다. latency_sec는 이벤트 발생 시각과 인덱싱 시각의 차이다. 최초 파일 적재, 큐 대기 및 시계 오차도 영향을 주므로 항상 수 초의 양수라는 기준으로 정상 여부를 판정하지 않는다.

이벤트 시각 오류 또는 지연된 과거 로그를 조사할 때는 이벤트 시간 범위를 충분히 넓히고 인덱싱 시간도 제한한다.

```spl
index=web_idx sourcetype="demo:web:access" earliest=0 latest=now
    _index_earliest=-15m _index_latest=now
| stats count max(_indextime) AS last_ingest by host source
```

위 검색의 3건은 기대값이며 실제 Splunk에서 실행하여 얻은 결과는 아니다.

---

## 4. 장애 점검

수집 실패 시 파일 접근 권한, 입력 설정, 파일 체크포인트, 전송 연결, 수신 인덱스, 검색 시간 및 권한의 순서로 확인한다.

```bash
grep -Ei 'TailingProcessor|WatchedFile|FileInputTracker|CRC|permission' \
  /opt/splunkforwarder/var/log/splunk/splunkd.log | tail -n 40
sudo -u splunk /opt/splunkforwarder/bin/splunk list inputstatus
```

| 증상 | 조사할 항목 |
| :--- | :--- |
| Permission denied | 서비스 계정의 파일·상위 경로 접근 권한 |
| seekptr checksum 관련 경고 | 동일 헤더, 로테이션, 파일 크기·내용 변경 |
| 입력 목록에 파일이 없음 | 경로, recursive, whitelist, blacklist, mtime |
| 바이너리 파일로 분류 | 실제 파일 형식, 인코딩, 입력 노드의 NO_BINARY_CHECK |
| 입력 정상이나 검색 결과 없음 | outputs.conf 연결, 인덱스 존재 및 권한, 시간 범위 |

NO_BINARY_CHECK는 입력 시점의 설정이므로 필요한 경우 실제 파일을 읽는 UF의 props.conf에서 해당 소스 범위로 검토한다. 바이너리 파일을 텍스트 로그처럼 강제로 적재하기 전에 실제 형식을 확인한다.

fishbucket 자체에 문제가 의심될 경우에는 Splunk Support 문서의 진단 절차에 따라 체크포인트를 확인한다. 리셋은 기존 데이터를 다시 수집할 수 있으므로 별도 변경 계획 없이 실행하지 않는다.

---

## 핵심 내용 정리

File Monitor의 안정성은 파일 경로와 권한, 적합한 필터, 체크포인트 및 원본 보존 기간에서 시작된다. 파일 로테이션은 초기 CRC와 읽기 위치를 통해 추적하지만 동일 헤더나 파일 변경의 영향을 받는다. 입력 설정은 수집 노드에, 일반 파싱 설정은 첫 파싱 노드에 배치하고 SPL로 실제 유입 수량과 시간을 확인한다.

다음 절에서는 Scripted Input을 이용하여 파일로 남지 않는 OS 상태와 명령어 출력을 수집하는 방법을 살펴본다.

**관련 글:** [Splunk 데이터 수집 방식의 종류](/posts/00-splunk-learning/ch03-3-1-data-ingestion-methods/) · [Forwarder와 데이터 전송 원리](/posts/00-splunk-learning/ch03-3-2-forwarder-data-transmission/)

## 참고 자료

- [inputs.conf — Splunk Enterprise 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/inputs.conf)
- [How the Splunk platform handles log file rotation — 10.4](https://help.splunk.com/en/splunk-enterprise/get-started/get-data-in/10.4/get-data-from-files-and-directories/how-the-splunk-platform-handles-log-file-rotation)
- [Specify input paths with wildcards — 9.4](https://help.splunk.com/en/splunk-enterprise/get-started/get-data-in/9.4/get-data-from-files-and-directories/specify-input-paths-with-wildcards)
- [Include or exclude specific incoming data — 10.0](https://help.splunk.com/en/splunk-enterprise/get-started/get-data-in/10.0/get-data-from-files-and-directories/include-or-exclude-specific-incoming-data)
- [Administrative CLI commands — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/administer-splunk-enterprise-with-the-command-line-interface-cli/administrative-cli-commands)
- [Troubleshoot the input process — 9.2](https://help.splunk.com/en/splunk-enterprise/get-started/get-data-in/9.2/improve-the-data-input-process/troubleshoot-the-input-process)
- [Command line tools for use with Support — 10.6](https://help.splunk.com/en/data-management/monitor-data-onboarding/troubleshoot-splunk-enterprise/10.6/contact-splunk-support/command-line-tools-for-use-with-support)
