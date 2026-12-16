---
title: "[vi] Splunk deploymentclient.conf 편집 실습"
description: "가상 deploymentclient.conf를 대상으로 vi의 검색, 값 수정, 여러 행 삭제와 복제, 범위 치환을 연습하고 diff -u로 변경 사항을 검증합니다."
category: 03-hands-on-labs
publishedAt: "2026-12-16T10:39:32+09:00"
tags: [vi, vim, Linux, Splunk, deploymentclient_conf, HandsOn, 설정파일관리]
draft: false
---

## 개요

Linux 서버에 SSH로 접속해 Splunk 설정 파일(`.conf`)을 수정할 때는 기본 입력과 저장뿐만 아니라 스탠자(Stanza) 검색, 하이픈이 포함된 값 수정, 여러 행 삭제와 복제, 경로 일괄 치환, 변경 사항 검증까지 정확하게 처리해야 한다.

이 글에서는 가상의 `deploymentclient.conf`를 구성하고 **단어와 행 끝 변경, 여러 행 삭제와 복사, 전체 및 범위 치환, diff 검증**을 실습한 과정과 실수 사례를 정리한다.

실습에는 Linux, Bash, Vim이 필요하다. Splunk를 설치하지 않아도 수행할 수 있다. 본문의 설정 파일, 호스트명, 도메인은 편집 연습용 가상 데이터다. 일부 키와 스탠자는 실제 Splunk 설정 규격에 맞지 않으므로 실습 파일을 운영 서버에 적용하지 않는다.

## 0. 실습 환경 구성

실제 설정 파일과 기존 실습 파일에 영향을 주지 않도록 `/tmp/vi_lab.XXXXXX` 형태의 새 임시 디렉터리를 만든다. 연습용 `deploymentclient.conf`와 비교용 원본 백업 파일을 생성한 뒤 편집기를 실행한다.

```bash
lab_dir=$(mktemp -d /tmp/vi_lab.XXXXXX) && cd "$lab_dir"
pwd
```

작업 디렉터리가 생성된 임시 경로인지 확인한 후 다음 명령을 실행한다.

```bash
cat << 'EOF' > deploymentclient.conf
# Splunk Deployment Client Configuration (Practice File)
[deployment-client]
disabled = true
clientName = uf-dev-01
phoneHomeIntervalInSecs = 60
handshakeRetryIntervalInSecs = 30
repositoryLocation = $SPLUNK_HOME/etc/apps
serverRepositoryLocationPolicy = rejectAlways
workingDir = /opt/splunkforwarder/var/run
caCertFile = /opt/splunkforwarder/etc/auth/cacert.pem

# Practice options (Delete the next 2 lines)
connect_timeout = 30
retry_count = 3

[target-broker:deploymentServer]
targetUri = ds-dev-01.example.com:8089

[target-broker:deploymentServer_backup]
targetUri = ds-dev-02.example.com:8089
EOF

cp deploymentclient.conf deploymentclient.conf.orig
vi deploymentclient.conf
```

이 실습은 Vim의 기본 키 동작을 기준으로 한다. 시스템의 `vi`가 Vim이 아니라면 `vim deploymentclient.conf`로 실행한다. 각 과제는 이전 과제의 편집 결과를 이어서 사용한다.

실제 `deploymentclient.conf`에서 Deployment Server 주소는 `[target-broker:deploymentServer]`의 `targetUri`로 설정한다. 샘플의 `deploymentServer_backup`과 이후 추가할 `deploymentServer_dr`은 여러 행을 복제하는 연습을 위해 만든 가상 스탠자이며, 자동 장애 조치 설정을 의미하지 않는다.

## 1. 기본 탐색 및 설정값 수정

**과제:** 행 번호를 표시하고 검색으로 각 설정값을 찾아 아래와 같이 변경한다.

| 설정 키 | 기존 값 | 변경할 값 |
| --- | --- | --- |
| `disabled` | `true` | `false` |
| `clientName` | `uf-dev-01` | `uf-prod-01` |
| `phoneHomeIntervalInSecs` | `60` | `300` |
| `handshakeRetryIntervalInSecs` | `30` | `60` |

<details class="lab-answer">
<summary>풀이 및 해설</summary>

### 1.1. 행 번호 표시와 검색

명령행 모드에서 다음 명령을 입력한다.

```vim
:set nu
```

일반 모드에서 `/disabled`를 입력하고 Enter를 누르면 해당 문자열을 검색할 수 있다. `n`은 같은 방향의 다음 일치 항목, `N`은 반대 방향의 일치 항목으로 이동한다.

### 1.2. 단어 단위 변경

`true`의 첫 글자 `t` 위에 커서를 놓고 `cw`를 입력하면 해당 단어를 변경할 수 있다. `false`를 입력한 뒤 `Esc`로 일반 모드에 복귀한다.

같은 방법으로 `phoneHomeIntervalInSecs`의 `60`을 `300`으로, `handshakeRetryIntervalInSecs`의 `30`을 `60`으로 변경한다. 각 값을 수정하기 전에 커서가 설정값의 첫 글자에 놓였는지 확인한다.

### 1.3. 하이픈이 포함된 값 변경

Vim의 기본 단어 경계에서 `uf-dev-01`의 첫 글자에 커서를 놓고 `cw`를 실행하면 `uf` 부분만 변경 대상이 된다. 하이픈을 포함한 값 전체를 바꾸려면 `c$`를 사용할 수 있다.

`clientName = uf-dev-01`의 값 첫 글자에 커서를 놓고 `c$`를 입력한 뒤 `uf-prod-01`을 입력한다. `Esc`로 일반 모드에 복귀한다.

`c$`는 커서 위치부터 행 끝까지 삭제하고 입력 모드로 전환한다. 값 뒤에 보존해야 하는 문자열이나 주석이 있을 경우 함께 삭제될 수 있으므로 변경 범위를 확인해야 한다. `iskeyword` 설정에 따라 `cw`의 단어 경계는 달라질 수 있다.

</details>

## 2. 여러 행 삭제

**과제:** `connect_timeout = 30`과 `retry_count = 3` 두 행을 한 번의 조작으로 제거한다. 주석과 다른 설정은 그대로 둔다. 잘못된 행을 삭제했을 때 되돌리는 방법도 확인한다.

<details class="lab-answer">
<summary>풀이 및 해설</summary>

1. 일반 모드에서 `/connect_timeout`으로 검색한 뒤 Enter를 눌러 해당 행으로 이동한다.
2. `2dd`를 입력하여 현재 행과 다음 행을 함께 삭제한다.
3. 다른 행을 잘못 삭제했다면 `u`로 직전 변경을 취소하고 다시 시도한다.

두 행을 삭제한 결과, 전체 파일은 20행에서 18행으로 줄어들고 첫 번째 대상 서버 스탠자는 14행에 위치한다.

참고로 `connect_timeout`은 Splunk Enterprise 10.6.2 공식 설정 문서에도 정의된 유효한 연결 시간 제한 키다. 삭제는 이번 편집 과제의 조건이며 해당 키가 폐기되었다는 뜻은 아니다. `retry_count`는 편집 연습용 항목이다.

</details>

## 3. 전체 치환과 행 범위 치환

### 3.1. 경로 일괄 변경

**과제:** 파일 전체의 `/opt/splunkforwarder` 경로를 `/opt/splunk`로 변경한다. 다른 경로 구성 요소와 설정값은 그대로 유지한다.

<details class="lab-answer">
<summary>풀이 및 해설</summary>

기본 구분자 `/`를 사용하면 경로에 포함된 슬래시를 이스케이프해야 한다. 구분자를 `#`으로 바꾸면 다음과 같이 간결하게 작성할 수 있다.

```vim
:%s#/opt/splunkforwarder#/opt/splunk#g
```

- `%`: 파일 전체 행을 대상으로 한다.
- `s`: 일치한 문자열을 치환한다.
- `#`: 검색 패턴과 변경할 문자열을 구분한다.
- `g`: 대상 행마다 일치하는 모든 문자열을 치환한다.

실행하면 `workingDir`과 `caCertFile` 두 행의 경로가 변경된다.

```ini
workingDir = /opt/splunk/var/run
caCertFile = /opt/splunk/etc/auth/cacert.pem
```

실제 서버에서 설치 경로를 수정할 때는 대상 디렉터리 및 인증서 파일이 존재하는지도 별도로 확인해야 한다.

</details>

### 3.2. 특정 스탠자 영역만 변경

**과제:** 두 대상 서버 스탠자에 있는 `ds-dev-` 접두사를 `ds-prod-`로 변경한다. 파일 전체에 적용하지 말고 행 번호로 범위를 제한한다.

<details class="lab-answer">
<summary>풀이 및 해설</summary>

앞 과제에서 두 행을 삭제했으므로 대상 서버 스탠자 영역은 14행부터 18행까지다. `:set nu`로 행 번호를 다시 확인한 뒤 다음 명령을 실행한다.

```vim
:14,18s/ds-dev-/ds-prod-/g
```

`14,18`은 시작 행과 끝 행을 모두 포함하는 범위다. 앞 과제를 순서대로 수행했다면 결과는 다음과 같다.

```ini
[target-broker:deploymentServer]
targetUri = ds-prod-01.example.com:8089

[target-broker:deploymentServer_backup]
targetUri = ds-prod-02.example.com:8089
```

실습 도중 다른 행을 추가하거나 삭제했다면 행 번호가 달라질 수 있다. 범위 치환 전에는 현재 파일의 행 번호를 기준으로 판단한다.

</details>

## 4. 스탠자 복제 및 추가

**과제:** 마지막 스탠자 두 행을 복제하여 파일 끝에 연습용 DR 스탠자를 추가한다. 기존 스탠자와 새 스탠자 사이에는 빈 행을 하나 유지하며 새 헤더와 주소를 다음 값으로 설정한다.

```ini
[target-broker:deploymentServer_dr]
targetUri = ds-dr-01.example.com:8089
```

<details class="lab-answer">
<summary>풀이 및 해설</summary>

1. `G`로 마지막 행으로 이동한 뒤 `k`를 눌러 기존 백업 스탠자의 헤더에 커서를 둔다.
2. `2yy`로 헤더와 `targetUri` 두 행을 복사한다.
3. `j`로 `targetUri` 행으로 이동하고 `o`를 눌러 아래에 빈 행을 만든다.
4. `Esc`를 눌러 일반 모드에 복귀한 다음 `p`로 복사한 두 행을 빈 행 아래에 붙여넣는다.
5. 새 스탠자의 이름과 `targetUri`를 과제에서 지정한 값으로 수정한다.

`2yy`는 현재 행을 포함한 두 행을 복사하며, 줄 단위 복사 후 `p`를 누르면 현재 행 아래에 복사한 행들이 삽입된다.

### 실습 중 확인한 주의사항: 복제 후 스탠자 이름 누락

실습 과정에서 복제한 스탠자의 주소만 바꾸고 헤더 이름을 그대로 두는 실수가 있었다.

같은 스탠자와 설정 키를 중복 정의하면 설정이 병합되거나 값이 충돌할 수 있어 원래 의도한 설정을 보장하기 어렵다. 따라서 스탠자를 복제한 직후에는 헤더 이름부터 확인하고, 동일한 스탠자 안에 중복된 키가 없는지도 점검하는 습관이 필요하다.

단, 실제 Splunk 설정에서는 해당 파일에서 지원하는 스탠자 이름을 사용해야 한다. 이 과제의 백업 및 DR 스탠자는 편집 연습용이다. 이름을 다르게 붙인 것만으로 Deployment Server 연결 대상이 추가되거나 장애 조치 기능이 구현되지는 않는다.

</details>

## 5. 저장 및 diff 변경 사항 검증

**과제:** 편집을 저장하고 종료한 후 최초 원본과 수정본을 비교한다. 네 개의 초기 설정값, 두 개의 삭제 대상 행, 두 경로, 두 서버 주소와 새 스탠자 외에 의도하지 않은 변경이 없는지 확인한다.

<details class="lab-answer">
<summary>실행 결과 및 해설</summary>

명령행 모드에서 `:wq`를 입력해 저장하고 종료한다. 셸에서 원본과 수정본을 비교한다.

```bash
diff -u deploymentclient.conf.orig deploymentclient.conf
```

아래는 제공된 샘플을 별도의 Linux 환경에서 Vim으로 편집하고 GNU diff로 비교해 재현한 결과다. 출력 헤더의 시간은 환경에 따라 달라지므로 생략했다.

```diff
--- deploymentclient.conf.orig
+++ deploymentclient.conf
@@ -1,20 +1,21 @@
 # Splunk Deployment Client Configuration (Practice File)
 [deployment-client]
-disabled = true
-clientName = uf-dev-01
-phoneHomeIntervalInSecs = 60
-handshakeRetryIntervalInSecs = 30
+disabled = false
+clientName = uf-prod-01
+phoneHomeIntervalInSecs = 300
+handshakeRetryIntervalInSecs = 60
 repositoryLocation = $SPLUNK_HOME/etc/apps
 serverRepositoryLocationPolicy = rejectAlways
-workingDir = /opt/splunkforwarder/var/run
-caCertFile = /opt/splunkforwarder/etc/auth/cacert.pem
+workingDir = /opt/splunk/var/run
+caCertFile = /opt/splunk/etc/auth/cacert.pem
 
 # Practice options (Delete the next 2 lines)
-connect_timeout = 30
-retry_count = 3
 
 [target-broker:deploymentServer]
-targetUri = ds-dev-01.example.com:8089
+targetUri = ds-prod-01.example.com:8089
 
 [target-broker:deploymentServer_backup]
-targetUri = ds-dev-02.example.com:8089
+targetUri = ds-prod-02.example.com:8089
+
+[target-broker:deploymentServer_dr]
+targetUri = ds-dr-01.example.com:8089
```

`-`로 시작하는 행은 원본에서 삭제된 내용, `+`로 시작하는 행은 수정본에 추가된 내용이다. 기존 값의 수정도 삭제 행과 추가 행의 쌍으로 표시된다.

`@@ -1,20 +1,21 @@`은 원본의 1행부터 20행, 수정본의 1행부터 21행을 포함하는 변경 구간을 의미한다.

`diff`의 종료 상태는 0이면 차이 없음, 1이면 차이 있음, 2이면 실행 오류다. 이번 과제에서 변경 내용이 있다면 종료 상태 1이 정상이다.

실제 Splunk 환경에서는 `diff`로 텍스트 변경을 확인한 후 다음과 같은 명령으로 디스크에 저장된 설정의 병합 결과와 출처를 확인할 수 있다.

```bash
$SPLUNK_HOME/bin/splunk btool deploymentclient list --debug
```

이 명령은 Splunk가 설치된 환경에서 사용하며, 임시 실습 파일을 직접 검사하는 명령이 아니다. `diff`나 `btool`의 출력만으로 실제 Deployment Server 연결 또는 설정의 런타임 적용 여부를 확정할 수는 없다.

</details>

## 실습 핵심 명령어 정리

<details class="lab-answer">
<summary>명령어 요약 및 실무 포인트</summary>

| 작업 | vi 명령어 | 실무 포인트 |
| --- | --- | --- |
| 행 번호 표시 | `:set nu` | 범위 치환 전 시작 및 끝 행 확인 |
| 단어 및 행 끝 수정 | `cw` / `c$` | 값에 포함된 하이픈과 커서 위치 확인 |
| 여러 행 삭제 및 복사 | `2dd` / `2yy` / `p` | 현재 행부터 작업하며 복제 후 스탠자명 확인 |
| 경로 전체 치환 | `:%s#기존#변경#g` | 슬래시가 포함된 경로에는 다른 구분자 활용 |
| 특정 범위 치환 | `:14,18s/기존/변경/g` | 수정 전 실제 행 번호 확인 |
| 변경 결과 검증 | `diff -u 원본 수정본` | 삭제 및 추가 내역과 의도하지 않은 변경 확인 |

</details>

## 참고 자료

- [Splunk Enterprise 10.6.2 — deploymentclient.conf](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.2-configuration-file-reference/deploymentclient.conf)
- [Splunk Enterprise — Configure deployment clients](https://help.splunk.com/en/splunk-enterprise/administer/update-your-deployment/9.4/configure-the-deployment-system/configure-deployment-clients)
- [Vim documentation — change](https://vimhelp.org/change.txt.html)
- [Vim documentation — motion](https://vimhelp.org/motion.txt.html)
- [GNU Diffutils manual](https://www.gnu.org/software/diffutils/manual/html_node/index.html)
