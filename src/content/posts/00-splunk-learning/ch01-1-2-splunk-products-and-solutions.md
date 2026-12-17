---
title: "[Splunk 1.2] Splunk 제품군 및 주요 솔루션"
description: "코어 플랫폼과 보안·IT 운영·관측성 솔루션의 역할, 운영 책임과 선택 기준을 정리한다."
publishedAt: "2026-12-17T10:55:47+09:00"
category: 00-splunk-learning
chapter: 1
section: 2
tags: ["Splunk","SplunkEnterprise","SplunkCloud","SplunkES","SOAR","ITSI","Observability"]
draft: false
---

## 개요

현업에서 "Splunk를 도입했다"는 말은 단순히 로그 검색 서버 한 대를 띄웠다는 뜻에 그치지 않는다. 조직의 인프라 운영 정책(온프레미스 vs 클라우드)과 해결하려는 과제(통합 로그 검색, 보안 관제, 자동 대응, 서비스 가용성, 클라우드 네이티브 성능 추적)에 따라 서로 다른 제품과 솔루션이 조합된다.

이 글에서는 Splunk 생태계를 지탱하는 **코어 플랫폼 2종(Splunk Enterprise, Splunk Cloud Platform)**의 운영 책임 차이를 비교하고, 그 위에서 동작하거나 연계되는 **4대 핵심 솔루션(ES, SOAR, ITSI, Observability Cloud)**의 목적과 적용 시나리오를 정리한다. 2026년 12월 기준 공식 제품 문서에 근거한 학습용 분류이며, 실제 기능과 계약 범위는 제품 버전·서비스 에디션에 따라 달라질 수 있다. 구성도와 시나리오는 일반화한 가상 예시다.

---

## 1. Splunk 생태계의 계층 구조

Splunk 제품군은 학습 관점에서 크게 **① 데이터를 수집·저장·검색하는 코어 플랫폼(Core Platform)**, **② 코어 데이터를 보안·IT 운영 목적에 맞게 고도화하는 솔루션**, **③ 독립적으로 구축하거나 연계할 수 있는 특화 솔루션**으로 구분할 수 있다.

![Splunk 코어 플랫폼과 보안·IT 운영·관측성 솔루션 전체 계층 구조도](/images/splunk/ch01-1-2-splunk-products-fig01.svg)

*그림 1. 코어 플랫폼과 목적별 확장 솔루션의 계층 및 연계 구조.*

- **코어 플랫폼:** `Splunk Enterprise`, `Splunk Cloud Platform`
- **코어 플랫폼 기반 프리미엄 솔루션:** `Splunk Enterprise Security(ES)`, `Splunk IT Service Intelligence(ITSI)`
- **독립·연계형 특화 솔루션:** `Splunk SOAR`, `Splunk Observability Cloud`

---

## 2. 코어 플랫폼: Splunk Enterprise vs Splunk Cloud Platform

두 제품은 SPL을 사용하는 검색 및 데이터 처리 기반을 공유한다. 결정적인 차이는 **인프라 구축·패치·클러스터 운영을 누가 책임지는가**에 있다.

### 2.1. Splunk Enterprise (자체 구축형 · Self-Managed)

온프레미스 데이터센터나 고객사가 직접 관리하는 퍼블릭 클라우드 VM에 패키지를 설치해 운영하는 방식이다.

- **장점:** OS 튜닝, 망 분리, 스토리지 계층화, `.conf` 파일 수준의 세밀한 설정과 데이터 관리 정책을 직접 제어할 수 있다.
- **부담:** 서버 사이징, 고가용성 클러스터(Indexer Cluster, SHC) 구축, 보안 패치, 버전 업그레이드, 백업과 장애 복구를 자체적으로 계획하고 수행한다.

### 2.2. Splunk Cloud Platform (관리형 SaaS)

Splunk가 지원되는 클라우드 환경(AWS, Google Cloud, Microsoft Azure 등)에 구축하고 운영하는 관리형 서비스다. 지역 및 기능 지원 범위는 계약과 서비스 환경에 따라 확인해야 한다.

- **장점:** 관리 대상 인프라, 클러스터, 플랫폼 업그레이드 및 서비스 가용성을 Splunk가 책임지므로 고객은 수집과 분석 업무에 집중할 수 있다.
- **제약:** 관리형 서버에 SSH로 접속해 `.conf`를 직접 수정할 수 없다. Web UI, Admin Config Service(ACS) API, 지원되는 App 배포 절차 및 필요한 경우 지원 요청을 통해 관리한다. 고객 관리형 UF/HF와 HEC 등 수집 경로의 구성 및 보안은 별도로 책임진다.

![Splunk Enterprise와 Splunk Cloud Platform의 운영 책임 공유 모델 비교도](/images/splunk/ch01-1-2-splunk-products-fig02.svg)

*그림 2. 자체 운영과 SaaS의 인프라·클러스터·데이터 관리 책임 범위 비교. 개념적 책임 모델이며 세부 책임은 서비스 계약에 따른다.*

| 비교 항목 | Splunk Enterprise | Splunk Cloud Platform |
| :--- | :--- | :--- |
| **배포 형태** | 온프레미스 / 고객사 클라우드 VM 직접 설치 | Splunk 관리형 SaaS |
| **인프라·클러스터 관리** | 고객 직접 운영 | Splunk 관리 대상 환경 운영 |
| **OS·버전 업그레이드** | 고객 직접 계획 및 수행 | 서비스 제공자 관리, 고객 관리 구성 요소는 별도 |
| **설정 제어 방식** | SSH 및 `.conf` 직접 편집 가능 | Web UI, ACS API, 승인된 App, 지원 절차 |
| **폐쇄망(Air-gapped)** | 지원 조건에 맞춰 자체 구축 가능 | SaaS에 연결할 승인된 통신 경로 필요 |
| **적합한 환경** | 망 분리·규제·세밀한 구성 제어 필요 | 인프라 운영 부담 감소 및 확장 필요 |

Cloud Platform은 사설 연결 옵션도 제공하므로 외부 SaaS 연결이 반드시 공용 인터넷을 뜻하는 것은 아니다. 수집 대상, 보존 정책, 사용자 권한, 고객 관리형 수집기와 App의 적합성은 고객 책임에 포함된다.

---

## 3. 보안 영역 솔루션: ES와 SOAR

코어 플랫폼만으로도 보안 로그를 검색하고 알림을 만들 수 있지만, 전문 보안관제센터(SOC) 운영에는 위협 탐지 표준화와 대응 자동화가 필요하다.

### 3.1. Splunk Enterprise Security (ES) — SIEM

**Splunk ES**는 코어 플랫폼 기반의 SIEM(Security Information and Event Management) 및 보안 운영 솔루션이다.

- **탐지 및 위험 기반 알림(RBA):** 개별 위험 신호를 사용자·호스트 같은 엔터티 기준으로 집계하여 위험도에 따라 조사 우선순위를 결정한다. ES 8.x에서는 과거 Notable Event와 Risk Event에 대응하는 용어가 각각 Finding과 Intermediate Finding으로 바뀌었으며, Finding-based Detection으로 여러 신호를 그룹화할 수 있다.
- **위협 인텔리전스 및 MITRE ATT&CK 매핑:** 지원되는 위협 정보와 이벤트를 대조하고, 탐지 규칙의 공격 기법과 맥락을 확인한다.
- **자산 및 신원(Asset & Identity) 프레임워크:** IP나 계정에 조직에서 관리하는 중요도와 소유자 등의 정보를 연결하여 조사 우선순위를 판단한다.

많은 기본 탐지 규칙은 서로 다른 보안 장비의 필드를 공통 규격으로 맞추는 **CIM(Common Information Model)** 정규화에 의존한다. 적절한 Technology Add-on(TA)을 활용하거나 직접 매핑·검증할 수 있다. TA 설치만으로 CIM 준수가 자동 보장되는 것은 아니다. 상세 내용은 `5.7 Data Model과 CIM`에서 다룬다.

### 3.2. Splunk SOAR — 보안 오케스트레이션 및 자동 대응

**Splunk SOAR(Security Orchestration, Automation, and Response)**는 보안 인시던트에 대한 반복적인 조사 및 대응 작업을 자동화하는 플랫폼이다.

- **Playbook:** 악성 IP 평판 조회, 승인된 EDR 단말 격리, 방화벽 정책 등록, 담당자 티켓 발행 및 통보 같은 절차를 시각적 워크플로와 코드로 구성한다.
- **Case Management:** 분석가가 조사 이력과 증거를 협업 관리한다.

ES와 연계하면 `위협 탐지(Finding 또는 이전 버전의 Notable Event) → SOAR 전달 → Playbook 실행 → 대응 결과 기록`으로 연결할 수 있다. 자동화가 대응 시간을 줄일 수 있지만, 실제 소요 시간과 성공 여부는 외부 API·승인 절차·환경에 따라 달라진다. 격리와 차단 등 영향을 주는 조치는 권한 및 승인 정책을 적용해야 한다.

---

## 4. IT 운영 및 관측성 솔루션: ITSI와 Observability Cloud

### 4.1. Splunk IT Service Intelligence (ITSI) — AIOps 및 서비스 모니터링

**Splunk ITSI**는 코어 플랫폼 위에서 동작하는 IT 운영 분석 솔루션이다. 개별 서버의 CPU·메모리 임계치를 감시하는 수준을 넘어 비즈니스 서비스 단위의 건강 상태(Health Score)를 추적한다.

- **서비스 트리와 KPI:** 결제 서비스를 구성하는 웹 서버, API 게이트웨이, DB, 네트워크의 KPI를 서비스 종속 관계로 모델링해 장애의 서비스 영향도를 파악한다.
- **Glass Table:** 시스템 구성도나 서비스 흐름 위에 KPI 상태를 표현하여 운영 현황을 파악한다.
- **Episode Review:** 이벤트 집계 정책, 상관 검색, 이상 탐지 등에 기반해 관련 경보를 하나의 Episode로 묶고 조사한다. 집계 정책과 탐지 방식에 따라 동작이 달라진다.

### 4.2. Splunk Observability Cloud — 클라우드 네이티브 관측성

마이크로서비스, Kubernetes, 서버리스 환경에서는 로그만으로 서비스 간 호출 지연과 병목 지점을 파악하기 어려울 수 있다. **Splunk Observability Cloud**는 OpenTelemetry 기반 수집 등을 지원하는 독립 SaaS 관측성 플랫폼이다. MELT(Metrics, Events, Logs, Traces)를 함께 활용하는 관점에서 이해할 수 있다.

- **Infrastructure Monitoring:** 호스트, 컨테이너, 클라우드 리소스의 메트릭을 모니터링한다.
- **APM (Application Performance Monitoring):** 분산 트레이싱을 통해 마이크로서비스 간 호출과 병목을 조사한다. NoSample은 전송된 스팬을 샘플링 없이 분석하는 접근을 설명하는 용어이며, 모든 요청의 수집을 보장하지 않는다. 계측 범위, 수집기 샘플링, 전송 한도와 보존 정책을 확인해야 한다.
- **RUM (Real User Monitoring) & Synthetic Monitoring:** 실제 사용자 체감 성능과 합성 테스트를 통한 가용성을 확인한다.
- **Log Observer Connect:** 연결과 권한을 구성한 Splunk Enterprise 또는 Cloud Platform의 로그를 Observability Cloud에서 조회해 메트릭·트레이스와 연관 지어 분석한다.

---

## 5. 실무 솔루션 선택 기준 한눈에 비교

| 제품 / 솔루션 | 분류 | 주요 대상 팀 | 핵심 해결 과제 | 코어 플랫폼 의존성 |
| :--- | :--- | :--- | :--- | :--- |
| **Splunk Enterprise** | 코어 플랫폼 | IT / 인프라 | 자체 구축 환경의 통합 수집·검색·분석 | 기반 플랫폼 |
| **Splunk Cloud Platform** | 코어 플랫폼 | IT / 인프라 | 관리형 서비스 기반 통합 분석 | 기반 플랫폼 |
| **Splunk ES** | SIEM | 보안관제(SOC) | 위험 기반 탐지, 상관 분석, 감사 | Enterprise / Cloud 기반 |
| **Splunk SOAR** | 자동 대응 | 보안관제(SOC) | Playbook 및 외부 장비 연동 | 독립 또는 ES 연계 |
| **Splunk ITSI** | AIOps | IT 운영 / 관제 | 서비스 KPI·알림 노이즈 관리 | Enterprise / Cloud 기반 |
| **Observability Cloud** | 관측성 | DevOps / SRE | 메트릭, 트레이싱, RUM | 독립 SaaS, 로그 연계 가능 |

### 도입·설계 시 점검 포인트

- **ES 및 ITSI:** 검색 자원과 데이터 모델 가속, KPI 예약 검색의 부하를 산정한다. 제품별 배포 지침에 따라 전용 Search Head 또는 SHC가 필요한지 검토하고, 일반 검색과의 리소스 경합을 줄인다. 모든 규모의 환경에 물리적 분리가 필수라는 뜻은 아니다.
- **로그와 APM의 경계:** 로그 장기 검색과 보안 분석에는 Enterprise/Cloud Platform, 고해상도 메트릭과 서비스 호출 추적에는 Observability Cloud를 활용하는 연계 구성을 고려할 수 있다.

---

## 핵심 내용 정리

Splunk는 코어 플랫폼에 보안(ES·SOAR), IT 운영(ITSI), 관측성(Observability Cloud)을 결합할 수 있는 데이터 생태계를 이룬다. 이 시리즈에서는 주로 Splunk Enterprise 코어 플랫폼을 중심으로 아키텍처와 운영 기술을 학습한다.

- **이전 편:** [[Splunk 1.1] Splunk란 무엇인가?](/posts/00-splunk-learning/ch01-1-1-what-is-splunk/)
- **다음 편:** [[Splunk 1.3] Splunk 데이터 처리 흐름](/posts/00-splunk-learning/ch01-1-3-splunk-data-flow/)
- **관련 글:** `5.7 Data Model과 CIM(Common Information Model)` (작성 예정)

## 참고 자료

- [Splunk 제품 및 기능](https://www.splunk.com/en_us/products.html)
- [Splunk Cloud Platform Service Details 10.7](https://help.splunk.com/en/splunk-cloud-platform/get-started/service-terms-and-policies/10.7/information-about-the-service/splunk-cloud-platform-service-details)
- [Splunk Cloud Platform Experiences](https://help.splunk.com/en/splunk-enterprise/splunk-validated-architectures/splunk-cloud-platform/splunk-cloud-platform-experiences)
- [ES 8.8 Findings](https://help.splunk.com/en/splunk-enterprise-security-8/administer/8.8/findings/monitor-your-security-operations-center-with-findings-in-splunk-enterprise-security)
- [ITSI 5.0 배포 계획](https://help.splunk.com/en/splunk-it-service-intelligence/splunk-it-service-intelligence/install-and-upgrade/5.0/planning/plan-your-itsi-deployment)
- [ITSI 5.0 Event Analytics](https://help.splunk.com/en/splunk-it-service-intelligence/splunk-it-service-intelligence/detect-and-act-on-notable-events/5.0/overview/overview-of-event-analytics-in-itsi)
- [Observability Cloud 제품 개요](https://help.splunk.com/en/splunk-observability-cloud/get-started/splunk-observability-cloud-overview/splunk-observability-cloud-overview)
- [Log Observer Connect](https://help.splunk.com/en/splunk-observability-cloud/manage-data/view-splunk-platform-logs/introduction-to-splunk-log-observer-connect)
