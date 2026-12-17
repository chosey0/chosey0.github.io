---
title: "[Splunk 1.3] Splunk 데이터 처리 흐름"
description: "원본 로그가 Input, Parsing, Indexing, Search 단계를 거쳐 분석되는 데이터 흐름과 Schema-on-Read 동작 원리를 정리한다."
publishedAt: "2026-12-17T10:55:47+09:00"
category: 00-splunk-learning
chapter: 1
section: 3
tags: ["Splunk","DataFlow","IndexingPipeline","SchemaOnRead","IndexTime","SearchTime"]
draft: false
---

## 개요

Splunk 장애 분석에서 "어느 단계에서 데이터가 가공되는지"를 구분하는 것은 중요하다. 이미 저장된 과거 로그의 타임스탬프를 고치려는데 설정이 반영되지 않거나, 필드 추출 규칙을 변경하자 과거 데이터의 검색 결과까지 바뀌는 현상은 모두 **Index-time과 Search-time의 차이**에서 비롯된다.

이 글에서는 머신 데이터가 Splunk에 들어와 검색 화면에 표시되기까지의 **4대 처리 흐름(Input → Parsing → Indexing → Search)**과 Schema-on-Read(읽기 시점 스키마) 원리를 정리한다. Splunk Enterprise의 일반적인 이벤트 데이터 처리에 관한 개념적 설명이며, 입력 종류와 인스턴스 구성에 따라 실제 세부 파이프라인은 달라진다. 예시는 학습용 가상 데이터다.

---

## 1. Splunk End-to-End 데이터 처리 흐름

Splunk 내부의 데이터 여정은 크게 **데이터를 수집하고 저장하는 과정(Index-time 처리 포함)**과 **저장된 데이터를 조회·해석하는 과정(Search-time)**으로 나뉜다. 학습 관점에서는 Input → Parsing → Indexing → Search의 네 단계로 이해할 수 있다.

![Splunk End-to-End 데이터 처리 흐름도: Input, Parsing, Indexing, Search 4단계](/images/splunk/ch01-1-3-splunk-data-flow-fig01.svg)

*그림 1. 머신 데이터가 수집, 파싱, 인덱싱을 거쳐 저장되고 Search-time에 해석되는 개념적 흐름.*

### 1.1. 1단계: Input (데이터 수집)

모니터링 대상 파일, 네트워크 포트(Syslog TCP/UDP), 스크립트 출력, HTTP Event Collector(HEC) 등으로부터 데이터를 입력받는 단계다.

- 일반 파일 모니터 입력에서는 데이터를 블록 단위로 읽어 처리한다. 원시 스트림의 블록 크기를 모든 입력의 고정 64KB로 일반화할 수는 없다. HEC 이벤트 입력처럼 이미 이벤트 경계나 메타데이터가 주어진 입력도 있다.
- 데이터 출처를 식별하는 `host`, `source`, `sourcetype` 등 기본 메타데이터를 입력 설정에 따라 부여한다.
- 분산 환경에서는 UF/HF 같은 Forwarder가 수집과 전달을 맡는 경우가 많다. 인스턴스별 역할은 `2.2 Splunk 인스턴스의 종류와 역할`에서 다룬다.

### 1.2. 2단계: Parsing (데이터 파싱 및 이벤트화)

원시 스트림을 의미 있는 **개별 이벤트(Event)** 단위로 해석하고 필요한 변환을 수행하는 단계다. 개념적으로 다음 작업을 포함하며, 실제 세부 처리 순서는 입력 유형 및 파싱·병합·타이핑 파이프라인에 따라 달라질 수 있다.

1. **이벤트 경계 분리(Line Breaking & Merging):** 개행 문자나 정규표현식 기준으로 로그를 자르거나 Java 스택 트레이스처럼 여러 줄을 하나의 이벤트로 구성한다.
2. **타임스탬프 추출(Timestamp Extraction):** 로그의 시간 문자열, 입력 메타데이터 또는 대체 시간 규칙 등을 통해 이벤트 시각 `_time`을 결정한다.
3. **인덱싱 시점 변환(Index-time Transformation):** 필요한 경우 민감정보 마스킹, 불필요 로그 폐기(`nullQueue`), 특정 인덱스 라우팅 등을 수행한다.

이벤트를 파싱하는 역할을 수행하는 HF 또는 Indexer에 해당 설정을 적용해야 한다. UF의 구조화 입력 처리 등 예외는 별도로 확인한다. 구체적인 `LINE_BREAKER`, `TIME_FORMAT` 설정은 `3.9 Splunk 인덱싱 파이프라인과 데이터 파싱`에서 다룬다.

### 1.3. 3단계: Indexing (색인 및 디스크 저장)

처리된 이벤트를 검색할 수 있도록 색인 정보를 생성하여 인덱스에 저장하는 단계다.

- **문자열 분할(Segmentation):** 구성된 분할 규칙에 따라 검색 가능한 키워드와 토큰 정보를 만든다.
- **저장 구조:** 일반적인 이벤트 인덱스의 Bucket에는 압축된 이벤트 텍스트를 담는 `rawdata` 저널과 검색용 `.tsidx` 파일 등이 존재한다. 시간 및 키워드 색인을 활용해 조회 대상 범위를 줄일 수 있다. 실제 검색 시간은 데이터 분포, 검색 조건, 리소스 등에 따라 달라진다.

Bucket 구조와 생명주기는 `4.2~4.3`에서 다룬다.

### 1.4. 4단계: Search (검색 및 동적 해석)

사용자가 Splunk Web이나 API로 SPL(Search Processing Language) 쿼리를 실행하면 검색 작업이 수행된다.

- **후보 필터링:** 검색 조건에 따라 이벤트 시간 범위와 키워드 색인을 활용해 조회 대상을 줄인다.
- **이벤트 로드 및 동적 필드 추출:** 필요한 이벤트 데이터를 읽어 검색 시점 필드 추출, Knowledge Object, Lookup 등을 적용하고 통계 및 시각화 결과를 생성한다.

검색 유형에 따라 모든 원본 이벤트를 로드할 필요가 없는 경우도 있다. 분산 환경에서는 Search Head와 Indexer가 검색 작업을 분담한다.

---

## 2. Schema-on-Read의 동작 원리와 실무 의미

전통적인 정형 관계형 테이블은 데이터를 적재하기 전 컬럼을 정의하는 Schema-on-Write 방식을 사용한다. Splunk는 일반적으로 **인덱싱 시점에 필요한 구조를 확정하고 추가 필드 해석을 검색 시점에 수행하는 Schema-on-Read** 방식을 활용한다. 필요한 경우 인덱스 시점에 사용자 정의 필드를 추출할 수도 있다.

![Index-time 확정 항목과 Search-time 동적 해석 경계 비교도](/images/splunk/ch01-1-3-splunk-data-flow-fig02.svg)

*그림 2. 저장 시점에 확정되는 이벤트 경계·시간·메타데이터와 검색 시점에 해석되는 필드·Lookup·계산 필드의 차이.*

예를 들어 아래와 같은 웹 서버 로그 한 줄이 수집되었다고 가정해 보자.

```text
203.0.113.14 - - [17/Dec/2026:14:15:02 +0900] "POST /api/v1/checkout HTTP/1.1" 503 412 1.842
```

- **Index-time에 확정되는 것:** 이 한 줄이 하나의 이벤트라는 경계, 이벤트 시각 `_time`(표시 예: `2026-12-17 14:15:02 +0900`), 기본 메타데이터(`host=web-01.example.com`, `source=/var/log/nginx/access.log`, `sourcetype=lab:nginx:access`), 저장된 이벤트 텍스트(`_raw`)와 색인 정보다. 이 예시에서는 `503`과 `1.842`를 인덱스 시점 사용자 정의 필드로 고정하지 않는다고 가정한다.
- **Search-time에 동적으로 해석되는 것:** 적절한 필드 추출 규칙이 설정되어 있으면 `status=503`, `http_method=POST`, `uri_path=/api/v1/checkout`, `response_time=1.842`를 추출할 수 있다. 이 로그는 일반 Key-Value 문자열이 아니므로 정규표현식 등 해당 형식에 맞는 규칙이 필요하다. 신규 `trace_id=abc991` 필드가 추가되면 이벤트 경계·시간 인식이 유지되는지 확인한 후 검색 시점 규칙을 보완할 수 있다.

### Index-time vs Search-time 핵심 비교

| 구분 | Index-time (수집·파싱·색인) | Search-time (검색) |
| :--- | :--- | :--- |
| **실행 시점** | 해당 이벤트가 수집되어 인덱싱될 때 | 검색 작업이 수행될 때 |
| **주요 처리 작업** | 경계, 시간, 마스킹·폐기, 라우팅, 색인 | 필드 추출, 별칭, 계산, Lookup, 분류·통계 |
| **원본(`_raw`) 변경** | 가능 (마스킹·필터링·잘림 등) | 검색 결과의 값은 변경할 수 있으나 저장 원문은 바뀌지 않음 |
| **과거 데이터 소급 적용** | 기존 인덱싱 결과에 자동 반영되지 않음 | 저장된 데이터와 규칙 범위 내에서 새 검색에 반영 |
| **자원 및 용량 영향** | 인덱스 필드 증가 시 저장·인덱싱 부하 가능 | 검색 CPU·메모리·검색 아티팩트 및 가속 저장소 등 사용 가능 |

---

## 3. 실무에서 반드시 기억할 설계·트러블슈팅 체크포인트

1. **파싱 규칙은 수집 전 테스트한다:** `LINE_BREAKER`가 잘못되어 스택 트레이스가 여러 이벤트로 나뉘거나 타임존 오류로 `_time`이 어긋난 경우, 규칙을 고쳐도 이미 인덱싱된 데이터는 자동 수정되지 않는다. 원본 데이터가 남아 있고 필요한 승인을 받았다면 재수집·재인덱싱을 검토할 수 있다. 신규 연동 시 테스트 인덱스에서 샘플을 확인한다.
2. **필드 추출은 특별한 이유가 없다면 Search-time을 우선한다:** 모든 필드를 Index-time에 추출하면 추가 저장 용량과 처리 부하가 발생할 수 있다. 경계, 시간, 민감정보 마스킹, 폐기, 라우팅 등 저장 전에 필요한 작업은 미리 처리하고, 인덱스 필드는 필요한 경우에 검증 후 사용한다.
3. **데이터 이상 발견 시 처리 단계별로 원인을 좁힌다:** 데이터가 전혀 보이지 않으면 Input·전송·Indexer 상태와 시간 범위·인덱스 권한을 확인한다. 줄이나 시간이 틀리면 Parsing과 sourcetype 매칭을 확인한다. 저장 및 수신 오류는 Indexing과 디스크·Queue 상태를 확인한다. 필드 추출과 검색 결과가 문제라면 Search-time 규칙, 지식 객체 권한 및 SPL을 확인한다.

---

## 핵심 내용 정리

Splunk의 데이터 처리 흐름은 Input → Parsing → Indexing으로 이어지는 수집·저장 과정과 저장된 데이터를 해석하는 Search-time의 역할 분리로 이해할 수 있다. 저장 전에 처리해야 할 조건과 검색 시점에 유연하게 해석할 요소를 구분해야 정확한 설정 위치와 트러블슈팅 방향을 잡을 수 있다.

- **이전 편:** [[Splunk 1.2] Splunk 제품군 및 주요 솔루션](/posts/00-splunk-learning/ch01-1-2-splunk-products-and-solutions/)
- **다음 편:** [[Splunk 1.4] Splunk의 기본 사용 환경과 주요 개념](/posts/00-splunk-learning/ch01-1-4-splunk-environment-and-concepts/)
- **관련 글:** `3.9 Splunk 인덱싱 파이프라인과 데이터 파싱` (작성 예정)

## 참고 자료

- [Splunk Enterprise — Indexing overview](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.6/indexing-overview/how-indexing-works)
- [Splunk Enterprise — When Splunk software extracts fields](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.0/fields-and-field-extractions/when-splunk-software-extracts-fields)
- [Splunk Enterprise — Use default fields](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/9.2/fields-and-field-extractions/use-default-fields)
