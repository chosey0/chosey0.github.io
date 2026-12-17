---
title: "props.conf와 transforms.conf의 역할과 연계 구조"
description: "props.conf와 transforms.conf의 역할 분담, 대표 접두사 7종의 실행 시점과 참조 관계, 규칙 재사용, 인증 로그 마스킹 및 필드 추출과 검증 방법을 정리한다."
category: 00-splunk-learning
publishedAt: "2026-12-17T17:00:00+09:00"
chapter: 5
section: 3
tags: [Splunk, SplunkConfiguration, PropsConf, TransformsConf, IndexTime, SearchTime, nullQueue]
draft: false
---

## 개요

[이전 편](/posts/00-splunk-learning/ch05-5-2-app-ta-ko-scope/)에서는 인증 로그 분석용 App인 `auth_analytics`의 구조와 공유 범위를 설계했다. 이번에는 데이터 파싱과 필드 처리에 자주 사용하는 `props.conf`와 `transforms.conf`의 관계를 살펴본다.

같은 필드 추출에도 `EXTRACT-`와 `REPORT-`라는 두 방식이 있고, 마스킹에도 `SEDCMD-`와 `TRANSFORMS-`를 사용할 수 있다. 설정의 실행 시점, 참조 구조 및 적용 노드를 구분하면 적절한 방법을 선택할 수 있다.

Splunk Enterprise 10.6 공식 명세를 기준으로 대표 접두사 7종과 인증 로그 실습을 설명한다. 줄바꿈과 타임스탬프 등 파싱 자체의 상세 설정은 Chapter 03의 범위다. 본문의 로그, 토큰 및 설정은 가상의 학습용 예시이며 실제 Splunk에서 실행한 결과는 아니다.

---

## 1. props.conf와 transforms.conf의 역할

`props.conf`는 이벤트의 속성에 맞는 설정을 선택하고, 필요한 경우 `transforms.conf`에 정의된 규칙을 참조한다. `transforms.conf`는 필드 추출, 변환, Lookup Definition 등을 스탠자 단위로 정의한다. 이런 관계는 두 파일의 대표적인 연계 방식이다.

![props.conf와 transforms.conf의 호출 및 규칙 재사용 구조](/images/splunk/ch05-5-3-props-transforms-fig01.svg)

*그림 1. 이벤트에 맞는 props.conf 설정이 적용되고, 연계 속성은 transforms.conf의 스탠자를 참조한다.*

### 1.1. props.conf의 대상 지정

하나의 이벤트에 여러 스탠자가 일치할 수 있다. 동일한 속성이 충돌하는 경우에는 다음 우선순위를 적용한다.

| 스탠자 유형 | 작성 예시 | 우선순위 | 용도 |
| :--- | :--- | :---: | :--- |
| `[source::<source>]` | `[source::/var/log/secure]` | 1 | 특정 파일 또는 입력 소스 |
| `[host::<host>]` | `[host::auth-lnx-01]` | 2 | 특정 호스트 |
| `[<sourcetype>]` | `[linux_auth]` | 3 | 동일한 형식의 로그 |

서로 다른 속성은 함께 적용될 수 있으며 높은 순위의 스탠자가 낮은 순위의 스탠자 전체를 대체하는 것은 아니다. 이는 5.1의 디렉터리 간 설정 우선순위와 별개의 규칙이다.

같은 유형 안에서는 일반적으로 리터럴 매칭의 기본 priority가 100, 패턴 매칭은 0이다. `priority`를 명시하여 같은 유형 내 충돌을 조정할 수 있으나 source, host, sourcetype 간 우선순위를 바꾸지는 못한다. 동일 우선순위의 패턴 충돌에는 ASCII 정렬 규칙이 적용된다.

### 1.2. transforms.conf의 규칙 정의

`transforms.conf`에는 정규표현식 기반 필드 추출·원문 변환, 라우팅, 구분자 기반 추출 및 Lookup Definition 등을 정의한다. 변환 스탠자를 작성하는 것만으로 일반적인 변환이 자동 실행되지는 않는다. `TRANSFORMS-`, `REPORT-` 등의 설정에서 스탠자를 참조해야 한다.

다만 모든 정의가 반드시 props.conf를 통해 호출되는 것은 아니다. Lookup Definition은 자동 Lookup인 `LOOKUP-`에서 참조할 수도 있고 SPL의 `lookup` 명령에서 직접 사용할 수도 있다. `RULESET-` 등 다른 연계 설정과 별도 시스템 설정도 존재한다. 참조명과 스탠자명은 정확히 일치시킨다.

---

## 2. 실행 시점과 대표 접두사 7종

![인덱싱 시점과 검색 시점의 실행 경계](/images/splunk/ch05-5-3-props-transforms-fig02.svg)

*그림 2. 인덱싱 시점의 대표 설정과 검색 시점의 필드 처리 순서. 인덱싱 단계의 두 접두사 간 실행 순서를 지정한 그림은 아니다.*

| 시점 | 접두사 | transforms.conf 참조 | 역할 | 기존 이벤트에 적용 |
| :--- | :--- | :--- | :--- | :--- |
| Index-time | `TRANSFORMS-` | 필요 | 원문 변환, 폐기, 라우팅, 메타데이터 변경 | 불가 |
| Index-time | `SEDCMD-` | 불필요 | 원문에 sed 방식 치환 적용 | 불가 |
| Search-time | `EXTRACT-` | 불필요 | 인라인 정규표현식 필드 추출 | 가능 |
| Search-time | `REPORT-` | 필요 | 재사용 필드 추출, DELIMS, MV_ADD | 가능 |
| Search-time | `FIELDALIAS-` | 불필요 | 기존 필드의 별칭 생성 | 가능 |
| Search-time | `EVAL-` | 불필요 | 계산 필드 정의 | 가능 |
| Search-time | `LOOKUP-` | 필요 | Lookup Definition을 이용한 자동 보강 | 가능 |

이 일곱 가지는 대표적인 학습 대상이며 props.conf의 전체 접두사나 설정 목록은 아니다. 예를 들어 `RULESET-`도 인덱싱 시점의 변환을 지원한다.

### 2.1. 접두사 뒤 이름의 의미

`EXTRACT-get_user` 또는 `TRANSFORMS-mask_token`의 접두사 뒤 이름은 같은 스탠자 안에서 규칙을 구분하는 키의 일부다. 접두사별로 고유한 이름을 지정한다. 접두사만 쓴 `EXTRACT = ...`는 올바른 설정 구문이 아니다. 동일한 전체 키가 중복되면 두 개의 독립 규칙이 만들어지지 않으므로 병합 결과를 확인해야 한다.

실행 순서는 설정 유형에 따라 다르다. 인라인 추출 규칙 간 참조에는 클래스 이름의 ASCII 순서가 영향을 줄 수 있으며, `TRANSFORMS-` 및 `REPORT-`의 쉼표로 구분된 스탠자 목록은 명시된 순서대로 처리된다. 모든 접두사가 동일하게 ASCII 순서대로 실행된다고 가정하지 않는다.

`EVAL-<fieldname>`의 뒤 이름은 실제로 생성하거나 계산할 필드 이름이다. 같은 스탠자의 Calculated Field끼리는 순차적인 의존 관계를 가정해서는 안 된다.

### 2.2. Index-time과 Search-time의 경계

Index-time 설정은 데이터가 저장되기 전에 파싱 과정에서 적용되며 원문과 메타데이터를 변경하거나 이벤트를 폐기할 수 있다. 일반적으로 처음 파싱하는 HF 또는 Indexer에서 관리한다. 기존에 저장된 이벤트에는 소급되지 않으며 Global Context를 따른다.

Search-time 설정은 조회 시 필요한 필드를 생성하거나 보강한다. 디스크에 저장된 원본 이벤트를 수정하지 않고, 보존된 과거 이벤트도 새 검색의 대상이 될 수 있다. App/User Context를 따르며 Search Head에서 관리하고 분산 검색에 필요한 규칙은 Knowledge Bundle로 검색 피어에 전달된다. 적용 여부는 검색 모드, ACL, 규칙 조건, 번들 전파 및 가속화 상태에 따라 달라진다.

검색 시점에는 Field Filter가 선행할 수 있고, EXTRACT → REPORT → 자동 KV 추출 → FIELDALIAS → EVAL → 자동 Lookup → Event Type → Tag의 단계가 이어진다. 상세 의존 관계는 5.4에서 다룬다.

---

## 3. 단독 설정과 연계 설정 비교

### 3.1. 필드 추출: EXTRACT와 REPORT

예제 이벤트는 다음과 같다.

~~~text
2026-12-17 10:15:02 auth-lnx-01 sshd[4821]: INFO user="admin" src_ip=192.168.10.25 token=DUMMY_TOK_99812 result=ok
~~~

**방법 A. 인라인 필드 추출**

~~~ini
# auth_analytics/local/props.conf
[linux_auth]
EXTRACT-get_user = \buser="(?<username>[^"]*)"
~~~

정규표현식의 이름 있는 캡처 그룹이 username 필드를 생성한다.

**방법 B. 필드 변환 참조**

~~~ini
# auth_analytics/local/props.conf
[linux_auth]
REPORT-get_user = extract_common_user
~~~

~~~ini
# auth_analytics/local/transforms.conf
[extract_common_user]
REGEX = \buser="(?<username>[^"]*)"
~~~

검색 시점 변환에서는 이름 있는 캡처 그룹을 사용하는 경우 FORMAT을 생략할 수 있다. 위 두 방법은 독립적인 대안이므로 동일 필드를 중복 추출하지 않도록 하나를 선택한다. 자동 KV 추출로 만들어진 필드와도 이름이 충돌할 수 있으므로 결과를 확인한다.

### 3.2. 원문 마스킹: SEDCMD와 TRANSFORMS

가상 토큰을 저장 전에 마스킹하는 예제다. 실제 비밀정보로 실습하지 않는다.

**방법 A. SEDCMD**

~~~ini
# TA_auth_idx/local/props.conf
[linux_auth]
SEDCMD-mask_token = s/(\btoken=)[^\s]+/\1****/g
~~~

Splunk는 sed의 일부 문법을 지원한다. 이 예제의 g는 일치하는 모든 토큰 값을 바꾸며, \1은 첫 번째 캡처 그룹이다. 토큰이 따옴표나 공백을 포함하지 않고 공백으로 구분된다는 가정이다.

**방법 B. TRANSFORMS**

~~~ini
# TA_auth_idx/local/props.conf
[linux_auth]
TRANSFORMS-mask_token = mask_auth_token
~~~

~~~ini
# TA_auth_idx/local/transforms.conf
[mask_auth_token]
REGEX = \A(.*?\btoken=)[^\s]+(.*)\z
DEST_KEY = _raw
FORMAT = $1****$2
~~~

`DEST_KEY = _raw`는 이벤트 원문 전체를 FORMAT의 결과로 교체하므로 앞뒤 문자열을 보존해야 한다. 이 패턴은 **한 줄에 공백 없는 token 값이 정확히 한 개 존재하는 이벤트**를 가정한다. 여러 토큰이 있으면 나머지는 마스킹되지 않으므로 운영에 그대로 사용하면 안 된다. 여러 줄 이벤트에는 DOTALL 등 별도 정규표현식 설계가 필요하다.

Index-time 변환의 LOOKAHEAD 기본값은 4096이다. 긴 이벤트에서 끝부분이 일치하지 않거나 의도한 범위의 검사가 이루어지지 않을 수 있으므로 실제 이벤트의 크기와 형식에 맞게 검증한다. 패턴이 일치하지 않으면 원문이 저장될 수 있다. 마스킹은 민감정보 보호를 보장하는 범용 보안 장치가 아니며 가능한 경우 애플리케이션에서 비밀정보를 기록하지 않도록 한다.

두 방식은 서로 다른 대안이다. 단순 반복 치환에는 SEDCMD가 편리하고, 다른 변환들과 함께 규칙을 재사용할 때는 TRANSFORMS가 유용하다.

---

## 4. transforms.conf를 분리해 사용하는 이유

### 4.1. 규칙 재사용

여러 sourcetype이 동일한 사용자명 형식을 갖는다면 규칙을 한 번 정의하고 이름을 재사용할 수 있다.

~~~ini
# auth_analytics/local/props.conf
[linux_auth]
REPORT-common_user = extract_common_user

[vpn_auth]
REPORT-common_user = extract_common_user
~~~

두 sourcetype은 3.1의 extract_common_user 스탠자를 공유한다. 단, 로그 형식이 실제로 같고 App 공유 범위 및 의존 객체 권한이 적절한 경우에만 재사용한다.

### 4.2. 고급 변환

| 기능 | 주요 transforms.conf 속성 | 활용 |
| :--- | :--- | :--- |
| 이벤트 폐기 | `DEST_KEY = queue`, `FORMAT = nullQueue` | 수집 정책에서 제외된 테스트 노이즈 폐기 |
| 인덱스 라우팅 | `DEST_KEY = _MetaData:Index`, `FORMAT = 대상_인덱스` | 조건에 따라 목적지 인덱스 지정 |
| host 변경 | `DEST_KEY = MetaData:Host`, `FORMAT = host::$1` | 이벤트 본문의 실제 호스트명 사용 |
| 구분자 기반 필드 추출 | `DELIMS = ","`, `FIELDS = "col1","col2"` | 단순 구분자 기반 로그의 검색 시점 필드 추출 |
| 다중값 추출 | `MV_ADD = true` | 반복되는 키의 서로 다른 값을 다중값 필드로 유지 |

source 및 sourcetype을 변경할 때는 각각 `MetaData:Source`와 `MetaData:Sourcetype`에 해당하는 FORMAT 접두사(source::, sourcetype::)를 사용한다. 대상 인덱스는 실제로 존재해야 한다.

DELIMS는 지원하는 구분자 및 인용 규칙의 제한이 있으므로 임의의 CSV를 완전히 처리하는 범용 파서로 간주하지 않는다. MV_ADD는 중복 값을 포함한 배열을 항상 그대로 재현하는 기능이 아니다. 저장 전 nullQueue로 폐기된 이벤트는 일반적인 인제스트 기반 라이선스의 인덱싱 사용량에 포함되지 않지만 이미 수집·처리에 사용한 자원까지 없어지지는 않는다. 폐기된 이벤트는 Splunk에서 복구할 수 없으므로 원본 보존과 승인 절차를 확인한다.

이러한 작업에는 다른 방식도 존재한다. 예를 들어 파일 단위 입력 필터와 구조화 입력, Ingest Actions를 사용할 수 있다. 표는 props.conf와 transforms.conf를 연계하는 방식의 예시다.

### 4.3. 순서 지정과 로직 분리

~~~ini
[linux_auth]
TRANSFORMS-auth_pipeline = drop_auth_healthcheck, mask_auth_token
~~~

쉼표 목록에 지정한 변환은 왼쪽에서 오른쪽으로 적용된다. 첫 번째 규칙에서 queue를 nullQueue로 지정했다고 해서 반드시 이후 변환 계산이 즉시 중단되는 것은 아니다. 후속 규칙이 queue를 indexQueue로 바꾸면 폐기 여부도 달라질 수 있다. 다음 실습은 마스킹 규칙이 queue를 수정하지 않는다는 전제다.

`RULESET-`는 별도의 인덱싱 시점 연계 속성이다. TRANSFORMS가 이미 HF에서 처리되면 Indexer에서 동일 TRANSFORMS 처리를 반복하지 않는 것이 일반적이지만 RULESET은 양쪽에 설정된 경우 양쪽에서 적용될 수 있다. 둘 다 일치할 경우 TRANSFORMS가 RULESET보다 먼저 처리된다.

### 4.4. 자동 Lookup의 연계 구조

~~~ini
# transforms.conf
[asset_lookup_def]
filename = asset_list.csv
~~~

~~~ini
# props.conf
[linux_auth]
LOOKUP-asset = asset_lookup_def ip AS src_ip OUTPUTNEW asset_name
~~~

CSV에 ip, asset_name 컬럼이 있고 파일과 정의의 접근 권한이 설정되어 있어야 동작한다. OUTPUTNEW는 기존에 존재하는 대상 필드를 보호하는 데 사용한다. 이 예제는 참조 구조를 보여주기 위한 것으로 Lookup 파일의 생성과 운영은 5.5에서 다룬다.

---

## 5. 실습: 인증 로그 처리 설정

5.2에서 만든 auth_analytics App을 활용한다. **운영 데이터에 폐기·마스킹을 적용하지 않고 격리된 테스트 Splunk에서만 수행한다.** 이 실습은 일반 텍스트 파일을 입력으로 사용하는 환경을 가정한다. linux 및 vpn 테스트 이벤트 인덱스와 적절한 검색 권한, 정상적인 수집 경로가 준비되어 있어야 한다.

아래 가상 로그에서 token은 무의미한 테스트 문자열이다. 실행할 때에는 시각을 실제 테스트 시각으로 바꾸고, 모든 행에 기존 검색과 구분할 고유한 lab_run 값을 추가한다. 변환 적용 전 기준 수집은 ch053_baseline01, 적용 후 수집은 ch053_run01을 사용한다. 반복 실행 시에는 새 값을 사용하고 검증 SPL도 함께 바꾼다.

~~~text
2026-12-17 10:15:02 auth-lnx-01 sshd[4821]: INFO user="admin" src_ip=192.168.10.25 token=DUMMY_TOK_99812 result=ok lab_run=ch053_run01
2026-12-17 10:15:05 auth-lnx-01 sshd[4822]: DEBUG HEALTHCHECK probe from 127.0.0.1 lab_run=ch053_run01
2026-12-17 10:16:10 vpn-gw-01 vpnd: INFO user="kim_ops" client_ip=203.0.113.44 token=DUMMY_VPN_77310 auth_result=denied lab_run=ch053_run01
~~~

앞의 두 행은 linux_auth, 마지막 행은 vpn_auth로 수집한다. 설명용 주석이나 파일 헤더는 입력 데이터에 포함하지 않는다. 먼저 변환을 적용하지 않은 테스트 입력에서 이벤트 3개가 정상 수집되는지 확인한다. 설정 변경 후에는 ch053_run01을 포함한 새로운 샘플 파일을 사용해 다시 수집한다. 파일 감시의 체크포인트 및 CRC에 의해 동일 내용이 재수집되지 않을 수 있으므로 새 식별자가 포함된 파일을 사용하며 fishbucket을 초기화하지 않는다.

### 5.1. Index-time 설정

테스트 전용 파싱 노드에서 TA_auth_idx App을 새로 만들거나 기존 설정과 병합한다. 독립 HF/Indexer의 etc/apps/ 아래 또는 Cluster Manager의 배포 원본에 배치한다. Indexer Cluster의 peer-apps를 직접 수정하지 않는다.

~~~ini
# TA_auth_idx/local/props.conf
[linux_auth]
TRANSFORMS-auth_pipeline = drop_auth_healthcheck, mask_auth_token

[vpn_auth]
TRANSFORMS-auth_pipeline = drop_auth_healthcheck, mask_auth_token
~~~

~~~ini
# TA_auth_idx/local/transforms.conf
[drop_auth_healthcheck]
REGEX = :\s+DEBUG\s+HEALTHCHECK\s+probe\b
DEST_KEY = queue
FORMAT = nullQueue

[mask_auth_token]
REGEX = \A(.*?\btoken=)[^\s]+(.*)\z
DEST_KEY = _raw
FORMAT = $1****$2
~~~

폐기 패턴은 예제에서 의도한 헬스체크 로그 형식으로 범위를 좁혔다. 실제 운영에 적용하려면 정상 인증 이벤트와 여러 줄 로그, 예상하지 못한 HEALTHCHECK 문자열 등 반례를 확인한다.

독립 HF의 직접 변경에는 재시작을 적용한다. 독립 Indexer도 직접 수정 시 재시작을 기본으로 계획하되 Forwarder 수신 Indexer는 지원되는 설정 리로드 방식이 존재한다. 클러스터는 CM의 번들 검증 및 적용 절차를 사용하고 필요한 리로드 또는 롤링 재시작을 따른다. 수신 Indexer에서 리로드한 설정은 Forwarder의 auto-LB 주기 이후에 효력이 나타날 수 있다.

### 5.2. Search-time 설정

Search Head의 auth_analytics/local/에 다음 설정을 추가한다. 기존 파일이 있다면 전체 파일을 덮어쓰지 말고 스탠자와 속성을 병합한다. SHC의 파일 배포는 Deployer에서 관리한다.

~~~ini
# auth_analytics/local/props.conf
[linux_auth]
REPORT-common_user = extract_common_user
EXTRACT-linux_ip = \bsrc_ip=(?<src_ip>(?:\d{1,3}\.){3}\d{1,3})(?=\s|$)

[vpn_auth]
REPORT-common_user = extract_common_user
EXTRACT-vpn_ip = \bclient_ip=(?<client_ip>(?:\d{1,3}\.){3}\d{1,3})(?=\s|$)
~~~

~~~ini
# auth_analytics/local/transforms.conf
[extract_common_user]
REGEX = \buser="(?<username>[^"]*)"
~~~

IP 정규표현식은 단순 IPv4 형식의 추출용이며 0~255 유효 범위까지 검증하는 패턴은 아니다. 자동 KV 추출과 동일한 이름의 IP 필드를 중복 생성할 수 있으므로 인라인 추출 자체를 비교하려는 격리 실습에서는 KV_MODE를 none으로 설정할 수 있다. 실제 운영에서는 다른 필드에 미치는 영향을 검토해야 한다.

5.2에서 App의 props 및 transforms 유형을 Global로 공유하도록 구성했으므로 다른 App에서도 권한과 설정 충돌 조건을 충족할 때 참조할 수 있다. 신규 검색 시 설정이 다시 로드되며 분산 검색에서는 Knowledge Bundle 전파 상태도 확인한다.

---

## 6. 설정 검증

### 6.1. btool 검증

~~~bash
# HF 또는 Indexer: 실제 파싱 노드에서 실행
"$SPLUNK_HOME/bin/splunk" btool props list linux_auth --debug
"$SPLUNK_HOME/bin/splunk" btool props list vpn_auth --debug
"$SPLUNK_HOME/bin/splunk" btool transforms list drop_auth_healthcheck --debug
"$SPLUNK_HOME/bin/splunk" btool transforms list mask_auth_token --debug

# Search Head: 검색 시점 설정
"$SPLUNK_HOME/bin/splunk" btool props list linux_auth --app=auth_analytics --debug
"$SPLUNK_HOME/bin/splunk" btool props list vpn_auth --app=auth_analytics --debug
"$SPLUNK_HOME/bin/splunk" btool transforms list extract_common_user --app=auth_analytics --debug

# 관련 노드에서 각각 실행
"$SPLUNK_HOME/bin/splunk" btool check
~~~

각 속성의 출처와 참조 이름을 수동으로 비교한다. btool check가 모든 정규표현식 오류나 참조 관계 및 실제 실행 상태를 보장하지는 않는다. 별도의 source 또는 host 스탠자 충돌도 고려한다.

### 6.2. SPL 교차 검증

샘플 시각에 맞는 검색 범위를 설정한다. 아래 검색은 설정 적용 후 새 run 값으로 수집된 데이터만 확인한다.

~~~spl
((index=linux sourcetype=linux_auth) OR (index=vpn sourcetype=vpn_auth))
earliest=-30m latest=now "ch053_run01"
| table _time sourcetype username src_ip client_ip _raw
~~~

예상 결과는 다음과 같다. 정상 인증 이벤트 두 건이 존재해야 하며 각 토큰은 별표 네 개로 대체되어야 한다.

| sourcetype | username | src_ip | client_ip | 원문 token 값 |
| :--- | :--- | :--- | :--- | :--- |
| linux_auth | admin | 192.168.10.25 | — | **** |
| vpn_auth | kim_ops | — | 203.0.113.44 | **** |

다음 SPL은 건수, 헬스체크 잔존 여부, 토큰 마스킹, 필드값을 한 번에 검증한다. 실습에서 정확히 세 행을 한 번씩 유입시켰다고 가정한다.

~~~spl
((index=linux sourcetype=linux_auth) OR (index=vpn sourcetype=vpn_auth))
earliest=-30m latest=now "ch053_run01"
| stats count AS total
    count(eval(match(_raw,"HEALTHCHECK"))) AS healthchecks
    count(eval(match(_raw,"DUMMY_TOK_|DUMMY_VPN_"))) AS unmasked
    count(eval(match(_raw,"token=[*]{4}(?:[[:space:]]|$)"))) AS masked
    count(eval(sourcetype="linux_auth" AND username="admin" AND src_ip="192.168.10.25")) AS linux_ok
    count(eval(sourcetype="vpn_auth" AND username="kim_ops" AND client_ip="203.0.113.44")) AS vpn_ok
| eval verdict=if(total=2 AND healthchecks=0 AND unmasked=0 AND masked=2 AND linux_ok=1 AND vpn_ok=1,"PASS","FAIL")
~~~

기대값은 total=2, healthchecks=0, unmasked=0, masked=2, linux_ok=1, vpn_ok=1이다. 단순히 헬스체크가 0건이라는 사실만으로 폐기를 검증하면 전체 수집 실패를 정상으로 판단할 수 있다. 기준 수집 결과(3건)와 실제 새 파일의 유입 상태도 대조한다. 테스트 중에는 필드 필터 또는 별도의 검색 시점 마스킹 정책 때문에 저장 원문이 가려진 상태인지 확인한다.

---

## 7. 운영 주의사항과 트러블슈팅

| 증상 | 점검 기준 |
| :--- | :--- |
| 변환이 실행되지 않음 | 실제 source, host, sourcetype 및 참조 스탠자, btool 출처 |
| 필드가 추출되지 않음 | 정규표현식, 캡처 그룹, 검색 모드, App/User Context와 ACL |
| 원문 일부가 잘림 | DEST_KEY=_raw의 FORMAT 및 문맥 캡처, 긴 이벤트와 LOOKAHEAD |
| 토큰이 남음 | 여러 토큰, 인용부호, 공백, 멀티라인 및 미일치 패턴 |
| 헬스체크가 저장됨 | 첫 파싱 노드, 후속 queue 변경, 설정 반영 및 실제 입력 |
| 정상 이벤트도 없음 | 수집 실패, 과도한 필터, 인덱스 권한과 검색 시간 범위 |
| 검색 시점 변경이 안 보임 | 새 검색, 번들 전파, 관련 엔드포인트 리로드 및 가속화 상태 |

UF는 일반적인 Parsing/Typing 변환을 수행하는 위치가 아니다. 다만 INDEXED_EXTRACTIONS 등 구조화 입력의 처리와 일부 입력 시점 설정은 UF에도 배치할 수 있다. Search Head가 입력 또는 파싱 역할을 겸하는 환경에서는 실제 데이터 처리 역할을 기준으로 설정한다.

운영 변경 전 백업과 diff 확인, 정규표현식 반례 검사, 배포 승인, 테스트 수집 및 실제 결과 검증을 수행한다. Splunk의 설치 버전에서 지원하는 정규표현식 문법을 기준으로 검증하며 외부 Regex 도구의 결과만으로 Splunk 동작을 보장하지 않는다. 문제가 있으면 해당 노드의 $SPLUNK_HOME/var/log/splunk/splunkd.log 등 내부 로그를 확인한다.

---

## 핵심 내용 정리

props.conf는 데이터에 적용할 설정을 결정하고 transforms.conf는 참조할 수 있는 세부 규칙과 Lookup Definition을 제공한다. 대표적인 단독 설정 네 종류와 연계 설정 세 종류를 구분하면 필요한 파일과 배치 위치를 판단할 수 있다. 저장 전 변경은 신규 이벤트에만 적용되며, 특히 원문 교체 및 폐기는 가상 테스트 데이터와 명확한 성공·실패 기준으로 먼저 검증한다.

다음 절에서는 Field Extraction, Alias, Calculated Field 등 검색 시점 지식 객체의 적용 순서를 자세히 살펴본다.

**이전 편:** [Splunk App과 Add-on(TA)의 구조 및 지식 객체 공유 범위](/posts/00-splunk-learning/ch05-5-2-app-ta-ko-scope/)

**관련 글:** [Splunk 설정 파일 병합 원리와 적용 우선순위](/posts/00-splunk-learning/ch05-5-1-conf-precedence/)

## 참고 자료

- [props.conf — Splunk Enterprise 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/props.conf)
- [transforms.conf — Splunk Enterprise 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/transforms.conf)
- [Attribute precedence within a single props.conf file — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/administer-splunk-enterprise-with-configuration-files/attribute-precedence-within-a-single-props.conf-file)
- [Anonymize data — 10.6](https://help.splunk.com/en/splunk-enterprise/get-started/get-data-in/10.6/configure-event-processing/anonymize-data)
- [Route and filter data — 9.4](https://help.splunk.com/en/splunk-enterprise/forward-and-process-data/forwarding-and-receiving-data/9.4/perform-advanced-configuration/route-and-filter-data)
- [Configure advanced extractions with field transforms — 10.6](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.6/use-the-configuration-files-to-configure-field-extractions/configure-advanced-extractions-with-field-transforms)
- [The sequence of search-time operations — 10.6](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.6/get-started-with-knowledge-objects/the-sequence-of-search-time-operations)
- [When to restart Splunk Enterprise after a configuration file change — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/administer-splunk-enterprise-with-configuration-files/when-to-restart-splunk-enterprise-after-a-configuration-file-change)
- [Update common peer configurations and apps — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.6/configure-the-peers/update-common-peer-configurations-and-apps)
