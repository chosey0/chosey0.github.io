---
title: "Splunk의 기본 사용 환경과 주요 개념"
description: "Splunk Web, App, Event, Field, 대표 기본·내부 필드 6종 및 index, Knowledge Object와 사용자 Role의 관계를 정리한다."
publishedAt: "2026-12-17T10:55:47+09:00"
category: 00-splunk-learning
chapter: 1
section: 4
tags: ["Splunk","SplunkWeb","DefaultFields","KnowledgeObject","RBAC","Event","Field"]
draft: false
---

## 개요

Splunk에 처음 로그인하면 App 목록과 검색 바, 검색 결과에 펼쳐지는 이벤트와 수많은 필드를 마주하게 된다. 이 화면 요소와 용어의 관계를 정확히 모른 채 설정이나 SPL 학습으로 넘어가면 이후 등장하는 `sourcetype`, `_indextime`, App 컨텍스트, Role 개념을 연결하기 어렵다.

이 글에서는 #01의 마무리로 **기본 사용 환경(Splunk Web, App)**과 데이터·분석의 핵심 단위인 **Event, Field, 대표 기본·내부 필드 6종, Knowledge Object, 기본 사용자 Role**을 한 흐름으로 정리한다. 예제는 Splunk Enterprise의 일반적인 이벤트 검색을 기준으로 한 가상 데이터이며 UI와 권한은 버전 및 설정에 따라 달라질 수 있다.

---

## 1. Splunk Web과 App의 구조

### 1.1. Splunk Web

**Splunk Web**은 사용자가 브라우저(기본 포트 `8000`)를 통해 접속해 데이터를 검색하고, 대시보드·보고서·알림을 작성하며, 허용된 시스템 설정과 권한을 관리하는 웹 인터페이스다. Splunk Web은 `splunkd`의 관리 API(기본 포트 `8089`) 등 내부 구성 요소와 통신한다. 웹 사용자가 관리 포트에 직접 접근해야 한다는 의미는 아니다.

### 1.2. App (애플리케이션)

Splunk에서 **App**은 특정 업무 목적에 필요한 검색 화면, 대시보드, 보고서, 알림, 지식 객체, `.conf` 설정 등을 하나의 패키지로 묶어둔 작업 공간이다.

- **Search & Reporting:** 기본 분석 App으로 Ad-hoc 검색, Reports, Alerts, Dashboards, Pivot 등의 기능을 제공한다.
- **App 컨텍스트:** 어느 App에서 검색하느냐에 따라 사용할 수 있는 지식 객체와 공유 범위가 달라질 수 있다. 데이터 수집·파싱 설정을 제공하는 Technology Add-on(TA)은 보통 별도의 업무 분석 UI를 중심으로 하지 않지만, 설정 화면을 포함할 수도 있다. 자세한 내용은 `3.8 Splunk App 및 Add-on을 이용한 데이터 수집`에서 다룬다.

![Splunk Web 인터페이스 계층과 App, Knowledge Object, Role 간 관계도](/images/splunk/ch01-1-4-splunk-environment-fig01.svg)

*그림 1. 사용자 Role 권한과 App 컨텍스트, 지식 객체 공유 범위, 인덱스 접근의 관계.*

---

## 2. 데이터의 기본 단위: Event와 Field

### 2.1. Event (이벤트)

**Event**는 Splunk가 하나의 기록 단위로 처리하여 인덱싱한 데이터다. 웹 서버 접근 로그 한 줄이 하나의 이벤트가 될 수도 있고, 오류 메시지와 여러 줄의 스택 트레이스가 하나의 이벤트를 이룰 수도 있다.

### 2.2. Field (필드)

**Field**는 이벤트나 검색 결과에 이름을 붙여 사용하는 속성이다. 예를 들어 `status=503`과 `src_ip=198.51.100.25`라는 값을 추출했다면 `status`, `src_ip` 필드를 조건 필터링과 통계 집계에 활용할 수 있다. 필드는 다중 값을 가질 수도 있다.

- **Selected Fields:** 검색 결과에 표시되도록 선택한 필드로, 기본적으로 `host`, `source`, `sourcetype` 등이 포함된다.
- **Interesting Fields:** Search & Reporting의 Fields 사이드바에서 검색 결과 이벤트 중 20% 이상에 나타나는 필드를 제안한다. 검색 모드, 필드 탐색 방식 및 설정에 따라 표시 결과가 달라질 수 있다.

---

## 3. 반드시 알아야 할 대표 기본·내부 필드 6종

별도의 사용자 정의 필드 추출 없이도 일반 이벤트에는 출처를 설명하는 기본 메타데이터와 내부 필드가 부여된다. 여기서는 **기본 메타데이터 3종과 내부 핵심 필드 3종**을 학습한다. 이 여섯 개가 Splunk의 전체 기본 필드라는 의미는 아니다. `index`, `splunk_server`, `linecount` 등도 기본 필드에 포함된다.

![단일 이벤트 해부도: 대표 기본 메타데이터 3종과 내부 핵심 필드 3종](/images/splunk/ch01-1-4-splunk-environment-fig02.svg)

*그림 2. 가상의 웹 서버 접근 이벤트에 부여된 대표 필드 6종과 이벤트·인덱싱 시간 비교.*

| 분류 | 필드명 | 의미 | 실무 활용 및 핵심 역할 |
| :--- | :--- | :--- | :--- |
| **기본 메타데이터** | `host` | 설정에 의해 식별되는 데이터 원천 호스트명 또는 IP | 특정 서버 범위 검색 |
| **기본 메타데이터** | `source` | 파일 경로 등 데이터 수집 출처 | 원천 파일·입력 추적 |
| **기본 메타데이터** | `sourcetype` | 데이터 형식과 처리 규칙 분류 | `props.conf`의 파싱·필드 추출 규칙 연결 |
| **내부 핵심 필드** | `_raw` | 저장된 이벤트 텍스트 | 이벤트 본문 확인, `rex` 등의 추출 대상 |
| **내부 핵심 필드** | `_time` | Splunk가 결정한 이벤트 발생 시각 | 검색 시간 범위 선택기의 기준 |
| **내부 핵심 필드** | `_indextime` | 이벤트가 인덱싱된 시각(Epoch 초) | 수집 지연·시간 해석 오류 조사 |

추가로 `index`는 이벤트가 저장된 논리적 인덱스 이름이다. 검색 대상 및 인덱스 접근 권한을 판단하는 핵심 필드이므로 위 여섯 개와 함께 알아두어야 한다. `_raw`는 인덱싱 전 변환이 이루어졌다면 최초 원본과 다를 수 있다.

### `_time`과 `_indextime`을 구분해야 하는 이유

- **`_indextime`이 `_time`보다 훨씬 늦다면:** 네트워크 단절, Forwarder Queue 적체, 과거 파일 일괄 수집 등 지연 원인을 조사한다. 지연 차이만으로 원인을 확정할 수 없다.
- **두 시각이 약 9시간 차이 난다면:** UTC/KST 해석 오류나 OS 시간 동기화 문제 등을 확인한다. 9시간 차이가 항상 타임존 오류를 뜻하는 것은 아니다.

두 필드의 차이는 수집 지연의 근사 지표다. 실제 진단 쿼리와 저장 구조는 `4.2 Indexer의 물리적 데이터 저장 구조와 시간 진단`에서 다룬다.

---

## 4. Knowledge Object (지식 객체) 개요

**Knowledge Object**는 데이터를 해석하고 분류하며 보강하거나 검색·분석을 재사용할 수 있도록 저장한 분석 자산이다. 학습 목적에 따라 다음과 같이 구분할 수 있다.

- **데이터 해석:** Field Extraction(필드 추출), Field Alias(필드 별칭), Calculated Field(계산 필드)
- **이벤트 분류:** Event Type, Tag
- **데이터 보강 및 연계:** Lookup(CSV·KV Store), Workflow Action
- **정규화 및 모델링:** Data Model, CIM 기반 필드 매핑
- **분석 및 자동화:** Report, Alert, Dashboard, Search Macro

`transaction`은 관련 이벤트를 묶는 SPL 명령어이며, CIM은 공통 데이터 모델과 규약을 제공하는 체계다. 두 개념을 개별 저장 지식 객체와 동일하게 이해하지 않도록 한다.

객체 종류와 사용자 권한에 따라 **Private(소유자 범위), App(현재 App 범위), Global(다른 App에서도 접근)** 공유 범위와 읽기·쓰기 권한을 지정할 수 있다. Global 공유도 모든 사용자에게 무조건 공개한다는 뜻은 아니다. 세부 내용은 #05 후반부에서 다룬다.

---

## 5. 기본 사용자 Role (역할 기반 접근 제어 · RBAC)

Splunk는 사용자가 보유한 Role을 통해 Capability, 검색 가능한 인덱스, 검색 리소스 제한 등을 관리한다. Splunk Enterprise의 대표 기본 Role 세 가지는 다음과 같다.

| 기본 Role | 대상 사용자 | 핵심 권한 범위 | 실무 운영 포인트 |
| :--- | :--- | :--- | :--- |
| **`user`** | 일반 조회 사용자 | 허용 인덱스 검색, 개인 분석 객체 생성 등 | 기본 검색 및 개인 분석 |
| **`power`** | 분석가 / Power User | 공유 객체 편집, 예약 검색 등 추가 기능 | App 객체 공유와 재사용 |
| **`admin`** | Splunk 시스템 관리자 | 사용자·Role, App, 인덱스, 플랫폼 설정 관리 | 최소 인원에 부여하고 변경 이력 점검 |

권한은 Role 상속, Capability, 객체 권한 및 인덱스 접근 설정에 따라 달라진다. `can_delete` 등 다른 기본 Role도 존재하며, 기본 `admin`에는 `delete_by_keyword` Capability가 자동 부여되지 않는다. SPL `delete`는 이벤트 검색 가능 여부를 변경하는 명령으로 물리적 디스크 삭제와는 다르다. Cloud Platform에서는 관리 권한 범위와 Role 구성이 다를 수 있다.

### 실무 점검 포인트: 처음 접속했을 때 확인하는 기본 항목

- **내 권한과 기본 검색 인덱스 확인:** 권한이 있다면 Settings의 사용자·Role 관리 메뉴에서 계정 Role과 기본 검색 대상 인덱스(`srchIndexesDefault`)를 확인한다. 접근 불가 인덱스나 잘못된 시간 범위는 검색 결과가 없거나 제한되는 원인이 될 수 있다.
- **기본 필드 검증 검색:** `_internal` 인덱스 조회 권한이 있는 실습 계정으로 아래 SPL을 실행한다. 권한이 없다면 관리자에게 허용된 실습 인덱스를 확인한다.

```spl
index=_internal earliest=-15m
| head 5
| eval indextime_str=strftime(_indextime, "%Y-%m-%d %H:%M:%S"), eventtime_str=strftime(_time, "%Y-%m-%d %H:%M:%S")
| table eventtime_str indextime_str index host source sourcetype _raw
```

**기대 결과:** 조회 가능한 최근 이벤트 최대 5건의 시각, 인덱스, 출처, 이벤트 본문이 표시된다. 표시 시각은 사용자 시간대 설정의 영향을 받는다. 실제 Splunk 환경에서 실행한 결과는 아니다.

---

## 핵심 내용 정리

Splunk Web의 App 공간에서 사용자 Role이 허용하는 Event를 검색하고, 대표 필드와 Knowledge Object를 활용해 해석한다. #01에서는 Splunk의 개념, 제품군, 데이터 처리 흐름과 기본 사용 환경을 살펴보았다. 다음 챕터에서는 Linux 서버 및 분산 클러스터에서 이 과정이 어떻게 구축되고 통신하는지 학습한다.

- **이전 편:** [Splunk 데이터 처리 흐름](/posts/00-splunk-learning/ch01-1-3-splunk-data-flow/)
- **다음 편:** [Splunk Enterprise 설치 및 서버 구성](/posts/00-splunk-learning/ch02-2-1-splunk-installation-and-server-setup/)
- **관련 글:** `5.4 Knowledge Object의 개념과 필드 확장 설정` (작성 예정)

## 참고 자료

- [Splunk Enterprise 10.4 — About the Search app](https://help.splunk.com/en/splunk-enterprise/search/search-manual/10.4/use-the-search-app/about-the-search-app)
- [Splunk Enterprise — Use default fields](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/9.2/fields-and-field-extractions/use-default-fields)
- [Splunk Enterprise 10.0 — About users and roles](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.0/manage-users/about-users-and-roles)
- [Splunk Enterprise — Role-based user access](https://help.splunk.com/en/splunk-enterprise/administer/manage-users-and-security/9.4/manage-splunk-platform-users-and-roles/about-configuring-role-based-user-access)
