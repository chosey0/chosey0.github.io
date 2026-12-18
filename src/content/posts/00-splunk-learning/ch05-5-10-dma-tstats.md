---
title: "Data Model Acceleration과 tstats 검색 최적화"
description: "Data Model Acceleration의 동작 원리와 TSIDX 요약 저장 구조, from·datamodel·tstats 명령어와 summariesonly 옵션의 차이, 그리고 Summary Indexing·Report Acceleration·DMA의 선택 및 운영 기준을 정리한다."
category: 00-splunk-learning
publishedAt: "2026-12-18T10:25:00+09:00"
chapter: 5
section: 10
tags: [Splunk, SplunkConfiguration, DataModelAcceleration, tstats, TSIDX, summariesonly, SearchOptimization]
draft: false
---

## 개요

이전 편([Summary Indexing과 검색 결과 저장 전략](/posts/00-splunk-learning/ch05-5-9-summary-indexing-storage/))에서 반복 집계 결과를 저장해 장기 통계 검색의 비용을 줄이는 원리를 살펴보았다. Splunk Enterprise Security(ES) 같은 보안 관제 환경에서는 월별 전체 접속 건수처럼 집계 기준이 고정된 보고서뿐 아니라, 사용자별·출발지 IP별·목적지별·행위별로 조건을 바꾸어 분석하는 검색도 필요하다.

5.7편에서 다룬 Data Model은 여러 인덱스의 로그를 표준 구조로 묶는다. 가속화되지 않은 데이터 모델을 검색하면 모델의 검색 조건과 검색 시점 필드 처리 과정이 실행된다. 이 비용을 줄이는 방법이 **Data Model Acceleration**(데이터 모델 가속화, 이하 DMA)이며, 요약 데이터를 활용해 통계를 수행하는 대표적인 명령어가 `tstats`다.

이 글에서는 DMA의 동작과 저장 구조, Data Model 검색 명령어, `summariesonly`의 동작 차이, 세 가지 검색 최적화 전략의 선택 기준, 가속화 설정과 운영 점검 방법을 다룬다. 설정과 SPL은 Splunk Enterprise 환경을 기준으로 설명하며 실제 배포 버전 및 CIM·ES 버전에 따라 세부 설정을 확인해야 한다.

---

## 1. Data Model Acceleration(DMA)의 동작 원리와 저장 구조

### 1.1. Search Head와 Indexer의 역할 분담

DMA는 Data Model에 포함되는 이벤트의 필드와 값을 주기적으로 처리하고, 통계 검색에 사용할 수 있는 TSIDX 요약 파일을 생성하는 기능이다. 이를 통해 지원되는 통계 검색에서 원본 이벤트를 다시 읽고 검색 시점 필드를 재계산하는 비용을 줄일 수 있다.

영구 가속화는 Root Event Dataset, Streaming 명령어만 사용하는 Root Search Dataset 및 해당 하위 데이터셋에 적용할 수 있다. Root Transaction Dataset은 지원하지 않는다. 가속화하려는 모델은 앱 또는 전역으로 공유되어야 하며, 설정에는 `accelerate_datamodel` 권한이 필요하다.

![Data Model Acceleration의 Search Head-Indexer 동작 구조와 요약 저장 경로](/images/splunk/ch05-5-10-dma-tstats-fig01.svg)

*그림 1. Search Head의 가속화 스케줄에 따라 Indexer가 원본 Bucket을 검색하여 TSIDX 요약을 생성·관리한다. tstats는 이용 가능한 요약 또는 원본 데이터를 조건에 맞게 조회한다.*

| 구성 요소 | 담당 역할 | 핵심 영향 |
| --- | --- | --- |
| **Search Head** | 모델 구조(`data/models/*.json`), 가속화 정책(`datamodels.conf`), Summarization Search 예약·분산 실행 관리 | 예약 검색 동시 실행 슬롯 사용 |
| **Indexer** | 원본 Bucket의 이벤트를 대상으로 모델 조건·필드를 평가하고 TSIDX 요약 생성·유지 | CPU·디스크 I/O·추가 스토리지 사용 |
| **TSIDX Summary** | 모델 필드와 값을 통계 검색에 적합한 형태로 사전 색인 | 요약 구간의 원본 이벤트 재처리 감소 |
| **tstats** | 일반 TSIDX 인덱스 필드 또는 Data Model의 요약 및 필요 시 원본 데이터를 사용하여 통계 집계 | 대상 범위와 집계 차원에 따라 검색 비용 감소 |

가속화 정책은 Search Head에 있지만, 요약 파일은 Indexer 계층에 저장된다. 따라서 모델의 가속화 활성화 여부는 Search Head뿐 아니라 Indexer의 처리량과 디스크 여유를 함께 고려하여 결정해야 한다.

### 1.2. 가속화 TSIDX 요약 파일의 저장 경로

요약 파일은 원본 Bucket과 연관되어 관리된다. 한 Bucket에 서로 다른 모델이나 Search Head 계열의 여러 요약이 있을 수 있다. 원본 Bucket이 Frozen으로 만료되면 관련 요약도 정리되므로, DMA는 원본 데이터의 보존 기간과 독립적인 장기 저장소가 아니다.

일반적인 Non-SmartStore 환경의 기본 볼륨 구성과 저장 구조는 다음과 같다.

```text
$SPLUNK_DB/
└── <index_name>/
    ├── db/                                     # Hot / Warm 원본 Bucket
    ├── colddb/                                 # Cold 원본 Bucket
    └── datamodel_summary/
        └── <bucket_id>/
            └── <search_head_or_pool_id>/
                └── DM_<app>_<datamodel_name>/  # 모델별 TSIDX 요약

```

Indexer의 `indexes.conf`에서 `tstatsHomePath`로 요약 파일의 저장 위치를 확인할 수 있다. 다음은 기본 볼륨 참조 형식이다.

```ini
# Non-SmartStore index의 기본 경로 참조 형식
[<index_name>]
tstatsHomePath = volume:_splunk_summaries/$_index_name/datamodel_summary
```

`[volume:_splunk_summaries]`의 실제 경로와 용량 정책은 최종 병합 설정을 확인한다. 기본 볼륨에는 별도 크기 제한이 없을 수 있으며, 상한을 설정하면 오래된 요약이 제거되어 검색 가능한 요약 범위가 줄어들 수 있다. 기존 `tstatsHomePath`나 볼륨 설정을 변경할 때는 Indexer 재시작 및 클러스터 설정 반영 절차를 고려한다.

**SmartStore 주의:**

- SmartStore 인덱스에는 `tstatsHomePath`를 추가하거나 덮어쓰지 않는다. SmartStore와 Non-SmartStore 인덱스를 혼용하면 `[default]`에 사용자 지정 경로를 넣기 전에 적용 범위를 확인한다.
- SmartStore의 요약 저장 및 조회는 원격 저장소와 로컬 Cache Manager 동작에 영향을 받는다.
- Non-SmartStore Indexer Cluster에서는 DMA 요약이 기본적으로 복제되지 않는다. Bucket 검색 복사본의 Primary가 바뀌면 요약 재생성이 필요할 수 있으며, 필요에 따라 요약 복제 기능을 검토한다.

---

## 2. Data Model 검색 명령어 3종과 summariesonly 옵션

### 2.1. from · datamodel · tstats 비교

| 명령어 | 주요 용도 | 특징 |
| --- | --- | --- |
| **from** | 데이터셋의 이벤트 조회 | 데이터 모델 필드를 평탄화하여 간결하게 분석 |
| **datamodel** | 모델 정의 및 데이터셋 검색 점검 | 모드에 따라 JSON 구조, 데이터셋 검색 또는 평탄화된 필드 조회 |
| **tstats** | TSIDX를 활용한 통계 | 가속화된 데이터 모델의 다차원 집계 및 일반 인덱스의 색인 필드 집계 |

```spl
| from datamodel:Authentication.Authentication
| stats count by user action
```

```spl
| datamodel Authentication Authentication flat strict_fields=false
| table _time user src dest action
```

```spl
| tstats summariesonly=true count
  FROM datamodel=Authentication.Authentication
  BY Authentication.user Authentication.action
| rename Authentication.* AS *
```

`tstats`에서 `FROM datamodel=<모델명>.<Root Dataset>` 형태로 모델을 지정한다. 하위 데이터셋을 한정할 때는 `WHERE nodename=<Root Dataset>.<Child Dataset>`을 사용한다. Data Model 검색에서 `BY`에 지정한 필드에는 데이터셋 접두사가 붙을 수 있어 `rename`으로 표시명을 정리하기도 한다.

`tstats`는 Data Model 전용 명령어가 아니다. 일반 이벤트 인덱스에서도 `_time`, `index`, `host`, `source`, `sourcetype` 등 색인 필드로 통계를 수행할 수 있다.

```spl
| tstats count WHERE index IN (linux, windows, vpn)
  BY index host sourcetype
```

일반 `tstats`가 검색 시점에 추출되는 임의 필드를 그대로 사용할 수 있는 것은 아니다. 데이터 모델 가속화 검색에서는 해당 모델의 필드 정의와 검색 조건을 따른다. 또한 `stats count(eval(...))` 같은 표현식을 그대로 `tstats` 통계 함수 내부에 넣을 수 없고, 필요하다면 `WHERE` 조건과 후속 명령어를 활용한다.

### 2.2. summariesonly 옵션과 데이터 누락

`summariesonly`는 가속화 Data Model의 검색에서 사용 가능한 요약만 이용할지를 결정한다.

| 옵션 | 동작 | 주의점 |
| --- | --- | --- |
| **summariesonly=true** | 이용 가능한 가속화 요약 데이터만 조회 | 요약 범위 밖, 아직 요약되지 않은 구간, 요약 장애 구간 등이 제외될 수 있음 |
| **summariesonly=false** (기본값) | 사용 가능한 요약을 활용하고 요약이 없는 범위는 원본 검색으로 보완 | 원본 보존 기간과 모델 조건을 따르며, 미가속화 비중이 높으면 더 오래 걸릴 수 있음 |

예를 들어 최근 30일을 조회하되 Summary Range를 최근 7일로 설정했다면 다음과 같다.

| 검색 대상 | summariesonly=true | summariesonly=false |
| --- | --- | --- |
| 요약이 완료된 구간 | TSIDX 요약 검색 | TSIDX 요약 검색 |
| 요약 범위 밖의 과거 | 요약이 없으면 제외 | 원본 데이터가 남아 있으면 보완 |
| 아직 요약되지 않은 최신 이벤트 | 제외될 수 있음 | 원본 데이터가 검색 가능하면 보완 |

Summary Range는 Bucket 단위로 관리되는 근사 범위다. 따라서 7일을 지정했다고 정확히 7일치만 요약되거나 나머지 23일이 반드시 누락되는 것은 아니다. 초기 생성이나 장애가 있으면 요약 범위가 더 짧아질 수 있고, 경계 Bucket 때문에 지정 범위보다 오래된 데이터의 요약이 남을 수도 있다.

`summariesonly=false`는 없는 데이터를 복구하거나 모든 결과의 완전성을 보장하지 않는다. 모델 범위, 원본 보존 여부, 권한, 수집 지연 및 검색 실패 여부도 확인해야 한다.

모델 정의가 바뀌었을 때 이전 정의로 생성된 요약의 사용 여부는 `allow_old_summaries`로 제어된다. 기본값 `false`를 유지하면 현재 정의와 맞지 않는 요약을 사용하지 않는다. `true`로 바꾸면 이전 정의의 데이터가 섞일 수 있으므로 변경 이후 통계의 일관성을 먼저 검토한다.

---

## 3. Splunk 3대 검색 성능 최적화 전략 비교

Summary Indexing, Report Acceleration, Data Model Acceleration은 모두 미리 처리한 데이터를 재사용하지만 저장 대상과 사용 목적이 다르다.

![summariesonly 옵션별 조회 범위와 Summary Indexing, Report Acceleration, DMA 비교](/images/splunk/ch05-5-10-dma-tstats-fig02.svg)

*그림 2. 30일 검색과 약 7일의 Summary Range를 가정한 요약 전용·혼합 검색 비교 및 세 가지 요약 기반 최적화 전략. 시간 막대는 개념도다.*

| 비교 항목 | Summary Indexing | Report Acceleration | Data Model Acceleration |
| --- | --- | --- | --- |
| **사전 처리 대상** | 특정 검색의 집계 결과 | 가속화 조건을 충족하는 Report의 통계에 필요한 요약 | 모델 Dataset의 필드와 값 |
| **저장 형식** | 별도 이벤트 인덱스의 이벤트(기본 `stash`) | Indexer의 Report 요약 | Indexer의 TSIDX 요약 |
| **저장 위치** | 관리자가 지정한 Summary Index | 원본 Bucket에 연관된 요약 영역(`summaryHomePath`) | `datamodel_summary/`(`tstatsHomePath`) |
| **생성·관리** | Scheduled Report 또는 `collect` | Report 단위 활성화(`savedsearches.conf`) | 모델 단위 활성화(`datamodels.conf`) |
| **조회 방식** | Summary Index의 집계 필드 재집계 | 호환되는 검색에서 요약 자동 활용 | `tstats ... FROM datamodel=...` 등 |
| **주요 활용** | 일간·월간·연간 통계 이력 | 반복되는 특정 Transforming Report의 속도 개선 | ES 탐지, 다차원 분석 |
| **장점과 한계** | 독립 보존 정책 가능 / 사전 집계에서 제외한 차원은 복원 어려움 | 별도 인덱스 불필요 / 가속화 가능한 검색 구조 제약 | 다양한 모델 차원의 빠른 집계 / 추가 요약 생성 및 유지 비용 |

Report Acceleration은 특정 Report에 대해 설정하지만, 동일 요약을 재사용할 수 있는 호환 검색에도 도움이 될 수 있다. DMA의 디스크 점유가 항상 세 방식 중 가장 큰 것도 아니다. 필드 수, 값의 고유성, 집계 정밀도, 기간과 교집합에 따라 비용이 달라진다.

- 원본은 90일만 보존하지만 월간 장애 추이를 3년간 유지하고 싶다면 **Summary Indexing**을 검토한다.
- 반복 실행하는 무거운 Transforming Report가 가속화 조건을 만족한다면 **Report Acceleration**을 검토한다.
- 인증·네트워크 로그를 여러 차원으로 자주 분석한다면 **Data Model Acceleration**과 `tstats`의 조합을 검토한다.

---

## 4. DMA 운영 시 주의사항

1. **초기 요약 생성 부하:** 처음 활성화하면 설정된 대상 기간을 요약하는 검색이 시작된다. 초기 생성은 Indexer CPU와 디스크 I/O 및 예약 검색 슬롯을 사용한다. 여러 모델을 동시에 활성화하기 전에 비피크 시간의 여유를 확인한다.
2. **디스크 용량과 저장 정책:** 원본 인덱스 외 요약 공간을 확보한다. 요약 크기는 데이터량·필드 수·필드 값의 고유성·가속화 기간에 따라 변한다. `tstatsHomePath`와 실제 볼륨을 확인하고 크기 제한이 요약 보존 범위에 미치는 영향도 점검한다.
3. **모델 Constraints와 필드 최소화:** 5.7편의 CIM 인덱스 매크로(`cim_Authentication_indexes` 등)를 해당 데이터 인덱스로 한정하고 필요한 필드와 Dataset을 정의한다. 불필요한 인덱스가 포함되면 가속화 검색 비용이 커질 수 있다.
4. **Summary Range 선정:** 보고서와 탐지에서 고속 조회가 필요한 기간을 기준으로 범위를 정한다. `acceleration.backfill_time`을 별도로 설정하면 초기 요약 범위가 Summary Range보다 짧을 수 있다. 지나치게 좁은 Backfill 기간은 장시간 장애 이후 요약 공백을 유발할 수 있다.
5. **모델 변경 및 Rebuild:** Constraints·필드 정의 등이 바뀌면 이전 요약이 현재 모델과 일치하지 않을 수 있다. 자동 재생성 정책과 재생성 비용을 확인하고, 필요할 때 관리 화면에서 Rebuild를 수행한다.
6. **반영 지연:** 기본 가속화 검색 주기는 5분이지만 실제 요약 반영 지연이 5분 이내라는 보장은 없다. 예약 대기, 검색 실행 시간, 수집 지연 및 초기 생성 상태에 따라 달라진다. 탐지의 검색 시간 오프셋과 `summariesonly` 설정은 실제 지연 분포를 근거로 정한다.
7. **동시 실행 제한:** 모델별 `acceleration.max_concurrent`와 전체 예약 검색 한도를 고려한다. 가속화 작업을 늘리기 전에 핵심 Alert·Report의 스킵 및 Indexer 부하를 확인한다.

추가로 가속화된 Data Model에는 사용자·Role 기반 검색 필터가 적용되지 않는다는 공식 문서의 제한을 확인해야 한다. 이러한 필터를 보안 경계로 가정하지 말고, 모델 공유 권한 및 인덱스 접근 권한을 별도로 검토한다.

---

## 5. 설정 구조와 상태 검증

### 5.1. datamodels.conf 핵심 속성

Splunk Web의 `Settings → Data models → Edit Acceleration`에서 가속화를 활성화할 수 있다. 모델의 가속화 정책은 해당 앱의 `datamodels.conf`에서 관리된다.

```ini
# $SPLUNK_HOME/etc/apps/Splunk_SA_CIM/local/datamodels.conf
[Authentication]
acceleration = true
acceleration.earliest_time = -7d
acceleration.max_time = 3600
acceleration.cron_schedule = */5 * * * *
acceleration.max_concurrent = 3
```

| 속성 | 역할 |
| --- | --- |
| `acceleration` | 영구 가속화 활성화 여부 |
| `acceleration.earliest_time` | Summary Range의 과거 시작 시점 설정 |
| `acceleration.max_time` | 가속화 검색 한 건의 대략적인 최대 실행 시간(초), 기본 3600 |
| `acceleration.cron_schedule` | 요약 검색 실행 주기, 기본 5분 |
| `acceleration.max_concurrent` | 해당 모델의 동시 가속화 검색 최대 수, 기본 3 |

예시는 정책 구조를 나타낸다. 실제 CIM 또는 ES 환경에서는 제품에서 관리하는 가속화 설정이나 기존 앱의 병합 설정을 우선 확인한다.

### 5.2. 적용 위치 및 반영 방식

- **Search Head:** `datamodels.conf` 및 `data/models/*.json`을 관리한다. SHC에서는 앱 패키지 배포에 Deployer를 사용하고, Web UI에서 지원되는 지식 객체 변경은 클러스터 복제 방식에 따른다. 가속화 활성화 및 Rebuild는 Web UI 지원 절차로 수행한다.
- **Indexer:** Non-SmartStore 환경의 `indexes.conf` 및 `tstatsHomePath`를 관리한다. Indexer Cluster에서는 Cluster Manager의 번들 배포 절차를 따른다. 기존 저장 경로 또는 볼륨 변경은 Indexer 재시작이 필요한 설정인지 확인하여 적용한다.
- CLI로 직접 설정을 편집한 경우 `btool` 병합 결과와 실제 런타임 반영 여부를 각각 확인한다. 설정 파일의 리로드 지원 여부는 배포 버전과 파일에 따라 다르다.

### 5.3. 가속화 상태 검증

```bash
# Search Head: 모델 가속화 설정 출처 확인
$SPLUNK_HOME/bin/splunk btool datamodels list Authentication --app=Splunk_SA_CIM --debug

# Indexer: 요약 경로 확인
$SPLUNK_HOME/bin/splunk btool indexes list --debug | grep -i tstatsHomePath

# 설정 파일 일괄 점검
$SPLUNK_HOME/bin/splunk btool check
```

Search Head의 `Settings → Data models`에서 각 모델의 가속화 정보를 펼쳐 완료 상태, 요약 크기 및 범위를 확인할 수 있다. 권한이 있는 사용자는 REST 검색으로 상태를 비교할 수도 있다.

```spl
| rest splunk_server=local /services/admin/summarization count=0 by_tstats=1
| eval size_mib=round('summary.size'/1024/1024, 2)
| table title summary.complete size_mib summary.earliest_time
        summary.latest_time summary.is_inprogress summary.mod_time
        summary.last_error
```

REST 응답의 `summary.complete`는 문서상 요약 완료 상태를 나타낸다. UI의 완료율과 함께 확인하며, 응답이 비율이라는 가정으로 무조건 100을 곱하지 않는다. `summary.size`의 단위는 바이트이므로 위 검색은 MiB로 환산한다. 최근 이벤트가 발생하지 않은 기간에는 요약의 최신 이벤트 시각만으로 가속화 지연을 판단할 수 없다. 마지막 요약 갱신 상태와 데이터 유입 시각을 함께 비교한다.

두 검색의 시간 선택기를 같은 고정 시작·종료 시각으로 맞춘 후 각각 실행하면 요약 포함 범위의 차이를 확인할 수 있다.

```spl
| tstats summariesonly=true count FROM datamodel=Authentication.Authentication
```

```spl
| tstats summariesonly=false count FROM datamodel=Authentication.Authentication
```

건수와 Job Inspector에서 실행 시간·스캔 비용을 비교한다. 동일한 조건에서 건수가 다르다면 가속화 설정 기간, 요약 완료 상태, 수집 지연, 모델 정의 변경 및 요약 누락을 확인한다. 두 결과의 건수가 같더라도 모든 이벤트가 정상 수집되었다는 의미는 아니다.

---

## 6. 실무 트러블슈팅 체크리스트

1. **설정 파일:** 모델 구조는 `data/models/*.json`, 가속화 설정은 `datamodels.conf`, CIM 인덱스 매크로는 해당 앱의 `macros.conf`, Non-SmartStore 요약 경로는 `indexes.conf`에서 확인한다.
2. **속성 및 Dataset 유형:** `acceleration = true`, Summary Range, `summariesonly` 철자, Root Dataset의 가속화 지원 여부와 모델 공유 범위를 확인한다.
3. **인스턴스 배치:** Search Head의 모델·스케줄 정책과 Indexer의 요약 저장소 정책을 구분한다. SmartStore에서는 원격 스토리지·캐시 동작도 점검한다.
4. **설정 반영:** Web UI 활성화 이후 요약 생성이 즉시 완료되는 것은 아니다. CLI 변경은 버전별 리로드·재시작 및 배포 절차를 따르고, 기존 Indexer 요약 경로 변경에는 재시작을 계획한다.
5. **검증:** `btool`로 최종 설정을 확인하고, Data Model 관리 화면과 `admin/summarization` REST 응답으로 요약 범위·완료 상태·용량·오류를 점검한 뒤 동일 시간 범위의 조회 결과를 비교한다.
6. **결과 누락 또는 지연:** 
   - `datamodel` 검색에서는 이벤트가 나오지만 `summariesonly=true`에서는 조회되지 않으면 가속화 활성화 및 완료 상태, 모델 공유 권한, 현재 모델 정의와 요약의 일치 여부를 확인한다.
   - 검색 기간이 요약 범위를 초과하면 `summariesonly=false`의 원본 보완 가능성을 검토한다.
   - Scheduler 로그에서 가속화 검색의 스킵 여부를 확인한다. Indexer의 디스크 여유, 볼륨 상한, 재생성 및 클러스터 Primary 변경에 따른 영향을 함께 살펴본다.
   - `BY`에 지정한 필드가 누락된 이벤트가 그룹 결과에 포함되지 않을 수 있다. 필요한 경우 `fillnull_value` 옵션과 모델 필드의 실제 값을 확인한다.

```spl
index=_internal sourcetype=scheduler savedsearch_name="_ACCELERATE_*"
| stats count by savedsearch_name status reason
```

---

DMA는 Search Head의 예약 요약 검색과 Indexer의 TSIDX 요약 영역을 연결해 다양한 모델 차원의 통계 검색 비용을 줄인다. 독립적인 장기 집계 이력은 Summary Indexing, 호환되는 반복 Report는 Report Acceleration, 표준 데이터셋의 다차원 분석은 DMA와 `tstats`를 우선 검토한다. 가속화 범위와 최신 반영 지연을 조회 요구사항에 맞추고, 원본 보존 기간과 Indexer의 부하를 함께 관리해야 한다.

이로써 Part 4. 검색 자동화와 성능 최적화를 마무리했다. 다음 편에서는 Part 5. 고급 검색 확장으로 넘어가 Search Macro와 Custom Search Command를 다룬다.

- **이전 편:** [Summary Indexing과 검색 결과 저장 전략](/posts/00-splunk-learning/ch05-5-9-summary-indexing-storage/)
- **다음 편:** Search Macro와 Custom Search Command (작성 예정)
- **관련 글:** [Data Model과 CIM 기반 데이터 정규화](/posts/00-splunk-learning/ch05-5-7-datamodel-cim/)

---

## 참고 자료

- Splunk Enterprise Documentation — [Accelerate data models](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.2/use-data-summaries-to-accelerate-searches/accelerate-data-models)
- Splunk Enterprise Documentation — [datamodels.conf](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.2/configuration-file-reference/10.2.0-configuration-file-reference/datamodels.conf)
- Splunk Enterprise SPL Search Reference — [tstats](https://help.splunk.com/en/splunk-enterprise/search/spl-search-reference/10.6/search-commands/tstats)
- Splunk Enterprise SPL Search Reference — [from](https://help.splunk.com/en/splunk-enterprise/search/spl-search-reference/10.6/search-commands/from)
- Splunk Enterprise SPL Search Reference — [datamodel](https://help.splunk.com/en/splunk-enterprise/search/spl-search-reference/10.6/search-commands/datamodel)
- Splunk Enterprise Documentation — [Manage report acceleration](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.6/use-data-summaries-to-accelerate-searches/manage-report-acceleration)
- Splunk Enterprise REST API Reference — [Knowledge endpoint descriptions](https://help.splunk.com/en/splunk-enterprise/rest-api-reference/10.4/knowledge-endpoints/knowledge-endpoint-descriptions)
- Splunk Common Information Model — [Accelerate CIM data models](https://help.splunk.com/en/data-management/common-information-model/6.2/using-the-common-information-model/accelerate-cim-data-models)
