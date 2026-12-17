---
title: "Splunk 설정 파일 병합 원리와 적용 우선순위"
description: "스탠자 속성 단위 설정 병합, Global Context와 App/User Context의 적용 우선순위, 클러스터 배포, Web 저장 위치, btool 검증과 Config Explorer 운영 기준을 정리한다."
category: 00-splunk-learning
publishedAt: "2026-12-17T16:58:00+09:00"
chapter: 5
section: 1
tags: [Splunk, SplunkConfiguration, ConfPrecedence, btool, ConfigExplorer, IndexerCluster]
draft: false
---

## 개요

Splunk 운영 중 설정 파일을 수정했는데 의도한 대로 동작하지 않는 경우에는 다른 경로의 설정이 우선 적용되었는지, 올바른 인스턴스에 배치했는지, 실행 중인 프로세스에 변경 사항이 반영되었는지부터 점검한다.

Chapter 05의 첫 번째 편에서는 설정 파일의 병합 원리, 컨텍스트에 따른 우선순위, Splunk Web의 저장 위치, `btool`을 이용한 설정 검증과 Config Explorer 활용법을 다룬다. Splunk Enterprise 10.6 공식 문서를 기준으로 설명하며, 이후 실습은 가상의 인증 로그 분석 환경(linux, windows, vpn 인덱스)을 중심으로 이어진다. 명령어와 출력은 학습용 예시이며 운영 환경에서 실행한 결과는 아니다.

---

## 1. .conf 파일의 구조와 병합 원리

Splunk의 수집, 파싱, 저장, 검색 등 많은 기능은 `$SPLUNK_HOME/etc/` 아래의 텍스트 설정 파일(.conf)로 제어된다. 일반적인 설정 파일은 대괄호로 표시하는 스탠자(Stanza)와 그 아래의 속성(Key) 및 값(Value)으로 구성된다.

### 1.1. 스탠자 속성 단위 병합

동일한 이름의 설정 파일은 system/default, system/local, 여러 App의 default 및 local에 동시에 존재할 수 있다. Splunk는 같은 스탠자의 속성을 병합하고, 충돌하는 속성에는 해당 컨텍스트에서 우선순위가 높은 값을 적용한다. 충돌하지 않는 속성은 낮은 우선순위 파일에서도 유지된다.

![Splunk 설정 파일의 속성 단위 병합과 btool 추적 구조](/images/splunk/ch05-5-1-conf-precedence-fig01.svg)

*그림 1. 두 `inputs.conf` 파일에서 index 속성만 충돌하고 나머지 속성은 유지되는 과정. `btool` 출력은 속성별 출처를 간략화해 표현했다.*

Linux 인증 로그를 수집하는 App의 기본 설정과 현장 설정이 다음과 같다고 가정한다.

~~~ini
# etc/apps/auth_inputs/default/inputs.conf
[monitor:///var/log/secure]
disabled = false
index = main
sourcetype = linux_auth
~~~

~~~ini
# etc/apps/auth_inputs/local/inputs.conf
[monitor:///var/log/secure]
index = linux
~~~

다른 충돌 설정이 없다면 두 파일에서 명시한 속성의 병합 결과는 다음과 같다.

~~~ini
[monitor:///var/log/secure]
disabled = false
index = linux
sourcetype = linux_auth
~~~

local에 index만 작성하면 default에 있는 disabled와 sourcetype은 유지된다. 시스템의 공통 기본값 등은 실제 병합 결과에 추가될 수 있다. 또한 서로 다른 스탠자가 하나의 이벤트나 입력에 동시에 해당하는 경우에는 각 파일의 별도 스탠자 매칭 규칙도 확인해야 한다. 예를 들어 `props.conf`의 source, host, sourcetype 스탠자 간 우선순위는 디렉터리 우선순위와 구분된다.

### 1.2. default와 local 작성 원칙

운영 중 Splunk 또는 외부 App이 제공한 기본 설정을 직접 수정하면 업그레이드 시 변경 사항이 사라질 수 있다. 변경할 속성만 local에 작성하면 기본값과 현장 설정을 분리할 수 있다.

| 작업 상황 | 권장 작성 위치 | 이유 |
| :--- | :--- | :--- |
| Splunk 시스템 설정 변경 | `etc/system/local` 또는 적절한 관리 App | 기본 파일의 업데이트에 따른 변경 유실 방지 |
| 설치된 외부 App·TA 변경 | 해당 App의 local 또는 충돌을 검토한 별도 관리 App | 기본 설정과 사용자 변경 분리 |
| 자체 App 개발 및 패키징 | 자체 App의 default | 배포 기준 설정 제공 |
| 고객사별 예외 적용 | 해당 App의 local 또는 중앙 배포 원본 | 현장 설정의 독립 관리 |

일반적인 업그레이드는 local을 보존하도록 설계되어 있지만, App 삭제·재설치, 배포 정책, SHC의 push mode 등에 따라 파일이 교체될 수 있다. 중앙 관리 환경에서는 실제 배포 원본을 수정하고 백업 및 변경 이력을 관리한다. 전체 기본 파일을 local로 복사하면 의도하지 않게 새로운 기본값까지 가릴 수 있으므로 필요한 속성만 작성한다.

---

## 2. 설정 파일 적용 우선순위

Splunk의 기본 설정 컨텍스트는 Global Context와 App/User Context 두 가지다. Indexer Cluster의 Peer Node에서는 Global Context에 `peer-apps` 계층이 추가된다. 다음 우선순위는 동일한 스탠자와 속성이 충돌할 때 적용된다.

![일반 인스턴스, Indexer Cluster Peer Node 및 App/User Context의 설정 우선순위](/images/splunk/ch05-5-1-conf-precedence-fig02.svg)

*그림 2. 두 컨텍스트와 클러스터 Peer Node의 확장된 Global Context를 비교한 개념도.*

### 2.1. Global Context

수집·전송·인덱싱·서버 설정처럼 현재 사용자나 App에 의존하지 않는 동작에 적용된다. `inputs.conf`, `outputs.conf`, `indexes.conf`, `server.conf`, `deploymentclient.conf`가 대표적이다.

| 순위 | `$SPLUNK_HOME` 기준 경로 |
| :--- | :--- |
| 1 | `etc/system/local/` |
| 2 | `etc/apps/〈app〉/local/` |
| 3 | `etc/apps/〈app〉/default/` |
| 4 | `etc/system/default/` |

같은 계층에서 App 간 충돌이 있으면 이름 정렬 규칙을 적용한다. 모든 App의 local 계층은 App의 default 계층보다 우선한다.

### 2.2. Indexer Cluster Peer Node의 Global Context

Cluster Manager(CM)의 `etc/manager-apps/`에 공통 설정을 구성하고 검증된 번들을 Peer Node로 배포한다. Peer Node에는 `etc/peer-apps/` 아래에 배포된 설정이 저장된다. 이전 버전의 명칭은 `master-apps` 및 `slave-apps`이다.

| 순위 | Peer Node의 `$SPLUNK_HOME` 기준 경로 |
| :--- | :--- |
| 1 | `etc/peer-apps/〈app〉/local/` |
| 2 | `etc/system/local/` |
| 3 | `etc/apps/〈app〉/local/` |
| 4 | `etc/peer-apps/〈app〉/default/` |
| 5 | `etc/apps/〈app〉/default/` |
| 6 | `etc/system/default/` |

`peer-apps`의 local 속성은 Peer Node의 system/local보다 우선하지만, `peer-apps`의 default 속성은 system/local 및 apps/local보다 낮다. `peer-apps`는 CM의 다음 번들 배포에 의해 교체될 수 있으므로 Peer Node에서 직접 편집하지 않는다. 공통 `_cluster` 디렉터리도 이름 정렬 규칙의 영향을 받는다. 예를 들어 대문자로 시작하는 App은 `_cluster`보다 앞서고, `_cluster`는 소문자로 시작하는 App보다 앞선다.

### 2.3. App/User Context

검색 시점 필드 처리 및 지식 객체(Knowledge Object)처럼 사용자와 현재 App에 따라 적용 범위가 달라지는 설정에 사용한다. `savedsearches.conf`, `eventtypes.conf`, `tags.conf`, `macros.conf`, `datamodels.conf` 등이 대표적이다.

| 순위 | `$SPLUNK_HOME` 기준 경로 또는 범위 |
| :--- | :--- |
| 1 | `etc/users/〈user〉/〈current_app〉/local/` 등 현재 사용자의 설정 |
| 2 | `etc/apps/〈current_app〉/local/` |
| 3 | `etc/apps/〈current_app〉/default/` |
| 4 | 다른 App의 Global 공유 설정(각 App의 local → default) |
| 5 | `etc/system/local/` |
| 6 | `etc/system/default/` |

현재 App의 default도 다른 App의 local보다 우선한다. 다른 App의 설정은 역 사전식으로 App을 선택한 뒤 각 App의 local과 default를 평가한다. 예를 들어 app_b와 app_a만 있다면 `app_b/local` → `app_b/default` → `app_a/local` → `app_a/default` 순서다. 실제 지식 객체의 사용 가능 여부에는 metadata의 공유 범위와 사용자 권한도 영향을 준다.

`props.conf`와 `transforms.conf`는 인덱싱 시점의 파싱·라우팅에 사용될 때 Global Context를, 검색 시점의 필드 추출·정규화에 사용될 때 App/User Context를 따른다. 같은 파일 이름만 보고 우선순위를 결정해서는 안 된다.

### 2.4. 동일 계층의 App 이름 정렬 규칙

| 구분 | 정렬 방향 | 예시 |
| :--- | :--- | :--- |
| Global Context | 사전식 순서 | app_a > app_b |
| App/User Context(다른 App 간) | 역 사전식 순서 | app_b > app_a |

Global Context에서는 숫자가 문자보다 앞서고, 대문자가 소문자보다 앞선다. 숫자도 수치 크기가 아닌 문자열로 비교한다. 예를 들어 app10은 app2보다 먼저 평가된다. App/User Context에서는 반대 순서가 적용되며 현재 App의 우선순위가 다른 App보다 높다. 특수문자는 단순한 ASCII 가정만으로 일반화하지 않는다.

`000_override`나 `zzz_override` 같은 이름은 특정 컨텍스트에서 충돌을 조정할 때 사용되기도 한다. 하지만 App 이름 변경은 배포 및 객체 참조에 영향을 줄 수 있으므로 기존 App의 이름을 임의로 바꾸기보다 설정 출처와 공유 범위를 검증하고 충돌을 최소화한다.

---

## 3. Splunk Web 설정 저장 위치와 인스턴스별 적용 기준

### 3.1. Web UI에서 생성한 설정의 저장 경로

Web에서 저장한 지식 객체의 소유권 및 공유 범위에 따라 저장 위치가 달라진다. 다음은 일반적인 위치이며 설정 종류, 저장 대상 App, 기존 설정 및 REST 엔드포인트에 따라 달라질 수 있다.

| 범위 | 일반적인 위치 | 예시 |
| :--- | :--- | :--- |
| Private | `etc/users/〈username〉/〈app〉/local/` | 개인 Report, 필드 추출 |
| App / Global | `etc/apps/〈app〉/local/` | 공유 Alert, Event Type, Tag, Macro |
| System | `etc/system/local/` 등 | 서버 설정 등 시스템 범위 설정 |

공유 범위가 Global이라는 것은 다른 App에서도 객체를 사용할 수 있다는 의미이며 Global Context 자체와 동일한 개념은 아니다. 지식 객체의 소유권과 권한은 `metadata/local.meta` 등의 메타데이터에서도 관리된다.

| Web 설정 항목 | 관련 파일 | 비고 |
| :--- | :--- | :--- |
| Report, Alert | `savedsearches.conf` | Alert Action 종류의 정의는 `alert_actions.conf` |
| Field Extraction | `props.conf`, `transforms.conf` | `EXTRACT-` 단독, `REPORT-` 연계 |
| Field Alias, Calculated Field | `props.conf` | `FIELDALIAS-`, `EVAL-` |
| Event Type / Tag | `eventtypes.conf` / `tags.conf` | 이벤트 분류 |
| Lookup Definition / KV Store | `transforms.conf` / `collections.conf` | CSV 본체는 lookups/ |
| Search Macro / Custom Command | `macros.conf` / `commands.conf` | 명령어 스크립트는 bin/ |
| Data Model | `datamodels.conf` + `data/models/*.json` | 구조는 JSON, 가속화 설정은 conf |

인덱스를 Web에서 생성하는 경우에도 대상 App과 기존 설정 위치에 따라 저장 파일이 결정될 수 있다. 생성 후 `btool` 또는 해당 객체의 App 및 소유자 정보를 확인한다.

### 3.2. 인스턴스별 배치와 변경 사항 반영

| 설정 유형 | 대표 파일 | 적용 위치 | 변경 후 반영 |
| :--- | :--- | :--- | :--- |
| 수집·전송 | `inputs.conf`, `outputs.conf`, `deploymentclient.conf` | 실제 입력·전송 노드(UF, HF, 필요시 Enterprise) | 직접 편집 시 일반적으로 재시작 검토; 입력 방식과 API에 따라 리로드 가능 |
| 인덱싱 시점 파싱 | `props.conf`, `transforms.conf` | 해당 데이터를 처음 파싱하는 HF 또는 Indexer; 구조화 입력의 예외 확인 | 설정과 배포 방식에 따라 리로드 또는 재시작 |
| 저장소·보존 정책 | `indexes.conf` | Indexer, 클러스터는 CM 번들 | 속성에 따라 리로드 또는 롤링 재시작 |
| 검색 시점 지식 객체 | `props.conf`, `transforms.conf`, `eventtypes.conf`, `tags.conf`, `savedsearches.conf`, `macros.conf` | Search Head | 대부분 새 검색에서 반영; 일부 엔드포인트 또는 스케줄러 변경은 별도 리로드·재시작 검토 |

Forwarder에서 데이터를 수신하는 Indexer는 index-time `props.conf` 및 `transforms.conf` 변경을 리로드할 수 있다. 클러스터에서는 CM 번들 적용 시 자동 리로드되는 경우가 있고, 독립 Indexer는 별도 리로드가 필요할 수 있으며 Forwarder의 auto-LB 주기가 지난 뒤 효과가 나타날 수 있다. HF의 직접 설정 변경은 재시작을 검토한다. 인덱싱 시점 필드나 타임스탬프 관련 변경은 해당 설정 명세와 버전의 재시작 지침을 확인해야 한다. 변경된 파싱 규칙이 이미 인덱싱된 원본 이벤트를 자동으로 다시 처리하지는 않는다.

검색 시점 필드 추출, 태그, Lookup 등은 일반적으로 새 검색 시 설정을 다시 읽는다. SHC에서 Web, CLI 또는 REST API를 통해 변경한 일부 지식 객체는 런타임 복제를 통해 멤버로 전달되지만 모든 설정이 복제되지는 않는다. 파일 기반 App 및 비복제 설정은 Deployer에서 관리하고, 분산 검색 피어에서 필요한 검색 시점 설정은 Knowledge Bundle을 통해 전달한다. Deployment Server 관리 대상의 설정은 배포 원본에서 변경하고 App 재시작 정책을 확인한다.

---

## 4. 실습 및 `btool` 검증

### 4.1. 인증 로그 수집 설정의 병합 확인

테스트 전용 UF에서 Splunk 실행 계정 또는 승인된 관리 계정으로 수행한다. 운영 중인 인증 로그를 바로 수집하거나 기존 App을 덮어쓰지 않도록, 아래 실습은 새로운 App과 격리된 샘플 로그 경로를 사용한다. 1절과 같은 병합 원리를 확인하되 실제 수집은 `disabled = true`로 비활성화한다. SPLUNK_HOME 환경 변수가 올바른지 확인한다.

~~~bash
: "${SPLUNK_HOME:?SPLUNK_HOME을 지정하세요}"
test -x "$SPLUNK_HOME/bin/splunk" || exit 1
app="$SPLUNK_HOME/etc/apps/demo_auth_precedence"
mkdir "$app" || exit 1
mkdir "$app/default" "$app/local" || exit 1

cat > "$app/default/inputs.conf" <<'EOF'
[monitor:///tmp/demo_auth_precedence.log]
disabled = true
index = main
sourcetype = linux_auth
EOF

cat > "$app/local/inputs.conf" <<'EOF'
[monitor:///tmp/demo_auth_precedence.log]
index = linux
EOF

"$SPLUNK_HOME/bin/splunk" btool inputs list \
  "monitor:///tmp/demo_auth_precedence.log" --debug
~~~

예상 출력 중 관심 속성만 발췌하면 다음과 같다. 경로와 추가 속성은 환경에 따라 다를 수 있으며 스탠자 헤더 자체의 출처는 검증 대상에서 제외한다.

~~~text
.../demo_auth_precedence/default/inputs.conf  disabled = true
.../demo_auth_precedence/local/inputs.conf    index = linux
.../demo_auth_precedence/default/inputs.conf  sourcetype = linux_auth
~~~

disabled와 sourcetype은 default, index는 local에서 가져오는 것을 확인한다. 이 단계에서는 입력을 활성화하거나 Splunk를 재시작할 필요가 없다. 실습 이후에는 자신이 만든 App임을 확인하고 승인된 절차에 따라 제거한다.

실제 수집까지 검증하려면 테스트 Indexer에 linux 이벤트 인덱스를 먼저 생성하고 수신·포워딩·파일 읽기 권한을 확인한다. 테스트 로그만 사용하고 local에 `disabled = false`를 추가한 다음 해당 입력의 재시작 또는 리로드 절차를 따른다. 고유 식별 문자열이 있는 현재 시각의 샘플 인증 로그를 작성하고 Search Head에서 검색한다.

~~~spl
index=linux sourcetype=linux_auth source="/tmp/demo_auth_precedence.log" earliest=-15m
| table _time host source sourcetype _raw
~~~

`btool`의 병합 검증과 실제 이벤트 유입 검증은 서로 다른 단계다. 운영 서버의 `/var/log/secure`를 수집하려면 해당 파일의 읽기 권한과 중복 입력, 개인정보 및 수집 승인 여부를 별도로 확인한다.

### 4.2. 실무 필수 `btool` 명령어

다음 명령은 해당 설정이 배치된 노드에서 실행한다. `savedsearches.conf` 및 검색 시점 `props.conf`는 주로 Search Head에서 확인한다.

~~~bash
# 전체 props.conf 병합 결과와 출처
"$SPLUNK_HOME/bin/splunk" btool props list --debug

# 특정 스탠자
"$SPLUNK_HOME/bin/splunk" btool props list linux_auth --debug

# 특정 App Context
"$SPLUNK_HOME/bin/splunk" btool props list linux_auth --app=search --debug

# 저장된 검색
"$SPLUNK_HOME/bin/splunk" btool savedsearches list --app=search --debug

# 개인 설정 확인 (app과 user를 함께 지정)
"$SPLUNK_HOME/bin/splunk" btool savedsearches list --app=search --user=admin --debug

# 설정 오류 점검
"$SPLUNK_HOME/bin/splunk" btool check
~~~

### 4.3. `btool`의 한계

| 한계 | 실무 확인 사항 |
| :--- | :--- |
| 디스크의 병합 결과 | 재시작이나 리로드가 필요한 변경도 출력되므로 실행 중 설정을 별도 검증 |
| App Context | `--app`은 메타데이터 상속을 고려하지 않아 타 App의 상속 설정을 잘못 표시할 수 있음 |
| User Context | `--user`는 `--app`과 함께 사용하며 지식 객체 권한을 평가하지 않음 |
| 파일 읽기 권한 | 실행 계정이 읽지 못하는 설정 파일은 결과에 누락될 수 있음 |
| 분석 범위 | list는 한 종류의 conf 파일을 조회하며 파일 간 연계 동작을 보장하지 않음 |

`btool check`는 설정 오류나 명세에 맞지 않는 속성을 찾는 데 도움이 되지만 모든 설정 오류, 중복, 정규표현식 동작 및 서비스 상태를 검증하는 도구는 아니다. Settings → All configurations 또는 해당 지식 객체 메뉴에서 App, 소유자, 공유 범위 및 Role 권한을 확인한다.

---

## 5. Web UI 설정 관리 도구: Config Explorer

Config Explorer는 Splunkbase에서 제공되는 Chris Younger의 개발자 지원(Developer Supported) App이다. Splunk가 직접 지원하는 공식 제품 기능으로 간주해서는 안 된다. SSH 접근이 제한된 승인된 테스트 환경에서 설정을 조회하거나 비교할 때 유용하다.

| 주요 기능 | 활용 |
| :--- | :--- |
| 파일 탐색·구문 강조 | 설정 파일 구조와 내용을 조회 |
| Web 기반 `btool` | 속성별 병합 결과와 출처 확인 |
| Diff | 파일 간 차이 비교 |
| .spec 조회 및 자동 완성 | 설치 버전의 설정 명세 확인 |
| 파일 편집 | 기본 저장 기능 비활성화; 승인 후 제한적으로 활성화 |

이 App은 Splunk 서비스 계정의 파일 접근 권한을 상속하고 민감한 설정 파일의 조회를 자체적으로 제한하지 않는다. 개발자 문서에서는 `admin_all_objects` capability를 요구하며 Search Head Cluster에서는 변경 사항이 멤버 간 동기화되지 않기 때문에 사용하지 말 것을 경고한다. 파일 편집만으로 실행 중 설정이 자동 갱신되지도 않는다. 클러스터 설정은 CM 또는 Deployer의 공식 변경 절차를 사용한다.

고객사에 설치하기 전 호환성, 보안 정책, 코드 검토 및 설치 승인을 확인한다. 가능하면 읽기 전용 설정(write_access = false, hide_settings = true)을 유지하고 접근 계정과 감사 로그를 관리한다. 기본 감사 로그는 index=_internal source="*`config_explorer.log`"에서 확인할 수 있으나 해당 내부 로그가 수집되는 환경이어야 한다.

- [Config Explorer — Splunkbase](https://splunkbase.splunk.com/app/4353)
- [Config Explorer 개발자 문서 및 보안 경고](https://github.com/ChrisYounger/config_explorer)

---

## 6. 설정 변경 및 장애 대응 체크리스트

1. 어떤 설정 파일을 수정해야 하는가? 기능에 맞는 파일과 설치 버전의 .spec을 확인하고, 운영 중 제공된 default 대신 관리 대상 local 또는 중앙 배포 원본을 사용한다.
2. 어떤 스탠자와 속성을 사용했는가? 백업본과 `diff -u`로 비교하고 `btool check`를 수행한다.
3. 어느 인스턴스에 적용했는가? 실제 수집·파싱·인덱싱·검색 역할에 맞는 위치와 중앙 배포 원본을 확인한다.
4. 변경 후 재시작이 필요한가? 파일 종류, 속성, 버전 및 변경 방식별 재시작·리로드 지침을 확인한다. 클러스터는 번들 검증과 롤링 절차를 따른다.
5. 정상 적용을 어떻게 검증하는가? `btool --debug`로 병합값과 출처를 확인하고 실제 수집 또는 새 검색 결과로 교차 검증한다.
6. 여전히 동작하지 않는다면? 상위 설정 충돌, 스탠자 매칭, 파일 권한, 지식 객체 공유 범위 및 Role 권한, 서비스 상태를 확인하고 `$SPLUNK_HOME/var/log/splunk/splunkd.log`와 필요한 내부 로그를 점검한다.

---

## 핵심 내용 정리

Splunk의 설정 파일은 동일 스탠자의 속성 단위로 병합된다. Global Context와 App/User Context의 적용 순서는 서로 다르며 Indexer Cluster Peer Node에는 별도의 `peer-apps` 계층이 추가된다. 운영 설정은 적절한 local 또는 중앙 관리 원본에서 관리하고 `btool --debug`로 디스크상의 설정과 출처를 검증한 뒤 실제 서비스 동작까지 확인한다.

다음 절에서는 설정 파일을 기능 및 배포 단위로 묶는 Splunk App과 Add-on(TA)의 구조 및 지식 객체 공유 범위를 살펴본다.

**관련 글:** [Splunk 분산 환경의 관리 서버](/posts/00-splunk-learning/ch02-2-4-management-servers/)

## 참고 자료

- [Configuration file precedence — Splunk Enterprise 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/administer-splunk-enterprise-with-configuration-files/configuration-file-precedence)
- [Configuration file directories](https://help.splunk.com/?resourceId=Splunk_Admin_Configurationfiledirectories)
- [About configuration files — 9.4](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/9.4/administer-splunk-enterprise-with-configuration-files/about-configuration-files)
- [Use btool to troubleshoot configurations — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/troubleshoot/10.6/first-steps/use-btool-to-troubleshoot-configurations)
- [When to restart Splunk Enterprise after a configuration file change — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/administer-splunk-enterprise-with-configuration-files/when-to-restart-splunk-enterprise-after-a-configuration-file-change)
- [Update common peer configurations and apps — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.6/configure-the-peers/update-common-peer-configurations-and-apps)
- [How configuration changes propagate across the search head cluster — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/update-search-head-cluster-members/how-configuration-changes-propagate-across-the-search-head-cluster)
- [Config Explorer — Splunkbase](https://splunkbase.splunk.com/app/4353)
- [Config Explorer — Developer repository](https://github.com/ChrisYounger/config_explorer)
