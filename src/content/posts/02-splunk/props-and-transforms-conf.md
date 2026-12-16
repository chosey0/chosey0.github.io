---
title: "[Splunk] props.conf와 transforms.conf"
description: "props.conf와 transforms.conf의 역할, 인덱싱 및 검색 시점별 설정 접두사, 필드 추출과 마스킹 예제, 규칙 재사용 및 btool 검증 방법을 정리한다."
category: 02-splunk
publishedAt: "2026-12-16T00:16:28Z"
tags: [Splunk, props_conf, transforms_conf, 데이터파싱, 필드추출, Splunk설정]
---

## 개요

Splunk에서 데이터를 가공하거나 필드를 추출할 때 자주 마주치는 두 설정 파일이 `props.conf`와 `transforms.conf`다. 두 파일은 함께 언급되는 경우가 많아 역할의 경계가 헷갈리기 쉽다. 특히 `props.conf`의 어떤 설정에서 `transforms.conf`가 필요한지 구분할 필요가 있다.

이 글에서는 **두 파일의 역할, 설정 접두사별 동작 시점, 필드 추출과 마스킹 방법의 차이, 규칙을 분리하는 이유**를 정리한다.

본문의 로그와 설정은 가상 실습 예제다. Splunk Enterprise 공식 설정 파일 명세를 참고했으며, 제시한 실행 결과는 예상 결과다. 실제 적용 시에는 설치된 제품 버전과 데이터 처리 구조를 확인해야 한다.

---

## 1. props.conf와 transforms.conf의 역할과 동작 원리

`.conf` 파일은 실행 스크립트가 아니라 Splunk의 동작을 정의하는 설정 파일이다. `splunkd`와 검색 프로세스는 설정 파일을 해당 처리 시점과 범위에 맞게 읽고 병합하며, 이벤트 또는 검색에 적용되는 스탠자(stanza)의 규칙을 처리한다. 설정 병합에는 `default`, `local` 외에도 App과 사용자 등 설정의 적용 범위 및 우선순위가 영향을 준다.

| 설정 파일 | 핵심 역할 | 주요 구성 위치 |
| --- | --- | --- |
| `props.conf` | 처리 대상 지정, 이벤트 분리 및 시간 인식, 필드 추출이나 치환 규칙의 직접 정의, 변환 규칙 참조 | 파싱을 담당하는 HF 또는 Indexer, 검색 설정을 관리하는 Search Head |
| `transforms.conf` | 정규표현식 변환, 필드 추출, 마스킹, 필터링, 라우팅, 룩업 정의 등 구체적인 규칙 정의 | 해당 처리를 수행하는 파싱 노드 또는 검색 환경 |

`props.conf`의 스탠자는 sourcetype, source 또는 host를 기준으로 지정할 수 있다. 예를 들어 `[sample_app]`은 sourcetype, `[source::/var/log/sample.log]`는 source, `[host::sample-host]`는 host를 기준으로 하는 가상의 스탠자다.

`props.conf`에서 `transforms.conf`의 규칙을 사용하는 경우에는 **스탠자 이름을 일치시켜 참조**한다.

```conf
# props.conf
[sample_app]
TRANSFORMS-mask = mask_token_rule
```

위 설정은 같은 유효 설정 범위의 `transforms.conf`에 정의된 `[mask_token_rule]`을 참조한다. `TRANSFORMS-mask`의 `mask`는 관리자가 붙인 식별자이며, 우변의 `mask_token_rule`은 실제 변환 스탠자 이름이다.

```text
props.conf                         transforms.conf
[sample_app]
TRANSFORMS-mask = mask_token_rule → [mask_token_rule]
                                    REGEX = ...
                                    FORMAT = ...
                                    DEST_KEY = ...
```

### 인덱싱 시점과 검색 시점

두 파일 모두 인덱싱 시점(Index-time)과 검색 시점(Search-time)에 사용될 수 있다. 개별 설정의 종류에 따라 적용 위치와 결과가 달라진다.

- **인덱싱 시점:** 일반 텍스트 로그를 최초로 파싱하는 Heavy Forwarder(HF) 또는 Indexer에서 이벤트 분리, 타임스탬프 처리, 원본 변환 등을 수행한다. 이미 인덱싱된 이벤트에는 새로 추가한 인덱싱 시점 규칙이 소급 적용되지 않는다.
- **검색 시점:** 저장된 이벤트를 검색할 때 필드를 추출하거나 계산 필드, 별칭, 룩업 등을 적용한다. 일반적으로 Search Head에서 설정을 관리하고, 분산 검색에서는 필요한 지식 객체가 검색 피어로 전달될 수 있다.

---

## 2. props.conf의 설정 접두사에 따른 구분

`props.conf`의 모든 설정이 `transforms.conf`를 필요로 하지는 않는다. 설정 키에 따라 우변에 실제 규칙을 작성하거나 별도의 변환 스탠자 이름을 지정한다.

### 2.1. transforms.conf와 연계하는 접두사

| 접두사 | 실행 시점 | 주요 용도 | 주요 구성 위치 |
| --- | --- | --- | --- |
| `TRANSFORMS-<class>` | 인덱싱 | 원본 마스킹, 이벤트 폐기, 인덱스 라우팅, 메타데이터 변경 | 파싱 HF / Indexer |
| `REPORT-<class>` | 검색 | 재사용 가능한 정규표현식 및 구분자 기반 필드 추출 | Search Head |
| `LOOKUP-<class>` | 검색 | CSV, KV Store 등 룩업 정의를 사용한 자동 룩업 | Search Head |

`TRANSFORMS-`와 `REPORT-`의 우변에는 변환 스탠자 이름을 지정한다. `LOOKUP-`에는 룩업 정의 이름뿐 아니라 매칭할 필드도 필요하며, 출력할 필드를 지정할 수 있다. 참조 대상이 유효한 설정 범위에 존재해야 한다.

Splunk Enterprise 버전에 따라 인덱싱 시점 변환에 `RULESET-<class>`도 사용할 수 있다. 이 글에서는 일반적인 `TRANSFORMS-` 방식을 중심으로 설명한다.

### 2.2. props.conf 단독으로 정의하는 접두사 및 속성

| 접두사 / 속성 | 실행 시점 | 주요 용도 | 주요 구성 위치 |
| --- | --- | --- | --- |
| `EXTRACT-<class>` | 검색 | 이름 있는 캡처 그룹을 활용한 정규표현식 필드 추출 | Search Head |
| `SEDCMD-<class>` | 인덱싱 | sed 방식의 원본 문자열 치환 및 마스킹 | 파싱 HF / Indexer |
| `EVAL-<fieldname>` | 검색 | eval 표현식으로 계산 필드 생성 | Search Head |
| `FIELDALIAS-<class>` | 검색 | 기존 필드에 별칭 부여 | Search Head |
| `TIME_FORMAT`, `LINE_BREAKER` 등 | 인덱싱 | 시간 인식 형식과 이벤트 분리 기준 설정 | 파싱 HF / Indexer |

이러한 항목은 `props.conf`에서 직접 규칙을 정의하므로 해당 규칙을 위해 별도의 `transforms.conf`를 만들 필요가 없다. 다만 계산 필드나 별칭에서 사용하는 원본 필드는 검색 시점의 처리 순서와 의존 관계에 영향을 받을 수 있다.

`<class>`는 규칙을 구분하는 식별자다. `EVAL-<fieldname>`의 `<fieldname>`은 생성할 계산 필드 이름이라는 차이가 있다. 동일한 스탠자에서 서로 다른 규칙을 작성할 때는 설정 키가 중복되지 않도록 지정한다.

---

## 3. 코드로 비교해 보기

다음 예시는 독립적인 테스트 App의 `local/` 디렉터리에 설정한다고 가정한다. 각 예시에서 방법 A와 B는 동일한 목표를 달성하기 위한 대안이므로 **한 번에 한 가지 방식만 적용**하여 비교한다.

### 예시 1. 검색 시점 필드 추출: EXTRACT-와 REPORT-

다음 가상 애플리케이션 로그의 sourcetype은 `sample_app`이다. `user="..."` 안의 값을 `username` 필드로 추출하는 것이 목표다.

```text
2026-12-16 09:00:00 INFO user="sample_user" action="login" status=200
```

#### 방법 A. props.conf 단독 사용

```conf
# local/props.conf
[sample_app]
EXTRACT-get_user = user="(?<username>[^"]*)"
```

`EXTRACT-get_user`의 우변에 정규표현식을 직접 작성했다. 이름 있는 캡처 그룹 `(?<username>...)`으로 추출할 필드 이름을 지정하므로 별도의 변환 스탠자가 필요하지 않다.

#### 방법 B. transforms.conf 연계

```conf
# local/props.conf
[sample_app]
REPORT-get_user = extract_username_rule
```

```conf
# local/transforms.conf
[extract_username_rule]
REGEX = user="(?<username>[^"]*)"
```

`REPORT-get_user`는 `[extract_username_rule]`을 참조한다. 이 예시는 이름 있는 캡처 그룹을 사용하므로 검색 시점 변환에서 별도의 `FORMAT` 설정을 생략할 수 있다.

이름 없는 캡처 그룹을 사용한다면 다음처럼 필드 이름과 캡처 그룹 번호를 명시할 수도 있다.

```conf
[extract_username_rule]
REGEX = user="([^"]*)"
FORMAT = username::$1
```

두 방식의 예상 추출 결과는 다음과 같다.

| 필드 | 값 |
| --- | --- |
| `username` | `sample_user` |

테스트 인덱스에 예제 로그가 저장되었다면 검색으로 필드가 생성되는지 확인할 수 있다.

```spl
index=lab sourcetype=sample_app
| table _time username _raw
```

`lab`은 미리 생성하여 데이터를 수집한 가상의 테스트 인덱스다. 검색 시간 범위와 App의 지식 객체 공유 범위도 확인해야 한다.

### 예시 2. 인덱싱 시점 민감정보 마스킹: SEDCMD-와 TRANSFORMS-

로그가 저장되기 전에 인증 토큰의 값을 `****`로 치환하는 상황을 가정한다. 아래 토큰은 실제 인증정보가 아닌 예시용 문자열이다.

```text
2026-12-16 09:05:00 INFO user="sample_user" token=DUMMY_TOKEN_12345 status=200
```

#### 방법 A. props.conf 단독 사용

```conf
# local/props.conf
[sample_app]
SEDCMD-mask_token = s/(token=)[^\s]+/\1****/g
```

`(token=)`은 토큰의 키 부분을 캡처하며, `[^\s]+`는 공백이 나오기 전까지의 토큰 값을 매칭한다. `\1****`로 치환하면 키를 유지하면서 값만 가릴 수 있다. 마지막 `g`는 패턴과 일치하는 모든 부분에 치환을 적용하도록 지정한다.

#### 방법 B. transforms.conf 연계

```conf
# local/props.conf
[sample_app]
TRANSFORMS-mask_token = mask_token_rule
```

```conf
# local/transforms.conf
[mask_token_rule]
REGEX = ^(.*token=)[^\s]+(.*)$
FORMAT = $1****$2
DEST_KEY = _raw
```

| 설정 항목 | 역할 |
| --- | --- |
| `REGEX` | 이벤트 전체를 기준으로 토큰 앞뒤 문자열을 캡처 |
| `FORMAT` | 첫 번째 캡처 그룹, 마스킹 문자, 두 번째 캡처 그룹을 조합 |
| `DEST_KEY = _raw` | 조합한 결과를 이벤트 원문에 기록 |

`DEST_KEY = _raw`인 이 변환은 이벤트 원문을 `FORMAT`으로 구성한 값으로 교체한다. 따라서 토큰 앞뒤 내용을 캡처하여 보존해야 한다.

두 방식의 예상 결과는 다음과 같다.

```text
2026-12-16 09:05:00 INFO user="sample_user" token=**** status=200
```

이 예시는 토큰 값에 공백이 없고 한 줄 이벤트에 `token=`이 한 번 등장한다고 가정한다. 방법 B의 탐욕적 `.*` 패턴은 토큰이 여러 번 등장하는 이벤트에 그대로 적용하면 일부만 가릴 수 있다. 여러 토큰, 여러 줄 이벤트, 따옴표로 감싼 값 등 다양한 구조에서 마스킹 누락이 없는지 확인해야 한다.

마스킹 규칙은 새로 유입되는 이벤트에 적용된다. 기존에 저장된 원문을 제거하거나 다른 저장소에 존재하는 로그를 변경하는 기능은 아니다.

---

## 4. transforms.conf로 규칙을 분리하는 이유

단순한 추출이나 치환은 `EXTRACT-` 또는 `SEDCMD-`로 정의할 수 있다. 별도의 변환 스탠자를 사용하면 동일한 규칙을 여러 곳에서 재사용하거나 추가적인 처리 옵션을 지정할 수 있다.

### 4.1. 여러 sourcetype 간의 규칙 재사용

`web_log`, `app_log`, `api_log`처럼 서로 다른 sourcetype의 로그에서 동일한 형식으로 사용자 이름을 추출해야 한다면, 공통 규칙을 한 번 정의하고 필요한 대상에서 참조할 수 있다.

```conf
# local/props.conf
[web_log]
REPORT-common_user = extract_username_rule

[app_log]
REPORT-common_user = extract_username_rule

[api_log]
REPORT-common_user = extract_username_rule
```

```conf
# local/transforms.conf
[extract_username_rule]
REGEX = user="(?<username>[^"]*)"
```

정규표현식이 변경되면 공통 스탠자를 수정할 수 있다. 다만 해당 규칙을 참조하는 모든 sourcetype에 변경이 영향을 주므로, 각 로그 형식에서 추출 결과를 확인해야 한다.

### 4.2. 추가 처리 옵션과 데이터 흐름 제어

| 처리 목적 | 대표 설정 | 실행 시점 |
| --- | --- | --- |
| 불필요한 이벤트 폐기 | `DEST_KEY = queue`, `FORMAT = nullQueue` | 인덱싱 |
| 조건부 인덱스 라우팅 | `DEST_KEY = _MetaData:Index` | 인덱싱 |
| host 변경 | `DEST_KEY = MetaData:Host` | 인덱싱 |
| 구분자 기반 필드 추출 | `DELIMS`, `FIELDS` | 검색 |
| 반복 필드의 다중값 추출 | `MV_ADD = true` | 검색 |

앞의 세 가지 예시는 `TRANSFORMS-`와 연계하는 대표적인 인덱싱 시점 변환이다. 뒤의 두 가지는 `REPORT-`와 연계하는 검색 시점의 변환 옵션이다. 제품 버전과 요구사항에 따라 Ingest Actions, `RULESET-`, 구조화된 데이터 입력 설정 등의 다른 방법도 사용할 수 있다.

예를 들어 `HEALTHCHECK` 문구가 포함된 테스트 로그를 인덱싱하지 않는 규칙은 다음과 같이 정의할 수 있다.

```conf
# local/props.conf
[sample_app]
TRANSFORMS-drop_health = drop_healthcheck_events
```

```conf
# local/transforms.conf
[drop_healthcheck_events]
REGEX = (HEALTHCHECK)
DEST_KEY = queue
FORMAT = nullQueue
```

이 규칙과 매칭된 새 이벤트는 `nullQueue`로 전달되어 인덱싱되지 않는다. 실제 환경에서는 정상 로그가 포함되지 않는지 먼저 검증해야 한다. 이 예시의 넓은 문자열 매칭은 테스트 전용이며, 폐기된 이벤트는 Splunk 검색으로 복구할 수 없다. 운영 환경에는 필요한 보존 정책 및 승인 절차를 확인한 후 적용한다.

### 4.3. 대상 지정과 변환 로직의 분리 및 연쇄 실행

`props.conf`에서 변환 대상과 참조 관계를 확인하고 `transforms.conf`에서 각 규칙의 세부 동작을 관리할 수 있다.

```conf
# local/props.conf
[sample_app]
TRANSFORMS-pipeline = drop_healthcheck_events, mask_token_rule
```

이 예제는 앞에서 정의한 두 변환 스탠자가 모두 존재한다고 가정한다. 같은 `TRANSFORMS-` 설정의 쉼표 목록에 지정한 변환은 왼쪽부터 적용된다. 이벤트 폐기 여부와 원본 마스킹을 순서대로 처리하는 구성이며, 모든 규칙이 서로 독립적인 것은 아니므로 순서와 이전 규칙의 변경 결과를 고려해야 한다.

---

## 5. 실무 적용 시 체크포인트

### 5.1. 설정 파일 위치와 처리 노드 확인

관리자가 직접 변경하는 설정은 일반적으로 해당 App의 `local/` 또는 `system/local/`에 작성한다. Splunk나 App이 제공하는 `default/` 파일을 직접 수정하면 업그레이드 과정에서 덮어쓰일 수 있다. 자체 개발 App의 기본 설정을 패키징하거나 클러스터를 통해 배포하는 경우에는 해당 배포 방식의 설정 구조와 우선순위를 따라야 한다.

인덱싱 시점 규칙은 실제 파싱 노드에, 검색 시점 규칙은 올바른 App과 검색 환경에 배치한다.

### 5.2. btool로 병합 설정 확인

설정 변경 후 해당 Splunk 인스턴스에서 다음 명령으로 스탠자와 설정의 출처를 확인한다.

```bash
/opt/splunk/bin/splunk btool props list sample_app --debug
/opt/splunk/bin/splunk btool transforms list mask_token_rule --debug
```

`btool`은 디스크에 저장된 설정을 기준으로 병합 결과를 보여준다. 현재 실행 중인 프로세스에 변경 사항이 적용되었는지까지 보장하지는 않는다.

### 5.3. 재시작 또는 리로드 필요 여부 확인

검색 시점 필드 추출 설정은 일반적으로 새 검색을 실행할 때 반영되므로 서비스 재시작이 필요하지 않다. 인덱싱 시점 설정은 처리 노드, 데이터 입력 방식, 클러스터 구성과 제품 버전에 따라 리로드 또는 재시작 절차가 다르다.

예를 들어 일부 인덱서 구성에서는 설정 리로드로 반영할 수 있으며, 인덱서 클러스터에서는 Cluster Manager를 통한 설정 배포 절차를 사용한다. 적용 환경에 맞는 공식 문서를 확인하고 필요한 경우 승인된 작업 시간에 재시작한다.

### 5.4. 실제 데이터 처리 결과 확인

설정이 반영된 후 가상 로그로 필드 추출값과 마스킹된 원문을 검증한다. 인덱싱 시점 필터링은 정상 이벤트가 유지되고 폐기 대상만 제외되는지 확인한다. 기존 인덱싱 데이터와 신규 데이터를 구분하여 테스트해야 한다.

## 참고 자료

- [Splunk Docs — props.conf 설정 명세](https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/props.conf)
- [Splunk Docs — transforms.conf 설정 명세](https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/transforms.conf)
- [Splunk Docs — Anonymize data](https://help.splunk.com/en/splunk-enterprise/get-started/get-data-in/10.6/configure-event-processing/anonymize-data)
- [Splunk Docs — Configure advanced extractions with field transforms](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.4/use-the-configuration-files-to-configure-field-extractions/configure-advanced-extractions-with-field-transforms)
- [Splunk Docs — Route and filter data](https://help.splunk.com/en/splunk-enterprise/forward-and-process-data/forwarding-and-receiving-data/9.4/perform-advanced-configuration/route-and-filter-data)
- [Splunk Docs — Configuration file precedence](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/administer-splunk-enterprise-with-configuration-files/configuration-file-precedence)
- [Splunk Docs — When to restart Splunk Enterprise after a configuration file change](https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/10.2/administer-splunk-enterprise-with-configuration-files/when-to-restart-splunk-enterprise-after-a-configuration-file-change)
- [Splunk Docs — Use btool to troubleshoot configurations](https://help.splunk.com/en/splunk-enterprise/administer/troubleshoot/10.6/first-steps/use-btool-to-troubleshoot-configurations)

## 관련 글

- [\[Splunk\] 데이터 처리 흐름과 주요 설정 파일](/posts/02-splunk/splunk-data-flow-and-conf-files/)
- [\[Regex\] 로그 필드 추출을 위한 정규표현식 기초](/posts/01-it-fundamentals/regex-log-field-extraction-pitfalls/)
