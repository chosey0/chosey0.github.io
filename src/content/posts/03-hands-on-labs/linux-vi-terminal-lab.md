---
title: "[Linux] Linux 명령어와 Splunk 설정 파일 편집 실습"
description: "가상 Splunk 실습 환경(/tmp/vi_lab, /tmp/linux_lab)에서 web.conf·server.conf 편집 17과제와 Linux 핵심 명령어 6과제를 수행하고 diff -u 등으로 검증한 실습 기록입니다."
category: 03-hands-on-labs
publishedAt: "2026-12-15T07:34:20Z"
tags: [Linux, vi, Splunk, find, chmod, Cron, Hands-on]
---

## 개요

명령어나 단축키를 눈으로만 이해하는 것과 실제 터미널에서 오타 없이 수행하고 결과를 검증하는 것은 다르다. 임시 경로(`/tmp/vi_lab`, `/tmp/linux_lab`)에 가상 Splunk 환경을 구성해 **vi 설정 파일 편집 17과제와 Linux 핵심 명령어 6과제**를 수행하고 검증한 기록을 남긴다.

이 글의 설정 파일, 계정·호스트 이름, 도메인과 터미널 출력은 실습 내용을 재현하기 위한 예시다. 실제 고객사 환경이나 원본 로그를 사용하지 않았다. 설정 키와 값은 편집기 연습을 위해 구성한 것으로, 실제 Splunk 버전에 유효한 설정인지 검증하거나 운영 서버에 적용하는 실습은 아니다. GNU/Linux와 Vim 기준이며, 기존 실습 디렉터리가 있다면 재사용하거나 삭제하지 말고 새 경로를 선택한다.

---

## Part 1. vi 편집기 실습 (web.conf 8과제 + server.conf 9과제)

방향키 대신 vi의 이동 및 검색 명령을 사용하고, 작업 완료 후 원본(`.orig`)과 `diff -u`로 변경 내역을 대조했다. 먼저 과제를 직접 수행한 후 정답 토글을 열어 비교한다.

### 1.1. web.conf 편집 실습 (8과제)

#### 실습 환경 구축

새 터미널에서 아래 디렉터리 생성과 이동이 성공한 뒤에만 다음 코드 블록을 실행한다.

```bash
mkdir -m 700 /tmp/vi_lab && cd /tmp/vi_lab
pwd -P
```

```bash
cat << 'EOF' > web.conf
# Splunk Web Configuration (Practice File)
[settings]
startwebserver = 1
httpport = 8000
mgmtHostPort = 127.0.0.1:8089
enableSplunkWebSSL = false
privKeyPath = etc/auth/splunkweb/privkey.pem
serverCert = etc/auth/splunkweb/cert.pem
tools.sessions.timeout = 60

# Legacy debug options (Remove these 2 lines)
minify_js = False
minify_css = False

# Security headers (Comment out these 3 lines)
x_frame_options_sameorigin = True
sendStrictTransportSecurityHeader = False
supportSSLV3Only = True

[expose:my_custom_endpoint]
pattern = custom/v1/*
methods = GET

[default]
ui_inactivity_timeout = 30
log_level = DEBUG
EOF

cp web.conf web.conf.orig
vi web.conf
```

#### 수행 과제

1. 행 번호를 표시하고 `enableSplunkWebSSL` 값을 `false`에서 `true`로 변경한다.
2. `httpport` 값을 `8000`에서 `8443`으로 변경한다.
3. `methods = GET`에 `, POST`를 추가하고 `tools.sessions.timeout = 60` 아래에 `max_upload_size = 500`을 삽입한다.
4. `serverCert` 행을 복제해 `caCertPath = etc/auth/splunkweb/cacert.pem`으로 수정한다.
5. `minify_js`, `minify_css` 두 줄을 삭제하고 실행 취소 및 재실행을 연습한다.
6. Security headers의 세 줄을 주석 처리한다.
7. `[settings]` 범위의 `etc/auth/splunkweb`을 `/opt/splunk/etc/auth/splunkweb`으로 치환한다.
8. 마지막 행의 `log_level = DEBUG`를 `INFO`로 변경하고 저장한다.

<details class="lab-answer">
<summary>정답 및 핵심 키 입력 · 실수와 검증 결과</summary>

1. `:set nu`로 행 번호를 표시하고 `/enableSplunkWebSSL`로 검색한 뒤 `false` 시작 위치에서 `cw`로 `true`를 입력하고 `Esc`를 누른다.
2. `httpport`의 값을 `8000`에서 `8443`으로 변경한다.
3. `methods = GET` 행 끝에 `$`, `a`로 `, POST`를 추가하고, `tools.sessions.timeout = 60` 아래에 `o`로 `max_upload_size = 500`을 삽입한다.
4. `serverCert` 행을 `yy`, `p`로 복제하고 `caCertPath = etc/auth/splunkweb/cacert.pem`으로 수정한다.
5. `minify_js`, `minify_css` 두 줄을 `2dd`로 삭제하고 `u`와 `Ctrl+r`로 실행 취소 및 재실행을 연습한다.
6. Security headers의 세 줄을 첫 열에서 `Ctrl+v` → `2j` → `I` → `# ` 입력 → `Esc` 순서로 주석 처리한다.
7. 행 번호를 확인하여 `[settings]` 범위에서 `etc/auth/splunkweb`을 `/opt/splunk/etc/auth/splunkweb`으로 치환한다. 예시 형식: `:시작행,끝행s#기존#변경#g`. 시작행과 끝행은 실제 숫자로 입력한다.
8. `G`로 마지막 행에 이동해 `log_level = DEBUG`를 `INFO`로 변경하고 `:wq`로 저장한다.

**1차 검증에서 발견한 실수와 수정**

- **키 이름 중복:** 복제한 줄의 키를 `caCertPath`로 바꾸지 않아 `serverCert`가 중복됐다. 같은 키를 두 번 두면 의도한 설정이 적용되지 않을 수 있으므로 `^`로 첫 글자에 이동한 뒤 `cw`로 키를 수정했다.
- **블록 선택 한 줄 누락:** `Ctrl+v` 후 `j`를 한 번만 내려 `supportSSLV3Only = True`에 주석이 빠졌다. 해당 행에서 `I`로 `# `를 입력하고 `Esc`로 보완했다. 세 줄을 선택하려면 시작 줄에서 두 줄 아래로 내려야 한다.

**최종 검증 결과**

```bash
diff -u web.conf.orig web.conf
```

다음은 최종 변경 사항을 실습용 파일에서 재구성한 unified diff다. 원본 실행 시각과 프롬프트는 생략했다.

```diff
--- web.conf.orig
+++ web.conf
@@ -1,26 +1,26 @@
 # Splunk Web Configuration (Practice File)
 [settings]
 startwebserver = 1
-httpport = 8000
+httpport = 8443
 mgmtHostPort = 127.0.0.1:8089
-enableSplunkWebSSL = false
-privKeyPath = etc/auth/splunkweb/privkey.pem
-serverCert = etc/auth/splunkweb/cert.pem
+enableSplunkWebSSL = true
+privKeyPath = /opt/splunk/etc/auth/splunkweb/privkey.pem
+serverCert = /opt/splunk/etc/auth/splunkweb/cert.pem
+caCertPath = /opt/splunk/etc/auth/splunkweb/cacert.pem
 tools.sessions.timeout = 60
+max_upload_size = 500
 
 # Legacy debug options (Remove these 2 lines)
-minify_js = False
-minify_css = False
 
 # Security headers (Comment out these 3 lines)
-x_frame_options_sameorigin = True
-sendStrictTransportSecurityHeader = False
-supportSSLV3Only = True
+# x_frame_options_sameorigin = True
+# sendStrictTransportSecurityHeader = False
+# supportSSLV3Only = True
 
 [expose:my_custom_endpoint]
 pattern = custom/v1/*
-methods = GET
+methods = GET, POST
 
 [default]
 ui_inactivity_timeout = 30
-log_level = DEBUG
+log_level = INFO
```

</details>


---

### 1.2. server.conf 편집 실습 (9과제)

`web.conf`에서 헷갈렸던 다중 행 복사, 다중 행 삭제, 블록 주석 추가와 해제를 집중 반복했다.

#### 실습 환경 구축

```bash
cd /tmp/vi_lab
pwd -P

cat << 'EOF' > server.conf
# Splunk Server Configuration (Practice File)
[general]
serverName = splunk-dev-01
pass4SymmKey = EXAMPLE_ONLY
site = site0

[sslConfig]
enableSplunkdSSL = true
serverCert = /opt/splunk/etc/auth/server.pem
sslRootCAPath = /opt/splunk/etc/auth/cacert.pem
sslVersions = tls1.2

[diskUsage]
minFreeSpace = 5000
pollingFrequency = 100000

[lmpool:pool_dev]
quota = 500MB
slaves = *

# Deprecated cluster settings (Delete these 3 lines)
[clustering]
mode = slave
manager_uri = https://cm-old.example.com:8089

# License config (Uncomment these 3 lines)
# [license]
# manager_uri = https://lm-dev.example.com:8089
# active_group = Enterprise

# Unused kvstore options (Comment out these 3 lines)
[kvstore]
disabled = false
port = 8191

[httpServer]
maxThreads = 1000
maxSockets = 5000
EOF

cp server.conf server.conf.orig
vi server.conf
```

#### 수행 과제

1. `serverName` 값을 `splunk-prod-01`로 변경한다.
2. `minFreeSpace`를 `5000`에서 `10000`으로 변경한다.
3. `[lmpool:pool_dev]`부터 세 줄을 복제하고 새 스탠자의 이름을 `pool_prod`, 용량을 `10GB`로 변경한다.
4. `[clustering]`부터 세 줄을 삭제한다.
5. `[license]` 관련 세 줄의 주석을 해제한다.
6. `[kvstore]` 관련 세 줄을 주석 처리한다.
7. `[sslConfig]` 범위의 인증서 경로를 `/opt/splunk/etc/auth`에서 `/opt/splunk/etc/auth/mycerts`로 치환한다.
8. `maxThreads`를 `1000`에서 `2000`으로 변경한다.
9. `maxSockets`를 `5000`에서 `10000`으로 변경하고 저장한다.

<details class="lab-answer">
<summary>정답 및 핵심 키 입력 · 실수와 검증 결과</summary>

1. `serverName`의 값 시작 위치에서 `c$`로 `splunk-prod-01`로 변경한다.
2. `minFreeSpace`를 `5000`에서 `10000`으로 변경한다.
3. `[lmpool:pool_dev]`부터 세 줄을 `3yy`로 복사한 후 복제할 위치에서 `p`로 붙여넣고 `pool_prod`, `10GB`로 수정한다. 스탠자 사이에 빈 줄을 둔다.
4. `/\[clustering\]`으로 이동해 `[clustering]`부터 세 줄을 `3dd`로 삭제한다.
5. `# [license]` 첫 열에서 `Ctrl+v` → `2j` → `l` → `d`로 세 줄의 `# `를 제거한다.
6. `[kvstore]` 첫 열에서 `Ctrl+v` → `2j` → `I` → `# ` 입력 → `Esc`로 세 줄을 주석 처리한다.
7. `[sslConfig]` 범위의 인증서 경로를 `/opt/splunk/etc/auth`에서 `/opt/splunk/etc/auth/mycerts`로 치환한다.
8. `maxThreads`를 `1000`에서 `2000`으로 변경한다.
9. `maxSockets`를 `5000`에서 `10000`으로 변경하고 `:wq`로 저장한다.

**1차 검증에서 발견한 실수**

`diff -u`를 확인하니 `[clustering]` 세 줄을 삭제하는 과제가 빠져 있었다. 파일을 다시 열고 `/\[clustering\]` 검색 후 `3dd`로 삭제했다.

**최종 검증 결과**

```bash
diff -u server.conf.orig server.conf
```

```diff
--- server.conf.orig
+++ server.conf
@@ -1,38 +1,39 @@
 # Splunk Server Configuration (Practice File)
 [general]
-serverName = splunk-dev-01
+serverName = splunk-prod-01
 pass4SymmKey = EXAMPLE_ONLY
 site = site0
 
 [sslConfig]
 enableSplunkdSSL = true
-serverCert = /opt/splunk/etc/auth/server.pem
-sslRootCAPath = /opt/splunk/etc/auth/cacert.pem
+serverCert = /opt/splunk/etc/auth/mycerts/server.pem
+sslRootCAPath = /opt/splunk/etc/auth/mycerts/cacert.pem
 sslVersions = tls1.2
 
 [diskUsage]
-minFreeSpace = 5000
+minFreeSpace = 10000
 pollingFrequency = 100000
 
 [lmpool:pool_dev]
 quota = 500MB
 slaves = *
 
+[lmpool:pool_prod]
+quota = 10GB
+slaves = *
+
 # Deprecated cluster settings (Delete these 3 lines)
-[clustering]
-mode = slave
-manager_uri = https://cm-old.example.com:8089
 
 # License config (Uncomment these 3 lines)
-# [license]
-# manager_uri = https://lm-dev.example.com:8089
-# active_group = Enterprise
+[license]
+manager_uri = https://lm-dev.example.com:8089
+active_group = Enterprise
 
 # Unused kvstore options (Comment out these 3 lines)
-[kvstore]
-disabled = false
-port = 8191
+# [kvstore]
+# disabled = false
+# port = 8191
 
 [httpServer]
-maxThreads = 1000
-maxSockets = 5000
+maxThreads = 2000
+maxSockets = 10000
```

`diff`는 차이가 있으면 종료 코드 1을 반환한다. 이는 비교에 성공하여 차이를 발견했다는 의미다.

</details>


---

## Part 2. Linux 핵심 명령어 터미널 실습 (6과제)

### 실습 환경 구축

실습용 디렉터리가 없는 경우에만 생성한다. 기존 경로에 파일이 있다면 새 경로로 진행한다.

```bash
mkdir -m 700 /tmp/linux_lab && cd /tmp/linux_lab
pwd -P
```

```bash
mkdir -p splunk_9.2/etc/apps/my_app/{local,default}
mkdir -p backup/my_app perm_test/sub

touch splunk_9.2/etc/apps/my_app/local/{inputs.conf,props.conf,.hidden_env}
touch splunk_9.2/etc/apps/my_app/default/server.conf
touch perm_test/sub/test.conf

touch -d "10 days ago" splunk_9.2/etc/apps/my_app/local/old_backup.conf
touch -d "2 days ago" splunk_9.2/etc/apps/my_app/local/recent.conf
ln -s /tmp/linux_lab/splunk_9.2 /tmp/linux_lab/current
```

### 과제 1. 심볼릭 링크와 숨김 파일 확인 (pwd, ll)

심볼릭 링크를 거쳐 실습 앱의 `local` 디렉터리로 이동한다. 논리 경로와 실제 경로를 비교하고 숨김 파일을 포함한 상세 목록을 확인한다.

<details class="lab-answer">
<summary>정답 및 해설</summary>

```bash
cd /tmp/linux_lab/current/etc/apps/my_app/local
pwd
pwd -P
ls -la
```

`pwd`는 논리 경로, `pwd -P`는 심볼릭 링크를 해석한 물리 경로를 보여준다. `ll -a`는 `ll`이 `ls -l`의 별칭으로 설정된 환경에서 사용할 수 있다. `.hidden_env`까지 확인한다.

</details>


### 과제 2. 디렉터리 백업 (cp -r, cp -rp)

기존 백업 디렉터리에 앱을 복사해 경로 중첩을 확인한다. 새 백업 경로에 원본 속성을 유지해 복사하고 수정 시간을 비교한다.

<details class="lab-answer">
<summary>정답 및 해설</summary>

```bash
cd /tmp/linux_lab
cp -r splunk_9.2/etc/apps/my_app backup/my_app
ls -la backup/my_app/my_app/local

cp -rp splunk_9.2/etc/apps/my_app backup/my_app_clean
stat splunk_9.2/etc/apps/my_app/local/old_backup.conf
stat backup/my_app_clean/local/old_backup.conf
```

기존 대상 폴더로 복사하면 `backup/my_app/my_app`처럼 중첩된다. 존재하지 않는 새 경로를 대상으로 `cp -rp`를 사용하면 권한과 수정 시간 등 속성을 가능한 범위에서 보존한다. `stat`으로 원본과 복사본의 수정 시간을 비교한다.

</details>


### 과제 3. find의 수정 시간 조건

실습용 Splunk 디렉터리에서 8일 이상 지난 `.conf` 파일과 7일 미만 지난 `.conf` 일반 파일을 각각 검색한다.

<details class="lab-answer">
<summary>정답 및 해설</summary>

```bash
cd /tmp/linux_lab/splunk_9.2
find ./ -name "*.conf" -type f -mtime +7
find ./ -name "*.conf" -type f -mtime -7
```

첫 검색은 `old_backup.conf`를, 두 번째 검색은 `inputs.conf`, `props.conf`, `recent.conf`, `server.conf`를 반환한다. 출력 순서는 환경에 따라 달라질 수 있다.

GNU `find`는 경과 시간을 24시간 단위로 버림하여 비교한다. `-mtime +7`은 8일 이상 지난 파일이고, `-mtime -7`은 7일 미만 지난 파일이다.

</details>


### 과제 4. find OR 조건 그룹화

`inputs.conf` 또는 `props.conf`인 일반 파일만 검색한다. 두 이름 조건에 모두 파일 유형 조건이 적용되도록 작성한다.

<details class="lab-answer">
<summary>정답 및 해설</summary>

처음에는 `inputs.conf` 또는 `props.conf`인 일반 파일만 검색하는 조건을 바로 작성하지 못했다. `-type f`가 두 이름 조건 모두에 적용되도록 OR 조건을 그룹화했다.

```bash
find ./ -type f \( -name "inputs.conf" -o -name "props.conf" \)
```

기본 AND는 OR(`-o`)보다 우선한다. 괄호는 셸이 해석하지 않도록 이스케이프하고 별도 인자로 구분한다.

</details>


### 과제 5. 디렉터리 x 권한 누락 재현 및 복구 (chmod, chown)

일반 사용자 계정으로 실습 디렉터리의 진입 권한이 없을 때 발생하는 오류를 재현한다. 디렉터리와 파일의 권한을 각각 755, 644로 복구하고 소유권을 확인한다.

<details class="lab-answer">
<summary>정답 및 해설</summary>

일반 사용자 계정이 소유한 실습 디렉터리를 가정한다.

```bash
cd /tmp/linux_lab
chmod -R 644 /tmp/linux_lab/perm_test
cd /tmp/linux_lab/perm_test/sub
# 예상: Permission denied

chmod -R 755 /tmp/linux_lab/perm_test
cd /tmp/linux_lab/perm_test/sub
ls
# 예상: test.conf

cd /tmp/linux_lab
chown -R "$(id -un):$(id -gn)" /tmp/linux_lab/perm_test
```

디렉터리에는 진입을 위한 `x` 권한이 필요하다. `chmod -R 755`로 복구하면 일반 파일에도 실행 권한이 붙는다. 모든 디렉터리가 755, 일반 파일이 644인 이 실습에서는 다음과 같이 구분해 복구한다.

```bash
find /tmp/linux_lab/perm_test -type d -exec chmod 755 {} +
find /tmp/linux_lab/perm_test -type f -exec chmod 644 {} +
ls -laR /tmp/linux_lab/perm_test
```

실제 운영 환경에서는 정상 권한과 소유권을 확인한 뒤 복구해야 한다. 소유권 변경에는 환경에 따라 별도의 권한이 필요하다.

</details>


### 과제 6. Cron 표현식 작성 및 오답 교정

사용자 crontab 표현식을 두 가지 작성한다. 월요일부터 금요일까지 오전 9시부터 오후 6시 사이 2시간 간격 정각 실행과 매일 새벽 3시 30분 실행을 설정한다. 실제 작업은 등록하지 않는다.

<details class="lab-answer">
<summary>정답 및 해설</summary>

**월요일부터 금요일까지 오전 9시부터 오후 6시 사이, 2시간 간격 정각 실행**

```text
# 1차 작성 (오답)
* 9-18/2 * * 1-5 /opt/scripts/check_splunk.sh

# 수정
0 9-18/2 * * 1-5 /opt/scripts/check_splunk.sh
```

분 필드가 `*`이면 선택된 시간대의 매 분마다 실행된다. `0`으로 수정하면 09:00, 11:00, 13:00, 15:00, 17:00에 실행된다.

**매일 새벽 3시 30분 실행**

```text
30 3 * * * /opt/scripts/cleanup_logs.sh
```

두 표현식은 사용자 crontab 작성 연습용이다. 실제 작업을 등록하거나 스크립트를 실행하지 않는다.

</details>


---

## 실습 마무리 메모

<details class="lab-answer">
<summary>실습에서 배운 점</summary>

- vi 편집 후 `diff -u`로 검증하는 습관 덕분에 키 중복(`serverCert`)과 삭제 누락(`[clustering]`)을 작업 직후에 잡아낼 수 있었다.
- `find`의 `\( ... \)` 공백 규칙과 Cron 정각 실행의 `0`은 다음 실습에서 자료 없이 다시 쳐보며 손에 익힐 예정이다.

</details>


## 관련 글

- [\[Linux\] Splunk 엔지니어를 위한 실무 기초](/posts/01-it-fundamentals/linux-vi-server-operations-pitfalls/)
- [\[Splunk\] 데이터 처리 흐름과 주요 설정 파일](/posts/02-splunk/splunk-data-flow-and-conf-files/)
