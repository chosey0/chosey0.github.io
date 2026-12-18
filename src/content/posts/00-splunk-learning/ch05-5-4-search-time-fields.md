---
title: "검색 시점 필드 처리와 Knowledge Object 적용 순서"
description: "검색 모드별 필드 탐색 차이, Field Extraction·Alias·Calculated Field의 역할과 설정, 검색 시점 9단계 적용 순서 및 인증 로그 정규화 검증 방법을 정리한다."
category: 00-splunk-learning
publishedAt: "2026-12-18T09:11:17+09:00"
chapter: 5
section: 4
tags: [Splunk, SplunkConfiguration, KnowledgeObject, FieldExtraction, FieldAlias, CalculatedField, SearchTimeOrder]
draft: false
---

## 개요

[이전 편](/posts/00-splunk-learning/ch05-5-3-props-transforms/)에서 `props.conf`와 `transforms.conf`의 역할 및 연계 구조를 살펴보았다. 이번 절부터 기초 지식 객체(Knowledge Object)를 다루며, 인덱스에 저장된 이벤트를 검색 시점에 분석 가능한 필드로 해석하고 정규화하는 방법을 알아본다.

`btool`에서 설정이 정상적으로 확인되더라도 계산된 필드가 비어 있을 수 있다. 예를 들어 Lookup으로 추가할 필드를 Calculated Field에서 참조하면 그 필드가 아직 만들어지지 않았을 수 있다. Splunk가 검색 시점에 지식 객체를 평가하는 순서를 이해하면 이런 의존성 문제를 진단하는 데 도움이 된다.

Splunk Enterprise 10.6 공식 문서를 기준으로 검색 모드, 필드 추출·별칭·계산, 검색 시점 처리 순서와 설정 검증 방법을 설명한다. 실습에는 Chapter 05의 가상 인증 로그 환경인 `auth_analytics`, `linux_auth`, `windows_auth`, `vpn_auth`를 사용한다. 예제 및 예상 결과는 실제 Splunk에서 실행한 결과가 아니다.

---

## 1. 검색 모드(Search Mode)에 따른 필드 처리 차이

Splunk Web의 검색 모드는 자동 필드 탐색(Field Discovery) 범위와 검색 결과 표시 방식에 영향을 준다. 왼쪽 필드 목록에서 필드를 찾지 못했다면 검색 모드와 실제 필드 생성 여부를 함께 확인한다.

| 구분 | Fast Mode | Smart Mode (기본값) | Verbose Mode |
| :--- | :--- | :--- | :--- |
| 자동 필드 탐색 | 비활성화 | 검색 유형에 따라 전환 | 활성화 |
| 반환하는 필드 | 기본·인덱싱 시점 필드 및 검색에 필요한 검색 시점 필드 | 일반 이벤트 검색은 폭넓게 탐색, transforming 검색은 필요한 필드 중심 | 발견 가능한 필드를 최대한 반환 |
| 이벤트 목록·타임라인 | 일반 이벤트 검색은 제한된 이벤트 세부 정보, transforming 검색은 결과 중심 | 일반 이벤트 검색은 제공, transforming 검색은 생략 | transforming 검색에서도 이벤트와 통계 결과를 제공 |
| 활용 | 정해진 필드의 통계·대시보드 | 일반 검색, 예약 Report의 기본 모드 | 신규 로그 분석, 필드 처리 검증 |

Fast Mode에서도 검색문에 필요한 검색 시점 필드를 명시하면 사용할 수 있다. 예를 들어 `index=linux sourcetype=linux_auth | stats count`는 사용자별 집계를 요구하지 않지만, `| stats count by user action`은 `user`와 `action`이 필요하다.

Smart Mode는 transforming 명령이 있으면 Fast Mode에 가까운 동작을 하고, 일반 이벤트 검색에서는 Verbose Mode에 가까운 동작을 한다. Verbose Mode는 추출 및 표시할 데이터가 많아 더 많은 시간이 들 수 있으며 보고서 가속의 이점을 받지 못한다. 검색 속도 차이는 검색문 및 환경에 따라 달라진다.

**실무 권장:** 신규 필드 규칙을 디버깅할 때는 Verbose Mode와 좁은 검색 시간 범위를 사용한다. 필드를 명시한 `table` 또는 `stats` 검색도 별도로 실행해 해당 필드가 실제로 생성되는지 확인한다.

---

## 2. 일회성 SPL과 재사용 가능한 Knowledge Object

SPL로 작성한 필드 처리 규칙은 현재 검색 파이프라인에서 실행된다. 반복적으로 쓰는 규칙은 지식 객체로 정의하면 해당 App이나 공유 범위 내 검색에서 자동으로 적용할 수 있다.

| 처리 목적 | SPL | Knowledge Object | 설정 파일 |
| :--- | :--- | :--- | :--- |
| 원문에서 필드 추출 | `rex` | `EXTRACT-`, `REPORT-` | `props.conf`, `transforms.conf` |
| 필드명 통일 | `rename`, `eval` | `FIELDALIAS-` | `props.conf` |
| 계산·조건 기반 필드 생성 | `eval` | `EVAL-` | `props.conf` |
| 외부 참조 정보 결합 | `lookup` | `LOOKUP-` (Automatic Lookup) | `props.conf`, `transforms.conf` |

장애 분석에서 임시로 추출할 값은 SPL로 시작하고, 반복되는 보고서·알림·대시보드 및 CIM 데이터 모델에서 동일한 의미로 사용할 필드는 공유 범위와 성능, 기존 필드에 미치는 영향을 확인한 뒤 지식 객체로 등록한다. 저장된 지식 객체는 삭제 또는 수정이 가능하고 소유자와 권한에 따라 접근 범위가 달라진다.

---

## 3. 검색 시점 필드 처리 핵심 3단계

### 3.1. Field Extraction (필드 추출)

원본 이벤트 문자열(`_raw`) 등에서 분석에 필요한 값을 추출한다.

- **인라인 추출(`EXTRACT-`):** `props.conf`에 정규표현식을 직접 정의한다.
- **변환 연계 추출(`REPORT-`):** `transforms.conf`에 정의한 정규표현식 또는 구분자 규칙을 참조한다.
- **자동 KV 추출(`KV_MODE`):** `key=value` 또는 구조화된 형식에서 자동으로 필드를 인식한다. 기본값은 `auto`이며, JSON 전용 로그는 `json`을 사용할 수 있다. 인덱싱 시점에 JSON 필드를 추출했다면 검색 시점 중복 추출을 방지하도록 설정한다.

~~~ini
# props.conf (5.3편 연계)
[linux_auth]
EXTRACT-linux_ip = \bsrc_ip=(?<src_ip>(?:\d{1,3}\.){3}\d{1,3})(?=\s|$)
REPORT-common_user = extract_common_user
~~~

`REPORT-common_user`는 [5.3편](/posts/00-splunk-learning/ch05-5-3-props-transforms/)에서 정의한 `transforms.conf`의 `[extract_common_user]` 스탠자를 참조한다. 정규표현식은 예제의 IPv4 형식만 추출하며 주소의 유효 범위까지 검사하지 않는다.

### 3.2. Field Alias (필드 별칭)

기존 필드를 다른 이름으로도 검색할 수 있게 한다. `rename` SPL 명령은 필드명을 변경하지만, Field Alias는 원본 필드를 유지한다. 따라서 장비별 필드명을 통합할 때 사용할 수 있다.

~~~ini
[windows_auth]
FIELDALIAS-win_user = Account_Name AS user
FIELDALIAS-win_src = IpAddress AS src
~~~

| sourcetype | 원본 필드 | 공통 분석 필드 |
| :--- | :--- | :--- |
| linux_auth | username, src_ip | user, src |
| windows_auth | Account_Name, IpAddress | user, src |
| vpn_auth | username, client_ip | user, src |

`AS`는 대상 필드가 이미 존재하면 원본 값으로 대체하고, 원본이 없거나 값이 없으면 기존 대상 필드를 제거할 수 있다. `ASNEW`는 기존 대상 필드를 유지한다. 여러 원본 필드의 값 중 하나를 선택해야 한다면 여러 별칭을 같은 대상에 설정하기보다 `EVAL-src = coalesce(src_ip, client_ip)`처럼 우선순위를 명시한다.

### 3.3. Calculated Field (계산된 필드)

기존 필드의 값을 바탕으로 `eval` 표현식을 평가하여 계산된 필드를 생성하거나 기존 필드의 값을 변경한다. 장비마다 의미는 같지만 표현이 다른 값을 표준화할 수 있다.

~~~ini
[linux_auth]
EVAL-action = case(result=="ok", "success", result=="denied", "failure", true(), "unknown")
~~~

`result`의 값을 `action`으로 정규화한다. 해석할 수 없는 값은 구분할 수 있도록 `unknown`으로 남긴다. 실제 CIM 매핑에는 해당 데이터 모델의 필수·권장 필드와 허용값을 확인해야 한다.

---

## 4. 검색 시점 처리 순서 (Search-time Order of Operations)

Splunk Enterprise 10.6의 Knowledge Manager Manual은 검색 시점 지식 객체 처리 순서를 9단계로 정의한다. 인덱싱 시점에 저장된 필드는 검색 시점 처리의 입력이며 9단계에는 포함되지 않는다.

![Splunk 검색 시점 9단계와 필드 의존성 제약](/images/splunk/ch05-5-4-search-time-fields-fig01.svg)

*그림 1. 인덱싱 시점 필드를 입력으로 받는 검색 시점 처리 순서와 참조 제약, 검색 모드별 탐색 차이.*

| 순서 | 처리 단계 | 설정 파일·속성 | 역할 |
| :---: | :--- | :--- | :--- |
| 선행 | Index-time Fields | 입력 및 인덱싱 시점 설정 | `_raw`, `_time`, `host`, `source`, `sourcetype` 등 |
| 1 | Field Filters | `field_filters.conf` | 적용 Role에 따라 검색 결과의 필드·원문 제거 또는 대체 |
| 2 | Inline Field Extraction | `props.conf`의 `EXTRACT-` | 인라인 정규표현식 추출 |
| 3 | Transform-based Field Extraction | `props.conf`의 `REPORT-`, `transforms.conf` | 정의된 추출 규칙 참조 |
| 4 | Automatic KV Extraction | `props.conf`의 `KV_MODE` | 키·값 및 구조화 필드 인식 |
| 5 | Field Alias | `props.conf`의 `FIELDALIAS-` | 기존 필드에 별칭 부여 |
| 6 | Calculated Field | `props.conf`의 `EVAL-` | 앞 단계의 필드 기반 계산 |
| 7 | Automatic Lookup | `props.conf`의 `LOOKUP-`, `transforms.conf` | 외부 참조 정보 결합 |
| 8 | Event Type | `eventtypes.conf` | 검색 조건으로 이벤트 분류 |
| 9 | Tag | `tags.conf` | 필드·값 또는 Event Type에 의미 부여 |

Field Filters는 권한과 버전에 따라 사용할 수 있는 보안 기능이다. 저장된 이벤트를 변경하지 않으며 검색 결과에 보이는 값을 제어한다. 검색 시점 필드가 추출되기 전에 작동하므로 민감한 원문이나 색인 필드가 어떻게 후속 추출에 전달되는지 고려해야 한다.

### 4.1. 단계 간 의존성

앞 단계에서 생성한 필드는 이후 단계의 입력으로 활용할 수 있다.

- `REPORT-`가 생성한 `username`을 `FIELDALIAS-`에서 `user`로 매핑할 수 있다.
- `EVAL-`이 생성한 필드를 Automatic Lookup의 키로 사용할 수 있다.
- Lookup으로 추가한 `department`를 Event Type 조건에 사용할 수 있다.

역방향 의존성은 성립하지 않는다. 예를 들어 Lookup으로만 추가할 `asset_tier`를 먼저 실행되는 `EVAL-risk`에서 참조할 수 없다. 기존에 그 이름의 필드가 없다면 기대한 값이 나오지 않거나 표현식 오류가 발생할 수 있다.

이 경우에는 Lookup 이후의 검색문에서 `| eval risk=...`를 실행하거나 Lookup 테이블에서 필요한 값을 함께 반환하는 등 처리 흐름을 조정한다.

### 4.2. 동일 스탠자의 EVAL- 평가

같은 스탠자에 선언한 `EVAL-` 설정은 독립적으로 평가된다. 작성 순서를 바꾸더라도 한 계산 결과를 다른 Calculated Field에서 연쇄 참조할 수 없다.

~~~ini
# 잘못된 의존성 (duration_sec가 이전 단계에는 없다고 가정)
[web_access]
EVAL-duration_sec = duration_ms / 1000
EVAL-duration_min = duration_sec / 60
~~~

~~~ini
# 두 표현식이 기존 duration_ms를 독립적으로 참조
[web_access]
EVAL-duration_sec = duration_ms / 1000
EVAL-duration_min = duration_ms / 60000
~~~

예를 들어 `duration_ms=120000`이면 두 번째 설정의 기대값은 `duration_sec=120`, `duration_min=2`다. 첫 번째 설정에서는 `duration_sec`가 이전에 존재하지 않는다면 새로 계산된 값을 사용할 수 없다. 이미 같은 이름의 필드가 있었다면 그 기존 값을 참조할 수 있으므로 반드시 NULL이 되는 것도 아니다.

모든 동일 단계가 병렬인 것은 아니다. `EXTRACT-`와 `REPORT-`는 해당 추출 설정의 클래스 이름에 따른 사전식(lexicographical) 처리 순서를 고려하며, `REPORT-`에서 참조한 `transforms.conf` 스탠자 목록의 순서도 확인한다. 따라서 이 제약은 같은 스탠자의 `EVAL-`에 한정해 이해한다.

---

## 5. 설정 위치와 Web·CLI 구성 방법

검색 시점 지식 객체는 검색 역할을 수행하는 Search Head의 App에서 관리한다. 분산 검색에서는 검색에 필요한 지식 객체가 설정과 정책에 따라 Knowledge Bundle로 검색 피어에 전달된다. Search Head Cluster에서 파일 기반 설정을 배포할 때는 Deployer의 App 배포 절차를 사용한다. Indexer에서 검색을 독립적으로 수행하는 경우 해당 검색 환경의 설정도 고려해야 한다.

| 작업 | Splunk Web 메뉴 | 파일 |
| :--- | :--- | :--- |
| 필드 추출 | Settings → Fields → Field extractions | props.conf, transforms.conf |
| 별칭 | Settings → Fields → Field aliases | props.conf |
| 계산된 필드 | Settings → Fields → Calculated fields | props.conf |

Web에서 저장한 규칙의 App·소유자·공유 권한에 따라 App 또는 사용자 설정 및 관련 메타데이터에 기록된다. CLI에서는 대상 App의 `local/` 파일을 편집하고 신규 검색으로 변경을 검증한다. 검색 시점의 `props.conf` 및 `transforms.conf` 변경은 일반적으로 **새 검색을 실행하면 다시 읽으므로 재시작이 필요하지 않다.**

`extract reload=true`는 검색의 필드 추출 처리에서 두 파일을 다시 읽도록 하는 옵션이다. 모든 Knowledge Object나 분산 환경의 설정 배포를 강제 갱신하는 명령으로 해석하지 않는다. Web 목록 또는 REST 엔드포인트가 갱신되지 않는 경우 공식 리로드 지침과 권한, Knowledge Bundle 전파 상태를 확인하고 필요한 경우에만 승인된 재시작 절차를 따른다.

---

## 6. 실습: 인증 로그 3종의 공통 필드 생성

5.2에서 구성한 `auth_analytics` App과 5.3의 추출 규칙을 활용한다. 가상 테스트 Splunk에 `linux`, `windows`, `vpn` 이벤트 인덱스, 검색 권한, 올바른 sourcetype 및 타임스탬프 설정이 준비되어 있다고 가정한다. 운영 설정과 혼용하지 않는다.

![인증 로그 3종의 필드 추출, 별칭 및 계산 과정](/images/splunk/ch05-5-4-search-time-fields-fig02.svg)

*그림 2. 각 로그에서 다른 이름으로 추출한 필드를 user·src·action으로 정규화하는 과정과 기대 결과.*

### 6.1. 샘플 데이터

아래 세 행을 각각의 sourcetype 및 인덱스로 한 번씩 수집한다. 토큰은 이미 마스킹된 가상 문자열이다. 실행 시각에 맞게 날짜와 시각을 수정하고, 반복 실습에서는 `lab_run` 값 및 검색 조건을 함께 바꾼다.

~~~text
2026-12-17 10:15:02 auth-lnx-01 sshd[4821]: INFO user="admin" src_ip=192.168.10.25 token=**** result=ok lab_run=ch054_run01
2026-12-17 10:15:30 win-dc-01 Security: EventCode=4625 Account_Name=lee_dev IpAddress=192.168.20.14 Logon_Status=Failed lab_run=ch054_run01
2026-12-17 10:16:10 vpn-gw-01 vpnd: INFO user="kim_ops" client_ip=203.0.113.44 token=**** auth_result=denied lab_run=ch054_run01
~~~

| index | sourcetype | 이벤트 수 |
| :--- | :--- | ---: |
| linux | linux_auth | 1 |
| windows | windows_auth | 1 |
| vpn | vpn_auth | 1 |

Windows 행은 실제 Windows Event Log XML이 아닌 자동 KV 추출 원리를 보여주기 위한 단순 텍스트 예제다.

### 6.2. Search Head 설정

`$SPLUNK_HOME/etc/apps/auth_analytics/local/props.conf`의 기존 스탠자에 다음 설정을 병합한다. Linux 및 VPN은 5.3의 명시적 IP 추출과 자동 KV의 동명 필드 중복 가능성을 줄이기 위해 이 실습에서 `KV_MODE=none`을 사용하고, 결과 필드도 명시적으로 추출한다. Windows는 자동 KV를 이용한다. 이 방법을 사용하면 두 추출 방식을 비교할 수 있다.

~~~ini
[linux_auth]
KV_MODE = none
EXTRACT-linux_ip = \bsrc_ip=(?<src_ip>(?:\d{1,3}\.){3}\d{1,3})(?=\s|$)
EXTRACT-linux_result = \bresult=(?<result>[^\s]+)
REPORT-common_user = extract_common_user
FIELDALIAS-linux_user = username AS user
FIELDALIAS-linux_src = src_ip AS src
EVAL-action = case(result=="ok", "success", result=="denied", "failure", true(), "unknown")

[windows_auth]
KV_MODE = auto
FIELDALIAS-win_user = Account_Name AS user
FIELDALIAS-win_src = IpAddress AS src
EVAL-action = case(Logon_Status=="Succeeded", "success", Logon_Status=="Failed", "failure", true(), "unknown")

[vpn_auth]
KV_MODE = none
EXTRACT-vpn_ip = \bclient_ip=(?<client_ip>(?:\d{1,3}\.){3}\d{1,3})(?=\s|$)
EXTRACT-vpn_result = \bauth_result=(?<auth_result>[^\s]+)
REPORT-common_user = extract_common_user
FIELDALIAS-vpn_user = username AS user
FIELDALIAS-vpn_src = client_ip AS src
EVAL-action = case(auth_result=="ok", "success", auth_result=="denied", "failure", true(), "unknown")
~~~

~~~ini
# auth_analytics/local/transforms.conf (5.3편 구성 유지)
[extract_common_user]
REGEX = \buser="(?<username>[^"]*)"
~~~

Linux 및 VPN에서는 자동 KV가 비활성화되어 있으므로 예제의 `lab_run`은 필드가 아닌 원문 문자열로 검색한다. 운영 환경에서 `KV_MODE`를 변경하면 기존 자동 추출 필드가 사라질 수 있으므로 영향을 검토한다. Windows에서는 4단계에서 추출한 필드를 5·6단계에서 참조한다.

[5.2편](/posts/00-splunk-learning/ch05-5-2-app-ta-ko-scope/)에서 다룬 Global 공유 메타데이터를 사용하면 권한 및 설정 충돌 조건을 충족하는 다른 App에서도 사용할 수 있다.

---

## 7. 설정 검증

### 7.1. btool 검증

Search Head에서 실행한다.

~~~bash
"$SPLUNK_HOME/bin/splunk" btool props list linux_auth --app=auth_analytics --debug
"$SPLUNK_HOME/bin/splunk" btool props list windows_auth --app=auth_analytics --debug
"$SPLUNK_HOME/bin/splunk" btool props list vpn_auth --app=auth_analytics --debug
"$SPLUNK_HOME/bin/splunk" btool transforms list extract_common_user --app=auth_analytics --debug
"$SPLUNK_HOME/bin/splunk" btool check
~~~

출처 경로와 스탠자, `KV_MODE`, `REPORT-` 참조 이름, `FIELDALIAS-`, `EVAL-action`을 확인한다. `btool`은 디스크 설정의 병합 상태를 확인하는 도구다. 규칙의 실제 평가 결과와 권한, 배포 상태까지 보장하지 않는다.

### 7.2. SPL 교차 검증

새 검색을 열어 Verbose Mode로 전환한다. 샘플 시각에 맞는 검색 기간을 지정하고 원문에서 실습 식별자를 검색한다.

~~~spl
((index=linux sourcetype=linux_auth) OR (index=windows sourcetype=windows_auth) OR (index=vpn sourcetype=vpn_auth))
earliest=-30m latest=now "ch054_run01"
| table _time sourcetype username Account_Name user src_ip IpAddress client_ip src result Logon_Status auth_result action
~~~

**예상 결과:** 서로 다른 원본 필드는 유지되며 세 이벤트 모두 동일한 공통 필드를 갖는다.

| sourcetype | 원본 사용자·주소·결과 필드 | user | src | action |
| :--- | :--- | :--- | :--- | :--- |
| linux_auth | username, src_ip, result | admin | 192.168.10.25 | success |
| windows_auth | Account_Name, IpAddress, Logon_Status | lee_dev | 192.168.20.14 | failure |
| vpn_auth | username, client_ip, auth_result | kim_ops | 203.0.113.44 | failure |

각 이벤트가 정확히 한 번씩 입력되었다는 전제에서 다음 검색으로 실패 조건도 확인한다.

~~~spl
((index=linux sourcetype=linux_auth) OR (index=windows sourcetype=windows_auth) OR (index=vpn sourcetype=vpn_auth))
earliest=-30m latest=now "ch054_run01"
| stats count AS total
    count(eval(sourcetype="linux_auth" AND username="admin" AND src_ip="192.168.10.25" AND result="ok" AND user="admin" AND src="192.168.10.25" AND action="success")) AS linux_ok
    count(eval(sourcetype="windows_auth" AND Account_Name="lee_dev" AND IpAddress="192.168.20.14" AND Logon_Status="Failed" AND user="lee_dev" AND src="192.168.20.14" AND action="failure")) AS windows_ok
    count(eval(sourcetype="vpn_auth" AND username="kim_ops" AND client_ip="203.0.113.44" AND auth_result="denied" AND user="kim_ops" AND src="203.0.113.44" AND action="failure")) AS vpn_ok
    count(eval(isnull(user) OR isnull(src) OR isnull(action) OR action="unknown")) AS invalid
| eval verdict=if(total=3 AND linux_ok=1 AND windows_ok=1 AND vpn_ok=1 AND invalid=0,"PASS","FAIL")
~~~

기대값은 `total=3`, `linux_ok=1`, `windows_ok=1`, `vpn_ok=1`, `invalid=0`, `verdict=PASS`다. 한 종류라도 누락되거나 중복된 경우 실패해야 한다.

이제 세 sourcetype을 하나의 집계로 분석할 수 있다.

~~~spl
((index=linux sourcetype=linux_auth) OR (index=windows sourcetype=windows_auth) OR (index=vpn sourcetype=vpn_auth))
earliest=-30m latest=now "ch054_run01"
| stats count by sourcetype user src action
~~~

`stats ... by`에서는 그룹화 필드가 없는 이벤트가 누락될 수 있으므로 집계가 표시된 것만으로 전체 이벤트의 정상 정규화를 판단하지 않는다. 위 건수 및 실패 조건 검증을 먼저 수행한다.

---

## 8. 실무 주의사항과 트러블슈팅

| 증상 | 점검 기준 |
| :--- | :--- |
| 필드가 왼쪽 목록에 없음 | 검색 모드, 실제 필드를 명시한 검색, 좁은 시간 범위 |
| 필드가 추출 또는 계산되지 않음 | sourcetype, 정규표현식, KV_MODE, 필드명 대소문자, 별칭의 AS·ASNEW 동작 |
| btool은 정상이지만 값이 다름 | 검색 시점 순서, 같은 스탠자 EVAL 참조, 충돌하는 기존 필드 |
| 여러 값이 추출됨 | 명시적 추출과 자동 KV 중복, MV_ADD 및 원문 확인 |
| 특정 App에서만 필드가 나옴 | App·User Context, local.meta/default.meta 공유 설정, Role·ACL |
| 분산 검색에서만 문제가 발생함 | Deployer 배포 상태, Knowledge Bundle의 전파 및 제외 정책, 검색 피어 상태 |
| 변경한 설정이 보이지 않음 | 신규 검색, 런타임 상태, 엔드포인트 리로드, 가속화 상태 |

필드 필터가 적용된 Role에서만 문제가 발생한다면 원문·색인 필드가 검색 결과에서 제거되거나 대체되었는지도 확인한다. 보안 정책을 우회하지 않고 승인된 테스트 권한으로 검증한다.

---

검색 시점 필드 처리에서는 추출, 별칭, 계산의 역할과 처리 순서를 비교하고 각 설정의 입력 필드를 확인하는 것이 중요하다. 다음 절에서는 7단계 Automatic Lookup의 구조와 운영 기준을 다루며, 정규화한 `src`를 키로 외부 자산 테이블의 호스트명과 부서 정보를 결합한다.

**이전 편:** [props.conf와 transforms.conf의 역할과 연계 구조](/posts/00-splunk-learning/ch05-5-3-props-transforms/)

**관련 글:** [Splunk App과 Add-on(TA)의 구조 및 지식 객체 공유 범위](/posts/00-splunk-learning/ch05-5-2-app-ta-ko-scope/)

## 참고 자료

- [The sequence of search-time operations — Splunk Enterprise 10.6](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.6/get-started-with-knowledge-objects/the-sequence-of-search-time-operations)
- [Search modes — Splunk Enterprise 10.4](https://help.splunk.com/en/splunk-enterprise/search/search-manual/10.4/use-the-search-app/search-modes)
- [props.conf — Splunk Enterprise 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/props.conf)
- [About calculated fields — Splunk Enterprise 9.4](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/9.4/calculated-fields/about-calculated-fields)
- [When to restart Splunk Enterprise after a configuration file change — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/administer-splunk-enterprise-with-configuration-files/when-to-restart-splunk-enterprise-after-a-configuration-file-change)
- [extract — Splunk Enterprise 10.6](https://help.splunk.com/en/splunk-enterprise/search/spl-search-reference/10.6/search-commands/extract)
