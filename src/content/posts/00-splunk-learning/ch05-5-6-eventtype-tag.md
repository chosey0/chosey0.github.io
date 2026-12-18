---
title: "Event Type과 Tag를 이용한 이벤트 분류"
description: "검색 시점 8·9단계인 Event Type과 Tag의 설정 및 제약, 태그 검색 범위 차이, 이기종 인증 로그 분류와 CIM Authentication 연계 전 검증 방법을 정리한다."
category: 00-splunk-learning
publishedAt: "2026-12-18T09:37:00+09:00"
chapter: 5
section: 6
tags: [Splunk, SplunkConfiguration, EventType, Tag, KnowledgeObject, CIM, EventClassification]
draft: false
---

## 개요

[5.4편](/posts/00-splunk-learning/ch05-5-4-search-time-fields/)에서는 Linux·Windows·VPN 인증 로그의 필드를 `user`, `src`, `action`으로 통일하고, [5.5편](/posts/00-splunk-learning/ch05-5-5-lookup-architecture/)에서는 `asset_list.csv`를 자동 결합해 출발지 자산명(`src_host`), 부서(`src_dept`), 등급(`src_tier`)을 추가했다. 이제 서로 다른 인덱스와 sourcetype에 흩어진 인증 로그를 검색할 때마다 긴 조건을 반복해서 작성하는 문제를 해결해 보자.

**Event Type**은 이벤트를 검색 조건에 따라 분류하고, **Tag**는 여러 필드·값 조합에 같은 의미의 이름을 부여한다. 두 지식 객체(Knowledge Object)는 검색 시점 처리 순서의 8·9단계에 해당하며, CIM(Common Information Model) 데이터 모델에 연결할 이벤트를 분류하는 데 활용된다.

이 글은 Splunk Enterprise 10.6의 공식 명세와 Splunk CIM 6.2의 Authentication 문서를 기준으로 한다. 실습 데이터와 설정은 Chapter 05 공통 실습용 가상 `auth_analytics` App의 예제이며, 결과는 실제 Splunk 실행 결과가 아닌 예상값이다.

---

## 1. Event Type (이벤트 유형) — 검색 시점 8단계

### 1.1. 개념과 목적

Event Type은 특정 검색 조건을 만족하는 이벤트의 `eventtype` 필드에 의미 있는 이름을 추가하는 지식 객체다. 예를 들어 다음 조건을 `web_server_error`라는 이름으로 등록할 수 있다.

~~~spl
index=web status>=500 status<600
~~~

이후 같은 조건의 이벤트를 이름으로 검색한다.

~~~spl
eventtype=web_server_error
~~~

하나의 이벤트가 여러 Event Type의 조건을 충족하면 `eventtype`은 다중값(Multivalue) 필드가 된다. 예를 들어 Linux 인증 실패 이벤트는 `linux_authentication`과 `critical_asset_auth_failure`에 동시에 속할 수 있다.

Event Type은 앞선 필드 추출, 별칭, 계산 및 Automatic Lookup(7단계)의 결과를 활용한다. 따라서 `action=failure`와 `src_tier=critical`을 함께 조건에 사용할 수 있다. 뒤에서 부여되는 Tag는 Event Type의 정의에서 참조할 수 없다.

### 1.2. eventtypes.conf 구조

~~~ini
# $SPLUNK_HOME/etc/apps/auth_analytics/local/eventtypes.conf
[linux_authentication]
search = index=linux sourcetype=linux_auth
priority = 5
~~~

| 속성 | 역할 | 비고 |
| :--- | :--- | :--- |
| `search` | 이벤트를 식별할 기본 검색 조건 | 파이프 후속 명령 및 Subsearch 사용 불가 |
| `priority` | 같은 이벤트에 매칭된 유형의 표시 우선순위 | 1~10, 1이 가장 높음 |
| `color` | 이벤트 유형의 표시 색상 | `et_red`, `et_blue` 등의 지원 색상 |
| `description` | 분류 목적을 설명하는 문자열 | 선택 속성 |
| `disabled` | 해당 유형의 활성 여부 | 0은 활성, 1은 비활성 |

우선순위가 높은 Event Type은 이벤트를 펼쳤을 때 앞에 표시되며, 여러 유형에 색상이 지정되어 있다면 가장 높은 우선순위의 유형이 표시 색상에 영향을 준다. 이는 표시 및 처리 순서이며, 우선순위가 낮은 Event Type의 매칭을 무효화하거나 알림의 보안 등급을 자동 산정하지 않는다. 실습에서는 우선순위를 명시적으로 설정한다.

### 1.3. 정의할 때 지켜야 할 제약

- **파이프와 Subsearch를 사용하지 않는다.** `search` 속성에는 일반 검색 조건을 작성한다. `| stats`, `| eval`, `| where` 등으로 이어지는 파이프라인이나 대괄호 안의 Subsearch는 사용할 수 없다.
- **Tag를 참조하지 않는다.** `tag=authentication`은 이미 존재하는 태그를 검색하는 데 사용할 수 있으나, Event Type을 정의하는 `search` 속성의 조건으로 사용할 수 없다. Tag는 9단계에서 적용되기 때문이다.
- **저장된 Report를 참조하는 방식은 피한다.** 보고서 검색문이 바뀌어 파이프라인이 포함되면 Event Type 조건이 깨질 수 있으므로 원래 기본 검색 조건을 명시한다.
- **필요한 범위를 명확히 한다.** `search = *`처럼 넓은 조건 자체가 문법상 금지되는 것은 아니다. 다만 광범위한 Event Type을 다수 공유하면 평가 비용과 오분류 가능성이 커지므로 실제 인덱스·sourcetype 또는 이벤트 식별값으로 범위를 제한한다.

---

## 2. Tag (태그) — 검색 시점 9단계

Tag는 **특정 필드와 값의 조합**에 의미 있는 이름을 붙이는 지식 객체다. `host`와 같은 인덱싱 시점 필드, 추출·계산·Lookup으로 만들어진 필드, Event Type 등에도 달 수 있다. 같은 필드의 서로 다른 값에 동일한 태그를 붙여 통합 검색할 수 있다.

![검색 시점 8단계 Event Type과 9단계 Tag 처리, 태그 검색 범위 비교](/images/splunk/ch05-5-6-eventtype-tag-fig01.svg)

*그림 1. Lookup으로 보강된 이벤트에 두 Event Type이 동시에 매칭되며, 각 유형과 연결된 태그를 검색할 수 있다.*

### 2.1. tags.conf 구조

스탠자 이름은 하나의 `[필드명=필드값]` 쌍이며, 한 줄에 하나의 태그를 `enabled` 또는 `disabled`로 설정한다.

~~~ini
# $SPLUNK_HOME/etc/apps/auth_analytics/local/tags.conf
[eventtype=linux_authentication]
authentication = enabled

[eventtype=windows_authentication]
authentication = enabled

[eventtype=vpn_authentication]
authentication = enabled
~~~

하나의 필드·값 조합에 여러 태그를 연결할 수 있고, 동일한 태그를 여러 필드·값 조합에 연결할 수도 있다. 예를 들어 Linux 인증 유형에 별도의 운영용 태그를 하나 더 지정할 수 있다.

~~~ini
[eventtype=linux_authentication]
authentication = enabled
linux_login = enabled
~~~

위 두 예시는 같은 스탠자의 대안이다. 실습에서는 `authentication`만 부여한다. 태그 이름을 따옴표로 감싸거나 한 줄에 여러 이름을 나열하지 않는다. 설정 파일 명세는 값에 줄바꿈, 등호, 대괄호 등이 들어갈 때 파싱 오류를 방지하도록 URL 인코딩을 권장한다. Web UI에서 필드값을 직접 지정할 때에는 해당 화면의 입력 규칙에 따라 실제 값을 입력한다.

### 2.2. tag=와 tag::field=의 차이

| 검색 형태 | 예시 | 검색 범위 |
| :--- | :--- | :--- |
| `tag=<태그명>` | `tag=authentication` | 어느 필드·값 조합이든 해당 태그가 연결된 이벤트 |
| `tag::<필드명>=<태그명>` | `tag::eventtype=authentication` | 지정한 필드에 해당 태그가 연결된 이벤트 |

예를 들어 `[host=auth-lnx-01]`에도 `authentication`을 부여하면 `tag=authentication`은 해당 호스트의 비인증 로그까지 반환할 수 있다. Event Type을 통해 분류한 인증 이벤트만 확인하려면 `tag::eventtype=authentication`을 사용한다.

~~~spl
tag::eventtype=authentication
| table _time index sourcetype eventtype tag tag::eventtype
~~~

특정 필드로 검색 범위를 한정해도 그 필드에 연결된 잘못된 태그나 지나치게 넓은 Event Type 조건까지 자동으로 고쳐주지는 않는다. 실제 이벤트의 의미와 태그 연결을 검증해야 한다. CIM 데이터셋의 제약이 `tag=authentication`인 경우에는 모델의 실제 조건으로도 검색하여 잘못 포함되는 이벤트가 없는지 확인한다.

---

## 3. Event Type과 Tag 비교 및 CIM 연계

| 비교 항목 | Event Type | Tag |
| :--- | :--- | :--- |
| 검색 시점 순서 | 8단계 | 9단계 |
| 핵심 역할 | 검색 조건에 따라 이벤트 유형 식별 | 필드·값 조합에 공통 이름 지정 |
| 적용 대상 | 기본 검색 조건을 충족한 이벤트 | 하나의 필드·값 조합 |
| 설정 파일 | `eventtypes.conf` | `tags.conf` |
| Web UI | Settings → Event types | Settings → Tags |
| 검색 | `eventtype=<이름>` | `tag=<이름>` 또는 `tag::<필드명>=<이름>` |
| CIM 활용 | 원본 데이터에서 의미 있는 이벤트 범주 식별 | 공통 데이터셋의 제약 조건에 연결 |

![Linux·Windows·VPN 이벤트 유형에서 공통 인증 Tag와 CIM Authentication 모델로 이어지는 구조](/images/splunk/ch05-5-6-eventtype-tag-fig02.svg)

*그림 2. 이기종 인증 이벤트가 공통 authentication 태그에 연결된다. 필드 규격과 모델 제약을 검증해야 실제 CIM 분석에서 활용할 수 있다.*

~~~text
linux_auth   → linux_authentication   ┐
windows_auth → windows_authentication ├→ authentication → CIM Authentication 후보
vpn_auth     → vpn_authentication     ┘
~~~

CIM은 장비나 벤더에 상관없이 같은 의미의 데이터에 일관된 필드와 태그를 적용하도록 돕는 표준화 체계다. CIM 6.2의 Authentication 모델에서 `authentication`은 인증 이벤트를 식별하는 태그 제약이다. 하위 데이터셋은 부모의 조건을 상속하며 추가 조건을 사용할 수 있다.

| CIM Authentication 데이터셋의 태그 제약 예 | 의미 |
| :--- | :--- |
| Authentication: `authentication` | 로그인 활동 |
| Default_Authentication: `default` | 기본 계정 관련 인증 |
| Insecure_Authentication: `cleartext` 또는 `insecure` | 평문 또는 비보안 인증 |
| Privileged_Authentication: `privileged` | 특권 계정 관련 인증 |

**모든 인증 로그에 `default` 태그를 붙여서는 안 된다.** 이 태그는 일반 인증의 기본 분류 이름이 아니다. 기본 계정으로 판별된 사용자·이벤트 등에만 해당 환경의 CIM 및 계정 분류 정책에 맞게 적용한다. 이 실습에서는 기본 계정 여부를 확인할 수 없으므로 부여하지 않는다. 사용자 이름이 `admin`이라는 사실만으로 기본 계정이라고 확정하지 않는다.

새로운 SSO 로그가 추가되면 올바른 Event Type과 `authentication` 태그로 기존 태그 기반 검색을 확장할 수 있다. 다만 모델에 포함되려면 입력 인덱스, 실제 데이터셋 제약, 공유 범위를 충족해야 한다. `user`, `src`, `action`뿐 아니라 `app`, `dest` 등 해당 모델의 필드와 값 규격도 검증한다. 검색과 대시보드에 기존 인덱스가 고정되어 있거나 데이터 모델 가속 요약을 참조한다면 검색 범위 또는 요약 상태도 점검해야 한다. 이 단계는 CIM 매핑 준비이며, 태그 설정만으로 CIM 준수가 완료되는 것은 아니다.

---

## 4. 적용 위치와 공유 범위

Event Type과 Tag는 Search Head의 App에서 관리한다. 분산 검색에서는 검색에 필요한 지식 객체를 Knowledge Bundle로 검색 피어에 전달하며, 복제 정책과 상태가 정상인지 확인해야 한다. SHC에서는 관리자가 유지하는 App 설정은 Deployer로 배포하고, 지원되는 Web·REST 런타임 변경 사항은 SHC의 복제 체계로 관리한다.

Web UI에서 생성한 지식 객체는 사용자 또는 공유 App 범위에 저장될 수 있다. 개인 설정은 `etc/users/<username>/<app>/local/`, App 설정은 `etc/apps/<app>/local/` 등의 경로에서 확인한다. 5.2편의 메타데이터 구성에서는 다음 범주를 전역 공유하도록 설계했다.

~~~ini
# auth_analytics/metadata/default.meta (배포 기본 정책 예시)
[eventtypes]
export = system

[tags]
export = system
~~~

`export=system`은 다른 App에서 볼 수 있도록 내보내는 설정이다. 읽기 ACL과 사용자 Role, 인덱스 검색 권한도 충족해야 하며, 객체별 `local.meta` 설정이 기본 정책을 재정의할 수 있다. Event Type, Tag, 필드 추출, 별칭, 계산 및 Lookup의 의존 관계를 확인한다. App 내부에서만 사용할 객체는 App 범위로 유지해도 된다. 다른 App에서 공동으로 쓰는 경우 필요한 객체만 승인된 범위로 공유한다.

### 설정 반영

공식 재시작 안내에서는 검색 프로세스가 태그와 이벤트 유형을 매 검색마다 다시 읽는다고 설명한다. Web에서 저장한 후 또는 파일을 수정한 후 새 검색을 열어 우선 반영 여부를 검증한다. 다만 `eventtypes.conf` 예제와 `tags.conf` 명세에는 파일 기반 설정에 대한 재시작 안내가 있으므로 배포 버전의 지침을 확인한다. 새 검색에서도 반영되지 않으면 App 설정·권한·캐시·번들 상태를 확인하고, 필요 시 승인된 리로드 또는 재시작 절차를 따른다. 운영 Search Head를 지식 객체 변경만으로 무조건 재시작하지 않는다.

---

## 5. 실습: 인증 로그 Event Type 및 Tag 구성

5.4편의 필드 표준화와 5.5편의 자산 Lookup이 정상 적용되어 있다고 가정한다. 인증 전용 sourcetype 세 가지를 기본 유형으로 정의하고, 출발지 자산 등급이 critical인 로그인 실패를 추가 유형으로 분류한다.

### 5.1. eventtypes.conf 작성

기존 `auth_analytics/local/eventtypes.conf`에 다음 스탠자를 병합한다.

~~~ini
# Linux, Windows, VPN의 인증 전용 sourcetype
[linux_authentication]
search = index=linux sourcetype=linux_auth
priority = 5

[windows_authentication]
search = index=windows sourcetype=windows_auth
priority = 5

[vpn_authentication]
search = index=vpn sourcetype=vpn_auth
priority = 5

# 세 인증 로그 중 중요 출발지 자산의 실패 이벤트
[critical_asset_auth_failure]
search = ((index=linux sourcetype=linux_auth) OR (index=windows sourcetype=windows_auth) OR (index=vpn sourcetype=vpn_auth)) action=failure src_tier=critical
priority = 1
color = et_red
~~~

기본 유형은 이 실습의 인증 전용 sourcetype을 전제로 한다. Windows Security 전체처럼 여러 종류의 이벤트가 한 sourcetype에 섞인 운영 환경에서는 인증 이벤트 코드 등 실제 식별 조건을 더해야 한다.

응용 유형은 6단계의 `action`과 7단계 Lookup의 `src_tier`를 사용한다. `src_tier`는 인증 대상 시스템이 아니라 접속 **출발지 IP**의 자산 등급이다. 따라서 이 유형은 우선 확인할 후보를 분류하는 의미이며, 실제 침해 또는 높은 위험도가 확정되거나 알림이 자동 발송되는 것은 아니다.

### 5.2. tags.conf 작성

기존 `auth_analytics/local/tags.conf`에 다음 스탠자를 병합한다.

~~~ini
[eventtype=linux_authentication]
authentication = enabled

[eventtype=windows_authentication]
authentication = enabled

[eventtype=vpn_authentication]
authentication = enabled

[eventtype=critical_asset_auth_failure]
high_priority_alert = enabled
~~~

앞의 세 유형을 하나의 공통 인증 범주로 묶고, 중요 출발지 자산의 실패 이벤트에만 운영용 태그를 더한다. `high_priority_alert`은 이 실습에서 정한 사용자 정의 태그로 CIM 표준 태그나 Splunk Alert 설정이 아니다.

### 5.3. 재현 가능한 테스트 이벤트

5.5편의 네 인증 이벤트에서는 critical 자산(IP `192.168.10.25`)의 인증이 성공했다. 따라서 해당 데이터만으로는 `critical_asset_auth_failure`의 양성 매칭을 검증할 수 없다. 아래에는 같은 IP의 실패 이벤트 한 건과 비인증 제어 이벤트 한 건을 추가했다.

격리된 실습 인덱스와 적절한 sourcetype에 여섯 행을 한 번씩 수집한다. 수집할 때 실제 테스트 시각에 맞추어 타임스탬프와 고유한 실습 식별자(`ch056_run01`)를 조정한다. 이전 실습의 로그와 구분하기 위해 이 식별자를 모든 행에 사용한다.

~~~text
2026-12-17 10:15:02 auth-lnx-01 sshd[4821]: INFO user="admin" src_ip=192.168.10.25 token=**** result=ok lab_run=ch056_run01
2026-12-17 10:15:30 win-dc-01 Security: EventCode=4625 Account_Name=lee_dev IpAddress=192.168.20.14 Logon_Status=Failed lab_run=ch056_run01
2026-12-17 10:16:10 vpn-gw-01 vpnd: INFO user="kim_ops" client_ip=203.0.113.44 token=**** auth_result=denied lab_run=ch056_run01
2026-12-17 10:16:20 vpn-gw-01 vpnd: INFO user="guest" client_ip=198.51.100.77 token=**** auth_result=denied lab_run=ch056_run01
2026-12-17 10:16:30 auth-lnx-01 sshd[4822]: INFO user="admin" src_ip=192.168.10.25 token=**** result=denied lab_run=ch056_run01
2026-12-17 10:17:00 auth-lnx-01 kernel: INFO disk_check=ok lab_run=ch056_run01
~~~

| 이벤트 | index | sourcetype | 예상 action | 예상 src_tier |
| :--- | :--- | :--- | :--- | :--- |
| 1 | linux | linux_auth | success | critical |
| 2 | windows | windows_auth | failure | standard |
| 3 | vpn | vpn_auth | failure | external |
| 4 | vpn | vpn_auth | failure | unregistered |
| 5 | linux | linux_auth | failure | critical |
| 6 | linux | linux_system_lab | — | — |

6번은 같은 호스트에서 발생할 수 있는 비인증 로그를 별도 sourcetype으로 수집하는 음성 제어 예제다. 해당 소스에 인증 유형을 부여하지 않는다. 5.4편과 같이 Linux·VPN 인증 로그는 `KV_MODE=none`을 쓰므로 실습 식별자는 필드 조건 대신 원문 문자열로 찾는다.

---

## 6. 설정 검증 방법

### 6.1. btool 병합 결과 확인

~~~bash
# Event Type별 실제 병합 설정과 출처 확인
"$SPLUNK_HOME/bin/splunk" btool eventtypes list linux_authentication --app=auth_analytics --debug
"$SPLUNK_HOME/bin/splunk" btool eventtypes list windows_authentication --app=auth_analytics --debug
"$SPLUNK_HOME/bin/splunk" btool eventtypes list vpn_authentication --app=auth_analytics --debug
"$SPLUNK_HOME/bin/splunk" btool eventtypes list critical_asset_auth_failure --app=auth_analytics --debug

# Tag 연결 확인
"$SPLUNK_HOME/bin/splunk" btool tags list "eventtype=linux_authentication" --app=auth_analytics --debug
"$SPLUNK_HOME/bin/splunk" btool tags list "eventtype=windows_authentication" --app=auth_analytics --debug
"$SPLUNK_HOME/bin/splunk" btool tags list "eventtype=vpn_authentication" --app=auth_analytics --debug
"$SPLUNK_HOME/bin/splunk" btool tags list "eventtype=critical_asset_auth_failure" --app=auth_analytics --debug

"$SPLUNK_HOME/bin/splunk" btool check
~~~

btool은 디스크 상의 병합 결과와 출처를 확인한다. 지식 객체의 읽기 ACL, 현재 검색의 App Context, 실제 이벤트 매칭 또는 분산 복제까지 검증하는 도구는 아니다.

### 6.2. 통합 검색 및 다중값 확인

Verbose Mode로 전환하고 입력 시각에 맞는 동일한 시간 범위를 지정한다. 실습 인덱스를 검색할 권한이 있고 이름 충돌이나 추가 태그가 없는 테스트 환경을 전제로 한다.

~~~spl
index IN (linux, windows, vpn) earliest=-30m latest=now "ch056_run01" tag::eventtype=authentication
| table _time index sourcetype user src src_tier action eventtype tag tag::eventtype
~~~

**예상 결과:** 인증 이벤트 5건, 비인증 제어 이벤트 0건 반환.

| user | action | src_tier | 일치하는 실습 Event Type | eventtype에 부여된 실습 Tag |
| :--- | :--- | :--- | :--- | :--- |
| admin | success | critical | linux_authentication | authentication |
| lee_dev | failure | standard | windows_authentication | authentication |
| kim_ops | failure | external | vpn_authentication | authentication |
| guest | failure | unregistered | vpn_authentication | authentication |
| admin | failure | critical | linux_authentication, critical_asset_auth_failure | authentication, high_priority_alert |

다중 매칭된 이벤트도 검색 결과에는 한 이벤트로 반환된다. 유형별 분포가 필요하다면 다중값을 펼친 후 집계하고, 원본 이벤트 총 개수와 혼동하지 않는다.

~~~spl
index IN (linux, windows, vpn) earliest=-30m latest=now "ch056_run01" tag::eventtype=authentication
| stats count by index sourcetype
~~~

예상 결과는 Linux 2건, Windows 1건, VPN 2건이다.

~~~spl
index IN (linux, windows, vpn) earliest=-30m latest=now "ch056_run01" tag::eventtype=authentication
| mvexpand eventtype
| stats count by eventtype
~~~

실습에서 정의한 네 Event Type의 개별 매칭 수는 각각 `linux_authentication=2`, `windows_authentication=1`, `vpn_authentication=2`, `critical_asset_auth_failure=1`이다. 합계는 6으로 원본 인증 이벤트 수 5보다 크다. `stats count by eventtype tag`처럼 두 다중값을 동시에 그룹화하면 어떤 타입에 어느 태그가 연결되었는지 일대일 대응하는 결과라고 해석할 수 없다.

### 6.3. 양성·음성 이벤트와 전체 분류 검증

태그 검색 자체에만 의존하면 누락된 인증 로그를 관찰하기 어렵다. 원문 식별자로 여섯 이벤트를 먼저 검색해 기대 분류와 실제 분류가 일치하는지 확인한다. SPL의 `mvfind`는 첫 매칭 값의 위치를 반환하며 0도 유효한 결과이므로 `isnotnull`로 검사한다.

~~~spl
index IN (linux, windows, vpn) earliest=-30m latest=now "ch056_run01"
| eval auth_expected=if((index="linux" AND sourcetype="linux_auth") OR (index="windows" AND sourcetype="windows_auth") OR (index="vpn" AND sourcetype="vpn_auth"),1,0)
| eval et_expected=case(sourcetype="linux_auth","linux_authentication",sourcetype="windows_auth","windows_authentication",sourcetype="vpn_auth","vpn_authentication",true(),"none")
| eval auth_tag=if(isnotnull(mvfind('tag::eventtype',"^authentication$")),1,0)
| eval base_ok=if(auth_expected=0 OR isnotnull(mvfind(eventtype,"^".et_expected."$")),1,0)
| eval critical_et=if(isnotnull(mvfind(eventtype,"^critical_asset_auth_failure$")),1,0)
| eval critical_tag=if(isnotnull(mvfind('tag::eventtype',"^high_priority_alert$")),1,0)
| eval critical_expected=if(auth_expected=1 AND src="192.168.10.25" AND action="failure",1,0)
| stats count AS total sum(auth_expected) AS auth_expected sum(auth_tag) AS auth_tag sum(critical_expected) AS critical_expected sum(critical_et) AS critical_et sum(critical_tag) AS critical_tag count(eval(auth_expected!=auth_tag OR base_ok=0 OR critical_expected!=critical_et OR critical_et!=critical_tag)) AS mismatch
| eval verdict=if(total=6 AND auth_expected=5 AND auth_tag=5 AND critical_expected=1 AND critical_et=1 AND critical_tag=1 AND mismatch=0,"PASS","FAIL")
~~~

예상 결과: `total=6`, `auth_expected=5`, `auth_tag=5`, `critical_expected=1`, `critical_et=1`, `critical_tag=1`, `mismatch=0`, `verdict=PASS`. 실패 이벤트의 등급이 Lookup에서 잘못 계산되었다면 고위험 유형 매칭 검증이 실패할 수 있다. `critical_expected`는 이 가상 데이터에 한정해 알려진 자산 IP와 실패 값을 사용한다.

다음을 각각 실행하여 사용자 정의 태그가 붙은 이벤트를 비교한다.

~~~spl
index IN (linux, windows, vpn) earliest=-30m latest=now "ch056_run01" eventtype=critical_asset_auth_failure
| table _time user src action src_tier eventtype tag::eventtype
~~~

~~~spl
index IN (linux, windows, vpn) earliest=-30m latest=now "ch056_run01" tag::eventtype=high_priority_alert
| table _time user src action src_tier eventtype tag::eventtype
~~~

예상 결과는 두 검색 모두 5번 Linux 이벤트 한 건이다. 기본 Linux 유형도 동시에 확인한다.

### 6.4. 태그 범위와 다른 App 가시성 확인

같은 검색 시간 범위, 사용자와 Role을 사용하여 아래 두 검색을 비교한다.

~~~spl
index IN (linux, windows, vpn) earliest=-30m latest=now "ch056_run01" tag=authentication
| stats count by sourcetype
~~~

~~~spl
index IN (linux, windows, vpn) earliest=-30m latest=now "ch056_run01" tag::eventtype=authentication
| stats count by sourcetype
~~~

다른 필드에 같은 이름의 태그가 부여되지 않은 실습 App에서는 두 결과가 일치할 것으로 예상한다. 첫 검색에서 `linux_system_lab` 등 비인증 이벤트가 추가되면 태그 충돌을 점검한다. CIM 모델에서 사용하는 전체 태그 조건도 확인하는 이유다.

`auth_analytics` App과 Search & Reporting App에서 6.2~6.3절을 반복 실행한다. 공유가 의도대로 적용되었다면 같은 데이터와 시간 범위에서 같은 분류 결과가 나와야 한다. 건수만 같더라도 다른 이벤트가 반환될 가능성이 있으므로 IP·사용자·유형·태그와 Permission까지 비교한다.

---

## 7. 실무 주의사항과 트러블슈팅

| 증상 | 점검할 항목 |
| :--- | :--- |
| Event Type을 저장할 수 없음 | `search` 속성의 파이프·Subsearch·Tag 참조, 검색 조건 문법 |
| Event Type이 여러 값으로 표시됨 | 실제 중첩 조건인지 확인; 우선순위는 표시 순서이며 단일 분류 강제 규칙이 아님 |
| Tag 검색 결과가 0건 | `tags.conf` 스탠자명과 활성 상태, Event Type 매칭 및 사용자·App 권한 |
| 태그 검색 결과가 너무 넓음 | `tag=`와 `tag::eventtype=` 범위, 다른 필드에 연결된 동명 태그, 원본 분류 조건 |
| 중요 자산 실패가 분류되지 않음 | 6단계 `action`과 7단계 `src_tier`의 값 및 가시성, 실제 IP·Lookup 매칭, 인덱스·sourcetype 조건 |
| 다른 App에서만 분류 실패 | 객체별 읽기 ACL과 export, `local.meta` 재정의, 관련 필드·Lookup 및 인덱스 권한 |
| 사이드바에 eventtype 또는 tag가 없음 | Search Mode에서 필드 탐색 여부 확인. Verbose Mode 또는 필요한 필드를 명시한 검색으로 확인 |
| 분산 검색에서만 불일치 | Search Head 및 SHC 설정 배포, Knowledge Bundle 정책·복제 상태 |
| 검색 비용이 커짐 | 너무 넓은 Event Type 수, 불필요한 공유, 검색 범위와 실제 실행 비용을 Job Inspector 등으로 비교 |

Event Type과 Tag를 정의하여 인증 로그를 재사용 가능한 범주로 분류했다. 이제 추출·별칭·계산·Lookup으로 구성한 표준 필드와 공통 태그를 함께 활용할 수 있다. 다음 절에서는 **Data Model과 CIM 기반 데이터 정규화**를 다루며, 실제 모델의 입력 범위, 필드 값 규격, 데이터셋 제약 및 모델 조회 방법을 검증한다.

**이전 편:** [Splunk Lookup의 구조와 운영 기준](/posts/00-splunk-learning/ch05-5-5-lookup-architecture/)

**관련 글:** [검색 시점 필드 처리와 Knowledge Object 적용 순서](/posts/00-splunk-learning/ch05-5-4-search-time-fields/) · [Splunk App과 Add-on(TA)의 구조 및 지식 객체 공유 범위](/posts/00-splunk-learning/ch05-5-2-app-ta-ko-scope/)

## 참고 자료

- [Configure event types in eventtypes.conf — Splunk Enterprise 10.6](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.6/event-types/configure-event-types-in-eventtypes.conf)
- [eventtypes.conf — 10.6](https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/eventtypes.conf)
- [About event type priorities — 10.6](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.6/event-types/about-event-type-priorities)
- [Tag event types — 10.6](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.6/tags/tag-event-types)
- [tags.conf — 10.6](https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/tags.conf)
- [Classify and group similar events — 10.6](https://help.splunk.com/en/splunk-enterprise/search/search-manual/10.6/retrieve-events/classify-and-group-similar-events)
- [The sequence of search-time operations — 10.6](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.6/get-started-with-knowledge-objects/the-sequence-of-search-time-operations)
- [Search modes — 10.6](https://help.splunk.com/en/splunk-enterprise/search/search-manual/10.6/use-the-search-app/search-modes)
- [Knowledge bundle replication overview — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/knowledge-bundle-replication/knowledge-bundle-replication-overview)
- [When to restart Splunk Enterprise after a configuration file change — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/administer-splunk-enterprise-with-configuration-files/when-to-restart-splunk-enterprise-after-a-configuration-file-change)
- [Authentication — CIM 6.2](https://help.splunk.com/en/data-management/common-information-model/6.2/data-models/authentication)
- [Use the CIM to normalize data at search time — CIM 6.0](https://help.splunk.com/en/data-management/common-information-model/6.0/using-the-common-information-model/use-the-cim-to-normalize-data-at-search-time)
- [Default Account Access — Splunk App for PCI Compliance 8.7](https://help.splunk.com/en/splunk-enterprise-security-8/splunk-app-for-pci-compliance/installation-and-configuration-manual/8.7/configure-reports/default-account-access)
