---
title: "[Linux] Splunk 엔지니어를 위한 실무 기초"
description: "Linux 서버에서 디스크 공간, 경로, 백업, find, 권한, Cron 및 vi 편집기를 다룰 때 자주 발생하는 실수와 검증 방법을 정리한다."
category: 01-it-fundamentals
publishedAt: "2026-12-15T04:57:01Z"
tags: [Linux, vi, find, chmod, Cron, 인프라기초]
---

## 개요

Linux 서버에서 설정 파일을 조회·백업·편집하고 시스템 상태를 점검할 때는 명령어 문법과 함께 **실무에서 장애나 실수로 이어지기 쉬운 함정**을 정확히 이해해야 한다. 경로 확인, 백업, 검색, 권한 복구, Cron, `vi` 편집기에서 자주 실수하는 포인트를 정리한다.

예제는 GNU/Linux와 Vim(또는 Vim 기반 `vi`) 환경을 기준으로 작성했다. 경로와 계정명은 설명을 위한 예시다.

---

## 1. /var 디렉터리와 디스크 풀(100%) 장애

`/var`(variable)는 `/var/log`, `/var/spool`, `/var/cache`, `/var/lib` 등 시스템 운영 중 크기가 변하는 데이터가 저장되는 디렉터리다.

`/var`가 위치한 파일 시스템의 사용 가능 공간이 고갈되면 다음과 같은 장애가 연쇄적으로 발생할 수 있다.

1. **OS·서비스 로그 기록 실패:** `/var/log`에 새로운 로그를 기록하지 못해 장애 추적이 어려워지고, `/var/spool`에 쓰기가 필요한 작업도 실패할 수 있다.
2. **로그 수집 영향:** Splunk Forwarder가 모니터링하는 파일에 새 로그가 기록되지 않으면 해당 로그의 수집량이 줄거나 중단된다. 기존 데이터의 전달이나 다른 입력까지 반드시 중단되는 것은 아니다.
3. **애플리케이션 작업 중단:** Splunk의 인덱스 저장 경로나 검색 작업 경로(`dispatch`)가 공간 부족의 영향을 받으면 `server.conf`의 `minFreeSpace` 기준에 따라 인덱싱 또는 신규 검색 실행이 제한될 수 있다.

```bash
df -h              # 파일 시스템별 디스크 사용률 확인
du -sh /var/*      # /var 하위 항목별 용량 점유 확인

# Splunk 검색 작업 경로가 속한 파일 시스템 확인
df -h /opt/splunk/var/run/splunk/dispatch
```

`df`는 파일 시스템의 사용량을, `du`는 접근 가능한 파일과 디렉터리의 사용량을 보여준다. `/var`가 별도 파티션인지도 확인한다. 공간이 부족할 때는 필요한 로그의 보존 정책과 서비스 동작을 먼저 확인한다.

---

## 2. 경로 확인과 백업 시 주의사항 (pwd -P, ll -a, cp -rp)

### 2.1. 심볼릭 링크 실제 경로와 숨김 파일 확인

버전 관리를 위해 심볼릭 링크(`/opt/splunk/current → /opt/splunk_9.2`)를 사용하는 서버에서는 `pwd`만 보면 실제 대상 버전을 착각하기 쉽다. 설정 변경 전 `pwd -P`로 실제 물리 경로를 확인하고, `ll -a`로 숨김 파일과 소유자·권한을 함께 점검한다.

```bash
pwd      # 논리 경로: /opt/splunk/current/...
pwd -P   # 물리 경로: /opt/splunk_9.2/...
ll -a    # 숨김 파일(.hidden_env 등) 포함 상세 조회
```

`ll`은 일반적으로 `ls -l`의 별칭(alias)이다. 별칭이 없는 환경에서는 `ls -la`를 사용한다.

### 2.2. cp -r 경로 중첩 함정과 cp -rp

- **경로 중첩 주의:** 이미 존재하는 디렉터리(`/backup/my_app`)를 대상으로 `cp -r /opt/splunk/etc/apps/my_app /backup/my_app`을 실행하면 `/backup/my_app/my_app/...` 형태로 하위 디렉터리가 중첩된다. 해당 하위 경로가 이미 있다면 파일이 병합되거나 덮어써질 수도 있다.
- **속성 유지 백업:** `-p` 옵션을 결합한 `cp -rp`는 원본의 권한, 소유자·그룹, 접근 및 수정 시간을 가능한 범위에서 보존한다. 소유권 보존에는 적절한 권한이 필요하며, 링크 관계와 확장 속성까지 보존하려면 GNU `cp -a`를 고려한다.

```bash
# 대상 경로가 아직 존재하지 않는지 확인한 뒤 실행
cp -rp /opt/splunk/etc/apps/my_app /backup/my_app_clean
ls -la /backup/my_app_clean
```

`/backup`은 이미 존재하고 쓸 수 있는 디렉터리라고 가정한다. 백업은 원본과 대상 경로, 숨김 파일, 권한, 소유자를 확인해야 완료된 것으로 판단할 수 있다.

---

## 3. find 실무 옵션 (-mtime, -o 괄호 그룹화)

```bash
# 마지막 수정 후 8일(24시간 × 8) 이상 지난 .conf 일반 파일 검색
find /opt/splunk/etc -type f -name "*.conf" -mtime +7

# inputs.conf 또는 props.conf인 일반 파일 검색
find /opt/splunk/etc/apps -type f \( -name "inputs.conf" -o -name "props.conf" \)
```

- **`-mtime`의 기준:** GNU `find`는 경과 시간을 24시간 단위로 계산하고 소수점을 버린다. 따라서 `-mtime +7`은 8일 이상, `-mtime 7`은 7일 이상 8일 미만, `-mtime -7`은 7일 미만을 의미한다.
- **와일드카드:** `"*.conf"`는 셸에서 먼저 확장되지 않도록 따옴표로 감싼다.
- **`-o` 사용 시 괄호 그룹화:** 기본 연산자인 AND가 OR(`-o`)보다 우선한다. 두 번째 명령에서 괄호를 생략하면 `(-type f AND inputs.conf) OR props.conf`로 해석되어 `props.conf` 이름의 디렉터리까지 검색될 수 있다.
- **구문 주의:** 셸이 괄호를 해석하지 않도록 `\(`, `\)`로 이스케이프하거나 따옴표로 감싼다. 괄호와 내부 조건은 공백으로 구분된 별도 인자여야 한다.

---

## 4. 디렉터리 x 권한 함정과 복구 (chmod, chown -R)

파일에서 `x`는 실행 권한이지만, **디렉터리에서 `x`는 진입·통과(Traverse) 권한**이다.

실수로 `chmod -R 644 /path/to/dir`을 실행하면 하위 디렉터리의 `x` 권한까지 제거되어 해당 권한에 의존하는 일반 사용자는 `cd` 진입이나 파일 접근에 실패한다(`Permission denied`). 반대로 `chmod -R 755`로 일괄 복구하면 일반 설정 파일에 불필요한 실행 권한이 붙게 된다.

다음 예시는 모든 디렉터리가 755, 모든 일반 파일이 644이고 소유자가 `splunk:splunk`인 실습용 설정 디렉터리를 가정한다.

```bash
# 디렉터리와 일반 파일을 구분해 권한 복구
find /path/to/dir -type d -exec chmod 755 {} +
find /path/to/dir -type f -exec chmod 644 {} +

# 소유자·그룹 복구 후 확인
chown -R splunk:splunk /path/to/dir
ls -laR /path/to/dir
```

운영 환경에서는 백업이나 정상 서버의 기존 권한을 확인해 파일별로 복구해야 한다. 실행 스크립트와 개인 키 등은 서로 다른 권한이 필요하므로 위 명령을 Splunk 설치 경로 전체에 일괄 실행하면 안 된다. 필요 권한을 가진 계정에서 대상 범위를 확인한 뒤 실행한다.

---

## 5. Cron 표현식: 정각 실행 시 첫 번째 필드 * 주의

> **목표:** 매주 월요일부터 금요일까지, 오전 9시부터 오후 6시 사이 2시간 간격 정각(09:00, 11:00, 13:00, 15:00, 17:00)마다 스크립트 실행

```cron
# 잘못된 작성: 해당 시간대의 매 분마다 실행 (09:00, 09:01, ..., 09:59)
* 9-18/2 * * 1-5 /opt/scripts/check_splunk.sh

# 올바른 작성: 첫 번째 필드(분)를 0으로 고정
0 9-18/2 * * 1-5 /opt/scripts/check_splunk.sh
```

`9-18/2`는 9시부터 시작해 2시간씩 건너뛰므로 9, 11, 13, 15, 17시가 선택된다. 첫 번째 필드가 `*`이면 각 시간대에 60번, 하루 300번 실행된다. `0`으로 지정하면 하루 5번만 실행된다.

위 예시는 사용자 crontab 기준이다. 시스템 crontab은 명령어 앞에 실행 계정 필드가 추가될 수 있다. 예약 시간은 Cron이 사용하는 시간대를 기준으로 해석한다.

---

## 6. vi 편집기 설정 파일 관리 핵심 공식

### 6.1. 여러 줄 복사·삭제

- **숫자 + 두 번 누르기:** `3yy`(현재 줄 포함 3줄 복사) → 붙여넣을 위치 바로 위 줄에서 `p`, `3dd`(3줄 삭제).
- 줄 수를 세기 번거로울 때는 `V`(행 선택 모드)로 `j`/ `k`를 사용해 눈으로 선택한 뒤 `y`(복사) 또는 `d`(삭제)를 누르면 실수를 줄일 수 있다.

### 6.2. Ctrl + v 블록 주석 추가 vs 해제

Vim의 `Ctrl + v` 블록 선택 모드에서 대문자 `I`는 선택한 각 줄의 같은 열 앞에 문자열을 삽입하는 명령이다. 기존 주석 문자를 제거하려면 블록을 직접 선택해 삭제하는 방식이 적합하다.

| 작업 | 키 입력 순서 | 비고 |
| --- | --- | --- |
| **일괄 주석 추가** | `0` → `Ctrl + v` → `j`로 줄 선택 → **`I`** → `# ` 입력 → **`Esc`** | 입력 중에는 첫 줄만 바뀌며, `Esc` 시 선택한 줄에 반영 |
| **일괄 주석 해제** | `#` 위에서 `Ctrl + v` → `j`로 줄 선택 + `l`로 공백까지 선택 → **`d`** | 즉시 삭제 |
| **일괄 문자 교체** | `Ctrl + v` → 범위 선택 → **`c`** → 새 문자 입력 → **`Esc`** | 선택한 블록을 새 문자열로 변경 |

블록 편집은 선택한 열에 적용된다. 주석 앞 공백이나 들여쓰기가 서로 다르면 선택 범위를 먼저 확인한다.

### 6.3. 경로 문자열 범위 치환과 diff -u 검증

경로처럼 `/`가 포함된 문자열을 치환할 때는 구분자로 `#`을 쓰면 슬래시를 매번 이스케이프할 필요가 없다.

```vim
:7,12s#/opt/splunk/etc/auth#/opt/splunk/etc/auth/mycerts#g
```

7~12번째 줄에서 지정한 문자열을 치환하며, 마지막 `g`는 각 줄에 있는 모든 일치 항목에 적용한다. 편집 전에 백업을 만들고 편집 및 저장 후에는 `diff -u`로 변경 내역을 확인한다.

```bash
# 편집 전
cp -p server.conf server.conf.orig

# 편집 후
diff -u server.conf.orig server.conf
```

`diff -u` 결과에서 `-`는 삭제된 내용, `+`는 추가된 내용을 나타낸다. 변경 사항이 없으면 일반적으로 출력이 없다.

---

## 7. 실무 이해도 자가점검 퀴즈 (10문항)

위에서 정리한 Linux 핵심 명령어와 실무 함정을 실제로 구분할 수 있는지 10문항 퀴즈로 점검해 볼 수 있습니다.

* **출제 범위:** `pwd -P` · `ll -a` · `cp -rp` 경로 중첩 · `find` (`-mtime`, `-o`) · `diff -u` · `chmod`/`chown -R` · `/var` 구조 · `Cron` 표현식
* **소요 시간:** 약 5분 (객관식 10문항, 문항별 해설 포함)

👉 **[신입 엔지니어가 꼭 알아야 할 Linux 실무 명령어 퀴즈 풀러 가기](https://gemini.google.com/share/5a4ae40e2f8873dbdf1ade9fd752340a)**

> *퀴즈를 풀고 헷갈린 항목이 있다면 본문의 해당 섹션을 다시 확인하거나, 터미널에서 직접 실행해 결과를 검증해 보는 것을 권장.*

## 참고 자료

- [GNU Coreutils — cp invocation](https://www.gnu.org/software/coreutils/manual/html_node/cp-invocation.html)
- [GNU Findutils — Age Ranges](https://www.gnu.org/software/findutils/manual/html_node/find_html/Age-Ranges.html)
- [Linux manual — crontab(5)](https://man7.org/linux/man-pages/man5/crontab.5.html)
- [Vim help — Visual mode](https://vimhelp.org/visual.txt.html)
- [Splunk Docs — Set limits on disk usage](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/9.4/manage-index-storage/set-limits-on-disk-usage)
