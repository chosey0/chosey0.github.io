---
title: "Scripted Input을 이용한 데이터 수집"
description: "Scripted Input의 실행 구조, stdout과 stderr의 분리, interval 및 Cron 설정, 실행 권한과 수집 장애 점검 방법을 정리한다."
category: 00-splunk-learning
publishedAt: "2026-12-17T17:10:30+09:00"
chapter: 3
section: 4
tags: [Splunk, ScriptedInput, inputs_conf, ShellScript, Cron, ExecProcessor, UniversalForwarder]
draft: false
---

## 개요

디스크 사용률(df), 열린 소켓 수(ss), 프로세스 상태, 인증서 만료일처럼 명령어를 실행해야 얻을 수 있는 데이터도 운영 모니터링의 대상이다. Scripted Input은 Splunk가 스크립트를 실행하고 표준 출력(stdout)을 입력으로 수집하는 방식이다. 임시 로그 파일과 별도의 OS Cron 작업 없이 주기적인 스냅샷을 수집할 수 있다.

Splunk Enterprise와 Universal Forwarder 10.6의 설정 명세를 기준으로 실행 구조와 주기, 오류 처리, 서비스 계정의 권한을 살펴본다.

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

스크립트는 Splunk 서비스의 OS 계정 권한으로 동작한다. 로그인 셸과 서비스의 PATH, 로케일, 작업 디렉터리 및 라이브러리 환경이 다를 수 있으므로 필요한 환경을 명시하고 해당 계정으로 사전 실행한다.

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

## 3. 트러블슈팅과 보안 점검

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
