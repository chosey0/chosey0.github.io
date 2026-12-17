---
title: "Splunk App과 Add-on(TA)의 구조 및 지식 객체 공유 범위"
description: "Splunk App과 Add-on의 디렉터리 구조, app.conf와 metadata의 역할, Private·App·Global 공유 범위 및 ACL, 분산 환경별 배포 기준을 인증 로그 분석 실습과 함께 정리한다."
category: 00-splunk-learning
publishedAt: "2026-12-17T16:59:00+09:00"
chapter: 5
section: 2
tags: [Splunk, SplunkApp, TechnologyAddon, KnowledgeObject, Metadata, RBAC]
draft: false
---

## 개요

[이전 편](/posts/00-splunk-learning/ch05-5-1-conf-precedence/)에서는 Splunk 설정 파일의 병합 원리와 적용 우선순위를 학습했다. 수십 개의 데이터 소스와 분석 규칙을 모두 `etc/system/local/`에 작성하면 설정의 출처와 책임 범위를 관리하기 어렵다. 분산 환경에서는 서버 역할별 배포와 변경 이력 관리도 복잡해진다.

Splunk App과 Add-on은 설정 파일, 참조 테이블, 스크립트, 대시보드를 목적에 따라 묶어 관리하고 배포하는 단위다. App 내부에서 만든 지식 객체(Knowledge Object)는 공유 범위와 역할 기반 권한(RBAC)을 통해 다른 사용자나 App에서 사용할 수 있도록 제어한다.

이 글에서는 App과 Add-on의 구조, `app.conf`, `metadata/*.meta`, 공유 범위, 분산 환경 배포 위치 및 검증 방법을 다룬다. Splunk Enterprise 10.6 문서를 기준으로 설명하며, Chapter 05 공통 실습인 가상의 Linux·Windows·VPN 인증 로그 분석 환경을 사용한다. 설정과 출력은 학습용 예시이며 실제 운영 서버에서 실행한 결과는 아니다.

---

## 1. Splunk App과 Add-on의 개념

### 1.1. Splunk App

**Splunk App**은 특정 업무를 지원하기 위한 설정 파일(.conf), Report, Alert, Field, Lookup, Event Type, Tag, Data Model, Dashboard, 실행 스크립트 등을 묶을 수 있는 패키지다.

App은 관리·배포 단위이면서 검색을 실행하는 컨텍스트이기도 하다. 고객사별 설정을 App 단위로 관리하면 Deployment Server, Cluster Manager, Deployer 등으로 필요한 노드에 배포할 수 있다. UI를 제공하는 App에서는 사용자가 해당 업무에 필요한 화면과 분석 기능을 이용한다.

### 1.2. App과 Add-on(TA)의 차이

Add-on은 Splunk 또는 다른 App의 기능을 확장하는 App의 한 유형이다. 그중 데이터 수집 및 정규화를 지원하는 패키지는 실무에서 Technology Add-on(TA)이라고 자주 부른다. 동일한 패키지 구조와 설치 체계를 사용하므로 UI 노출 여부만으로 App과 TA를 구분할 수 없다.

| 비교 항목 | 분석 App | 데이터 소스용 Add-on(TA) |
| :--- | :--- | :--- |
| 핵심 목적 | 분석·시각화·탐지 기능 제공 | 데이터 수집, 파싱, 정규화 지원 |
| Web UI | 대시보드 및 메뉴 제공 가능 | 화면이 없거나 설정용 화면을 제공할 수 있음 |
| 수집 설정 | 필요에 따라 포함 | 입력 기능을 지원하는 경우 포함 |
| 필드 및 CIM 매핑 | 필요에 따라 포함 | 데이터 정규화의 주요 구성 요소 |
| 설치 계층 | 주로 Search Head, 제품에 따라 다른 계층도 필요 | 지원되는 UF, HF, Indexer, Search Head |
| 대표 예시 | Splunk Enterprise Security, 자체 인증 분석 App | Splunk Add-on for Unix and Linux, Splunk Add-on for Microsoft Windows |

TA에서 로그의 수집 규칙과 검색 시점 필드를 관리하고 분석 App에서 이를 활용하면 여러 분석 서비스가 공통 정규화 규칙을 재사용할 수 있다. 이때 필요한 지식 객체의 공유 범위, 의존 App, 원본 데이터 접근 권한을 함께 검토한다. TA를 분리했다고 해서 데이터 중복 수집이나 설정 충돌이 자동으로 방지되는 것은 아니다.

---

## 2. App 디렉터리 구조와 구성 파일

일반적으로 설치된 App과 TA는 `$SPLUNK_HOME/etc/apps/<app_name>/` 아래에 위치한다. Indexer Cluster에는 `peer-apps/`와 같은 별도 관리 경로도 존재한다. 아래 디렉터리는 필요한 기능에 따라 구성한다.

![App 디렉터리 구조와 계층별 배포 아키텍처](/images/splunk/ch05-5-2-app-ta-ko-scope-fig01.svg)

*그림 1. App의 주요 디렉터리와 Deployment Server, Cluster Manager, Deployer의 배포 대상.*

~~~text
$SPLUNK_HOME/etc/apps/auth_analytics/
├── default/
│   ├── app.conf
│   ├── props.conf
│   ├── eventtypes.conf
│   ├── tags.conf
│   └── data/
│       ├── ui/
│       │   ├── views/
│       │   │   └── auth_home.xml
│       │   └── nav/
│       │       └── default.xml
│       └── models/
├── local/
│   ├── app.conf
│   ├── props.conf
│   └── savedsearches.conf
├── lookups/
│   └── asset_list.csv
├── metadata/
│   ├── default.meta
│   └── local.meta
└── bin/
    └── custom_notify.py
~~~

| 디렉터리 | 주요 역할 | 운영 관리 기준 |
| :--- | :--- | :--- |
| `default/` | 패키지의 기본 설정과 UI·모델 정의 | 설치된 외부 App의 기본 설정은 직접 수정하지 않음 |
| `local/` | 운영 환경의 변경 설정 | 일반적인 업그레이드에서 보존되지만 배포 정책에 따라 교체 가능 |
| `lookups/` | CSV Lookup 파일 | Lookup Definition 및 권한과 함께 관리 |
| `metadata/` | 지식 객체 소유자, ACL, 공유 범위 | 기본 정책과 운영 변경 정책을 구분 |
| `bin/` | Scripted Input, Custom Search Command, Alert Action 스크립트 | 실행 방식에 맞는 읽기·실행 권한 및 의존성 확인 |

대시보드와 메뉴 정의는 `default/data/ui/` 또는 `local/data/ui/`에, Data Model 구조의 JSON은 해당 설정 계층의 `data/models/`에 저장될 수 있다. Dashboard Studio 정의도 대시보드 파일에 포함될 수 있다. 이미지나 CSS, JavaScript 등의 정적 리소스에는 `appserver/static/` 등을 사용한다.

### 2.1. app.conf의 주요 스탠자

`app.conf`는 App의 정보, 설치 상태 및 UI 동작을 제어한다. 다음은 별도 초기 설정이 없는 자체 학습용 App의 예시다.

~~~ini
# etc/apps/auth_analytics/default/app.conf
[install]
is_configured = true
state = enabled
build = 1

[ui]
is_visible = true
label = Authentication Analytics

[launcher]
author = Splunk Lab
description = Authentication log analysis lab
version = 1.0.0

[package]
id = auth_analytics
check_for_updates = false
~~~

| 스탠자 및 속성 | 의미 |
| :--- | :--- |
| `[install] state` | App 활성화 상태. 비활성화된 App의 설정은 무시됨 |
| `[install] is_configured` | App의 별도 초기 설정을 완료했는지 표시 |
| `[install] build` | 양의 정수인 빌드 번호. 새 릴리스에서는 버전과 함께 갱신 |
| `[ui] is_visible` | Splunk Web에서 App을 탐색할 수 있는지 제어 |
| `[ui] label` | 사용자에게 표시되는 App 이름 |
| `[launcher] version` | App 버전 |
| `[package] id` | 패키지 식별자 |
| `[package] check_for_updates` | Splunkbase 업데이트 확인 여부 |

`is_visible = false`는 UI를 숨기는 설정이다. 입력이나 검색 시점 필드 추출을 비활성화하지 않는다. 반대로 `is_visible = true`인 App이 실제로 Splunk Web에서 열리려면 최소 한 개의 View가 필요하고 사용자의 접근 권한도 충족해야 한다.

`state = disabled`는 App 설정 적용에 영향을 주지만 이미 인덱싱된 데이터를 제거하지 않는다. App 비활성화 시 수집이나 예약 검색에 미치는 영향을 확인한다. 파일을 직접 편집한 `app.conf`는 재시작으로 반영하는 것이 공식 지침이다. Web 또는 REST API를 통한 설치·활성화·비활성화는 App 구성과 reload trigger에 따라 재시작 필요 여부가 달라진다.

`is_configured = true`는 초기 설정이 완료되었다는 표시이므로 인증 정보나 외부 연결 설정이 필요한 벤더 App에 무조건 적용하지 않는다. 업데이트 확인 비활성화도 Splunkbase에 배포하지 않는 자체 실습 App에 한정한 예시다.

---

## 3. 지식 객체 공유 범위와 metadata 동작 원리

Knowledge Object는 검색과 데이터 해석에 사용하는 재사용 가능한 객체를 의미한다. Saved Search, Field Extraction, Lookup, Event Type, Tag 등이 대표적이다. 객체의 소유자, 소속 App, 공유 범위 및 Role 권한에 따라 사용 가능 여부가 결정된다.

![Private, App, Global 공유 범위와 metadata ACL](/images/splunk/ch05-5-2-app-ta-ko-scope-fig02.svg)

*그림 2. 공유 범위와 역할 기반 읽기 권한을 모두 확인해야 지식 객체를 사용할 수 있다. 두 조건은 이해를 위한 개념도이며 내부 실행 순서를 의미하지 않는다.*

### 3.1. Private · App · Global

| 공유 범위 | 일반적인 사용 범위 | 일반적인 저장 경로 | 메타데이터 |
| :--- | :--- | :--- | :--- |
| Private | 소유자의 App 컨텍스트 | `etc/users/<user>/<app>/local/` | 사용자 네임스페이스 및 개인 메타데이터 |
| App | 해당 App의 권한 있는 사용자 | `etc/apps/<app>/local/` 또는 `default/` | `export = none` |
| Global | 다른 App에서도 권한에 따라 참조 | `etc/apps/<app>/local/` 또는 `default/` | `export = system` |

Private 객체는 일반 사용자에게는 소유자만 접근할 수 있다. 관리자 수준의 객체 관리 권한(예: `admin_all_objects`)이 있는 계정은 관리 목적으로 다른 사용자의 개인 객체를 조회하거나 관리할 수 있는 경우가 있다.

개인 객체를 App 범위로 공유할 때는 사용자의 App 쓰기 권한이 필요하며 객체 정의가 App 디렉터리로 승격된다. Private에서 App 또는 Global로 공유 범위를 변경하는 작업은 단순히 `export` 한 줄을 바꾸는 작업과 다르다.

Global 공유는 참조 가능한 App 범위를 넓힌다. 모든 사용자에게 무조건 권한을 부여하거나 Index 접근을 허용하지는 않는다. `inputs.conf`, `outputs.conf` 등 Global Context로 동작하는 설정은 일반적인 지식 객체 공유 범위와 구분한다.

### 3.2. default.meta와 local.meta

`metadata/default.meta`는 패키지에서 제공하는 기본 접근 정책을, `metadata/local.meta`는 운영 중 변경한 접근 정책을 저장한다. Web UI에서 공유 객체의 권한을 변경하면 일반적으로 해당 App의 local.meta에 기록된다. Private 객체의 정보는 해당 사용자의 메타데이터에 저장될 수 있다.

~~~ini
# etc/apps/auth_analytics/metadata/default.meta
[]
access = read : [ * ], write : [ admin ]
export = none

[props]
export = system

[transforms]
export = system

[eventtypes]
export = system

[tags]
export = system

[lookups]
export = system

[savedsearches/Daily_Auth_Failure]
export = none
~~~

- `[]`는 App의 기본 접근 정책을 정의한다.
- `[props]`, `[savedsearches]` 등의 유형 스탠자는 해당 객체 유형에 관한 정책을 정의한다.
- `[savedsearches/Daily_Auth_Failure]`는 개별 객체에 관한 정책을 지정한다. 객체 종류나 이름에 따라 URI 인코딩 형태의 스탠자 이름이 사용될 수 있으므로 실제 메타데이터와 명세를 확인한다.

이 학습용 예제에서는 모든 Role에 읽기 권한을 부여하고 App의 쓰기 권한은 admin으로 제한했다. power Role에 App 쓰기 권한을 부여하는 환경도 있으나 필요한 경우에만 추가한다. 유형 전체를 Global로 공유하면 그 유형에 새로 추가되는 객체에도 영향을 줄 수 있으므로 운영 환경에서는 필요한 개별 객체만 공유하는 방식을 우선 검토한다.

### 3.3. 공유 범위(export)와 권한(access)

`export`는 참조할 수 있는 App 범위를, `access`는 읽기 및 쓰기가 허용되는 Role을 정의한다. 소유권은 `owner`로 표현될 수 있다. 실제 읽기 권한을 확인하려면 다음 세 계층의 ACL을 점검한다.

| ACL 계층 | 예시 | 확인할 사항 |
| :--- | :--- | :--- |
| App | `[]` | App에 읽기 권한이 있는가? |
| 객체 유형 | `[savedsearches]` | 해당 유형에 읽기 권한이 있는가? |
| 개별 객체 | `[savedsearches/Daily_Auth_Failure]` | 해당 객체에 읽기 권한이 있는가? |

세 계층의 읽기 조건을 충족해야 일반 사용자가 객체를 사용할 수 있다. 기존 객체를 수정하려면 해당 객체의 읽기·쓰기 권한이 필요하며, App에 객체를 추가하거나 제거하려면 App 쓰기 권한이 필요하다. 관련 capability와 관리자 권한도 적용된다.

예를 들어 보고서를 모든 App에서 참조할 수 있도록 공유하되, 지정된 Role만 읽을 수 있게 구성한다.

~~~ini
[savedsearches/Daily_Auth_Failure]
export = system
access = read : [ sec_analyst, admin ], write : [ admin ]
~~~

sec_analyst는 가상의 사용자 정의 Role이다. 이 Role이 정의되어 있고 App 및 유형의 상위 ACL도 허용한다고 가정한다. 일반 user Role은 객체의 읽기 권한이 없다. 반대로 모든 Role에 읽기 권한이 있어도 App 전용 공유 상태라면 다른 App에서는 일반적으로 참조할 수 없다.

Lookup을 공유할 때는 CSV 파일이나 KV Store 기반 정의 등의 의존 객체도 함께 확인해야 한다. Report, Alert, Dashboard는 검색 실행 주체(소유자 또는 사용자)와 원본 Index 접근 권한까지 검토한다. 객체의 ACL만으로 데이터 보안이 완성되지는 않는다.

---

## 4. 분산 환경의 App 및 Add-on 배포

아래는 역할을 분리해 관리하는 일반적인 설계 예시이며, TA별 공식 설치 가이드와 지원 범위가 우선한다.

| 대상 | 배포 관리 | 관리 서버의 배포 원본 | 대표 구성 |
| :--- | :--- | :--- | :--- |
| UF | Deployment Server(DS) | `etc/deployment-apps/` | `inputs.conf`, `outputs.conf` |
| HF | DS 또는 승인된 개별 관리 | DS 사용 시 `etc/deployment-apps/` | 입력·전송 설정, 해당 노드가 수행하는 Index-time 파싱 |
| Indexer Cluster Peer | Cluster Manager(CM) | `etc/manager-apps/` → Peer의 `etc/peer-apps/` | `indexes.conf`, 필요한 Index-time `props.conf`·`transforms.conf` |
| Search Head Cluster(SHC) | Deployer | `etc/shcluster/apps/` | 분석 App, Search-time 설정 및 지식 객체 |
| 독립 Search Head / Indexer | 승인된 설치 또는 환경별 배포 방식 | 일반적으로 대상 `etc/apps/` | 역할에 필요한 설정 |

Index-time 파싱 설정은 해당 데이터를 처음 파싱하는 HF 또는 Indexer에 배치한다. 구조화 입력 등 일부 설정은 UF에서 적용될 수 있다. 이미 HF에서 파싱된 데이터가 Indexer에 전달되는 경우 동일한 파싱을 반복 수행한다고 가정하지 않는다.

검색 시점 설정은 Search Head에서 관리하고 분산 검색에 필요한 설정과 Lookup 등은 Knowledge Bundle로 검색 피어에 전달된다. SHC의 파일 기반 App은 Deployer에서 배포하되, 지원되는 Web/REST 지식 객체 변경은 멤버 간 런타임 복제로 관리된다.

### 4.1. 벤더 Add-on 배포 시 주의사항

Splunk 지원 Add-on은 개별 설치 지침에서 예외를 명시하지 않는 한 여러 계층에 설치할 수 있다. 모든 TA를 역할별로 직접 분해할 필요는 없다. 배포 경로, 입력 활성화, 의존성, 버전 호환성 및 지원 노드를 해당 Add-on의 설치 지침에서 확인한다.

SHC에서는 일반적으로 검색 시점 기능만 사용하고 데이터 수집 입력을 구성하지 않는다. 원격 API 수집 설정을 여러 Forwarder에 그대로 복제하면 중복 수집이 발생할 수 있다. 벤더 지침에 따라 불필요한 입력을 비활성화하거나 파일을 제거하고 수집 노드에서만 활성화한다. 일부 Add-on은 설정된 패키지의 DS 배포를 지원하지 않는다.

자체 설정의 경우 역할별 App(예: `org_uf_inputs`, `org_idx_indexes`, `auth_analytics`)을 구성해 배포 범위와 책임을 나누는 것이 유용하다. 외부 TA를 임의로 수정하거나 공통 `outputs.conf`를 여러 TA에 중복 포함하면 충돌과 업그레이드 문제가 생길 수 있다.

---

## 5. 실습: 인증 로그 분석용 auth_analytics App 생성

독립형 테스트 Search Head 또는 단일 테스트 Enterprise 인스턴스에서 수행한다. 운영 서버나 SHC에서 멤버별로 실행하지 않는다. 실제 인증 로그가 없어도 App 생성 및 객체 목록의 공유 검증은 가능하다. 이벤트를 검색하려면 테스트 `linux` 인덱스에 `linux_auth` 데이터가 있고 검색 계정에 권한이 있어야 한다.

### 5.1. CLI로 App 골격과 View 구성

Splunk 서비스 OS 계정 또는 승인된 관리 계정으로 작업한다. SPLUNK_HOME 환경 변수를 설치 경로에 맞게 지정하고 이미 존재하는 App은 덮어쓰지 않는다.

~~~bash
test -n "$SPLUNK_HOME" || exit 1
test -x "$SPLUNK_HOME/bin/splunk" || exit 1
app="$SPLUNK_HOME/etc/apps/auth_analytics"

umask 027
mkdir "$app" || exit 1
mkdir -p "$app/default/data/ui/views" \
  "$app/default/data/ui/nav" \
  "$app/local" "$app/lookups" "$app/metadata" "$app/bin" || exit 1

cat > "$app/default/app.conf" <<'EOF'
[install]
is_configured = true
state = enabled
build = 1

[ui]
is_visible = true
label = Authentication Analytics

[launcher]
author = Splunk Lab
description = Authentication log analysis lab
version = 1.0.0

[package]
id = auth_analytics
check_for_updates = false
EOF

cat > "$app/metadata/default.meta" <<'EOF'
[]
access = read : [ * ], write : [ admin ]
export = none

[props]
export = system

[transforms]
export = system

[tags]
export = system

[lookups]
export = system
EOF

cat > "$app/default/data/ui/views/auth_home.xml" <<'EOF'
<dashboard version="1.1">
  <label>Authentication Lab</label>
  <row>
    <panel>
      <html>
        <p>Chapter 05 authentication analytics lab</p>
      </html>
    </panel>
  </row>
</dashboard>
EOF

cat > "$app/default/data/ui/nav/default.xml" <<'EOF'
<nav>
  <view name="auth_home" default="true"/>
</nav>
EOF
~~~

UI를 실제로 열 수 있도록 최소한의 Simple XML Dashboard와 Navigation을 포함했다. 공유 범위를 단계별로 확인할 Event Type은 유형 기본 정책을 App 전용으로 유지하고 실습 중 변경한다.

OS 파일 소유자는 반드시 splunk:splunk여야 하는 것은 아니다. Splunk 프로세스의 실제 계정과 그룹, 디렉터리 탐색 권한, 필요한 파일 읽기·쓰기 권한을 확인한다. 서비스 계정으로 실행했다면 일반적으로 추가 chown이 필요하지 않다. 기존 App의 모든 파일에 chmod 644를 일괄 적용하면 실행 스크립트가 동작하지 않을 수 있으므로 피한다.

### 5.2. App 로드 확인

직접 파일을 생성한 테스트 환경에서 설정을 검사하고 계획된 재시작을 수행한다. 재시작은 관리자 승인과 서비스 영향 확인 후 실행한다.

~~~bash
"$SPLUNK_HOME/bin/splunk" btool check
# 설정 오류가 없는 테스트 인스턴스에서 실행
"$SPLUNK_HOME/bin/splunk" restart
~~~

Web의 Apps → Manage Apps에서 Authentication Analytics가 활성화되어 있는지 확인하고 App에 들어가 Authentication Lab 대시보드가 열리는지 확인한다.

### 5.3. 공유 범위를 검증할 객체 생성

App에 지식 객체가 존재해야 공유 범위를 실제로 확인할 수 있다. 관리자 계정으로 auth_analytics 컨텍스트에서 Settings → Event types로 이동해 새 Event Type `lab_linux_auth_scope`를 생성한다. 검색 조건은 다음과 같다.

~~~spl
index=linux sourcetype=linux_auth
~~~

Event Type은 이후 5.6에서 자세히 학습한다. 이번 절에서는 공유 범위 확인에 필요한 최소 예시로 사용한다.

Permissions 메뉴의 Display for에서 Owner, This app only, All apps를 순서대로 설정하고 읽기 권한을 부여한다. 객체 유형이나 버전에 따라 메뉴가 다를 수 있다. 관리자 계정과 별도의 일반 사용자 계정으로 auth_analytics 및 Search & Reporting의 객체 목록을 비교한다. 두 계정에 테스트 Index의 동일한 읽기 권한을 부여하면 검색 결과도 비교할 수 있다.

| 공유 범위 | 소유자의 auth_analytics | 일반 계정의 auth_analytics | 일반 계정의 search |
| :--- | :--- | :--- | :--- |
| Private | 조회 가능 | 조회 불가 | 조회 불가 |
| App | 조회 가능 | 읽기 권한 충족 시 가능 | 범위 밖 |
| Global | 조회 가능 | 읽기 권한 충족 시 가능 | 읽기 권한 충족 시 가능 |

관리 권한이 있는 계정은 일반 사용자와 다른 결과가 나올 수 있으므로 일반 사용자로도 검증한다. 위 표는 객체 이름 충돌이 없고 관련 ACL이 허용되는 환경을 가정한다.

실제 인증 로그가 있다면 두 App에서 다음 검색을 실행하고 동일한 시간 범위의 기본 검색 결과와 비교한다.

~~~spl
index=linux sourcetype=linux_auth eventtype=lab_linux_auth_scope
| stats count
~~~

객체가 비공개 상태이거나 데이터를 검색할 수 없는 경우 오류 또는 0건 등으로 나타날 수 있다. 결과가 0건이라는 사실만으로 권한 문제를 단정하지 않고 객체 목록, 공유 상태, Index 권한도 확인한다.

Global로 변경하면 객체의 정의는 일반적으로 App의 `local/eventtypes.conf`에 위치하고 `metadata/local.meta`에는 ACL 또는 공유 정보가 기록된다. 기본 정책에서 같은 값을 상속한다면 해당 속성이 명시적으로 기록되지 않을 수도 있다. Web에서 변경된 권한은 일반적으로 이후 검색에 반영된다.

---

## 6. CLI 및 Web 검증 방법

~~~bash
# App 활성화 및 표시 상태 (인증이 필요할 수 있음)
"$SPLUNK_HOME/bin/splunk" display app | grep -F auth_analytics

# 해당 App의 설정 병합 결과
"$SPLUNK_HOME/bin/splunk" btool app list --app=auth_analytics --debug

# 설정 오류 점검
"$SPLUNK_HOME/bin/splunk" btool check
~~~

~~~text
# display app 예상 출력의 일부
auth_analytics  CONFIGURED  ENABLED  VISIBLE
~~~

CLI의 VISIBLE 표시는 UI 설정 상태를 확인하는 단서다. 실제로 화면이 열리는지까지 보장하지 않으므로 Web에서 View와 사용자 권한을 확인한다. `btool`도 디스크의 병합 결과를 보여주는 도구이며 메타데이터 상속 및 ACL 전체를 검증하지 않는다.

REST 조회 권한이 있는 테스트 계정에서는 다음 SPL로 접근 가능한 Event Type의 ACL을 확인할 수 있다. 결과는 호출 계정의 권한에 따라 달라진다.

~~~spl
| rest /servicesNS/-/-/saved/eventtypes splunk_server=local
| search title=lab_linux_auth_scope
| table title eai:acl.app eai:acl.owner eai:acl.sharing eai:acl.perms.read
~~~

실습 후 임시 객체의 공유 상태를 원래대로 돌리거나 승인된 절차에 따라 제거한다. 이후 Chapter 05에서 활용할 auth_analytics App은 유지해도 된다.

---

## 7. 운영 주의사항 및 트러블슈팅

| 증상 | 확인할 사항 | 조치 |
| :--- | :--- | :--- |
| App 목록에 표시되지 않음 | `is_visible`, View 존재, App 활성화, 읽기 권한 | app.conf, UI 정의 및 실제 Role 확인 |
| App 내부에서만 객체가 보임 | 공유 범위, 이름 충돌 | 필요한 객체만 Global로 공유하고 ACL 검증 |
| 관리자에게만 객체가 보임 | Private 상태, App·유형·객체의 읽기 ACL | 일반 Role 테스트 및 필요한 권한 부여 |
| Lookup 또는 Report가 동작하지 않음 | 의존 객체 권한, 실행 주체, Index 접근 | 의존성 및 데이터 권한 점검 |
| CLI 배포 후 로드되지 않음 | 경로, 파일 읽기·탐색 권한, 설정 문법 | 서비스 계정 권한과 재시작 필요 여부 확인 |
| 중복 수집 발생 | 여러 노드에 활성화된 입력, 동일 원격 수집 대상 | TA 설치 지침, 입력 설정 및 수집 노드 확인 |

App의 표시 상태와 활성화 상태를 구분하고, 분산 환경에서는 배포 원본과 적용 대상 노드를 확인한다. 운영 중 Web에서 권한을 변경하는 경우 SHC 런타임 복제와 이미 실행 중인 검색 상태도 고려한다.

---

## 핵심 내용 정리

App과 Add-on은 설정과 분석 자산을 목적에 따라 관리하는 패키지다. UI를 숨겨도 활성화된 설정은 적용될 수 있다. 지식 객체를 공유할 때는 Private·App·Global 범위와 App·유형·객체의 읽기 권한, 의존 객체 및 Index 권한을 함께 확인한다. 분산 환경에서는 TA별 설치 가이드와 서버 역할에 맞게 배포하며 btool, CLI, 실제 사용자 계정의 검색으로 설정을 교차 검증한다.

다음 절에서는 원본 로그의 파싱과 검색 시점 필드 처리를 담당하는 props.conf 및 transforms.conf의 역할과 연계 구조를 살펴본다.

**이전 편:** [Splunk 설정 파일 병합 원리와 적용 우선순위](/posts/00-splunk-learning/ch05-5-1-conf-precedence/)

**관련 글:** [Splunk 분산 환경의 관리 서버](/posts/00-splunk-learning/ch02-2-4-management-servers/)

## 참고 자료

- [Apps and add-ons — Splunk Enterprise 10.0](https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/10.0/meet-splunk-apps/apps-and-add-ons)
- [App architecture and object ownership — 10.6](https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/10.6/meet-splunk-apps/app-architecture-and-object-ownership)
- [app.conf — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/app.conf)
- [default.meta.conf — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/default.meta.conf)
- [Manage knowledge object permissions — 10.6](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.6/get-started-with-knowledge-objects/manage-knowledge-object-permissions)
- [Installing Splunk add-ons](https://help.splunk.com/en/supported-add-ons/about-the-splunk-supported-add-ons/installing-splunk-add-ons)
- [Install an add-on in a distributed Splunk Enterprise deployment](https://help.splunk.com/en/supported-add-ons/about-the-splunk-supported-add-ons/installing-splunk-add-ons/install-an-add-on-in-a-distributed-splunk-enterprise-deployment)
- [Add navigation — Splunk Developer Portal](https://dev.splunk.com/enterprise/docs/developapps/addnavsplunkapp/)
- [Administrative CLI commands — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/administer-splunk-enterprise-with-the-command-line-interface-cli/administrative-cli-commands)
- [Managing knowledge objects — REST API tutorials 10.6](https://help.splunk.com/en/splunk-enterprise/leverage-rest-apis/rest-api-tutorials/10.6/rest-api-tutorials/managing-knowledge-objects)
