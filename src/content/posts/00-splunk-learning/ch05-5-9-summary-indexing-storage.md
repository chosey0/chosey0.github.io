---
title: "Summary Indexing과 검색 결과 저장 전략"
description: "Summary Indexing의 원리와 효율, Scheduled Report와 collect·sistats 구현 방식, stash 라이선스 규칙, Summary Index와 Lookup 저장 전략, 평균 왜곡·중복·누락 방지 설계 기준을 정리한다."
category: 00-splunk-learning
publishedAt: "2026-12-18T10:12:00+09:00"
chapter: 5
section: 9
tags: [Splunk, SplunkConfiguration, SummaryIndexing, collect, stash, outputlookup, SearchOptimization]
draft: false
---

## 개요

이전 편([Saved Search와 예약 검색 자동화: Report와 Alert](/posts/00-splunk-learning/ch05-5-8-saved-search-report-alert/))에서 반복 검색을 예약 실행하고 Report와 Alert로 자동화하는 원리를 살펴보았다. 그러나 Search Artifact는 보관 기간(TTL)과 관리 정책에 따라 만료되는 임시 결과물이다. 매일 100만 건씩 쌓이는 인증·웹 로그의 월간 또는 연간 추이를 조회할 때 원본 이벤트를 매번 검색하면 많은 시간과 컴퓨팅 자원이 필요할 수 있다.

이를 해결하는 대표적인 저장·최적화 기법이 **Summary Indexing**(요약 인덱싱)이다. 장기 시계열 이력 대신 현재 장비 상태표나 최신 자산 목록을 관리해야 한다면 Lookup(`outputlookup`) 저장도 고려할 수 있다.

이 글에서는 Splunk Enterprise 공식 문서를 기준으로 이벤트 요약 인덱싱의 원리, 예약 Report와 `collect` 구현 방식, `sistats`의 역할, 라이선스·스토리지 영향, 조회 결과 저장 전략과 중복·누락 방지 기준을 다룬다. 인덱스명과 SPL은 설명용 예시다.

---

## 1. Summary Indexing의 개념과 분석 효율

### 1.1. Summary Indexing이란?

Summary Indexing은 원본 데이터에 대한 검색 결과를 별도의 인덱스에 저장하고, 이후 검색에서 이를 재사용하는 방식이다. 일반적으로 일별·시간별 집계 결과를 전용 인덱스에 누적해 장기간 통계 검색의 처리량을 줄인다. 이벤트 인덱스와 메트릭 인덱스 모두 요약 저장에 사용할 수 있으며, 이 글의 예시는 이벤트 인덱스를 기준으로 한다.

예약 집계 자체는 원본을 검색하므로 CPU·I/O를 소비한다. 다만 동일한 집계를 여러 사용자와 대시보드가 반복 조회할 때 미리 계산한 결과를 재사용하면 전체 비용을 줄일 수 있다.

![원본 로그의 예약 집계와 두 가지 적재 방식, Summary Index 재사용 및 라이선스 규칙](/images/splunk/ch05-5-9-summary-indexing-storage-fig01.svg)

*그림 1. 동일한 요약 데이터에는 Scheduled Report의 Summary Indexing 설정 또는 SPL `collect` 중 한 가지 적재 경로를 선택한다. 기본 이벤트 요약 형식인 `stash`의 인제스트 라이선스 규칙과 Alert 검색 내부 필터링도 함께 확인한다.*

### 1.2. 원본 데이터 vs Summary Data 검색 효율

하루에 100만 건의 이벤트가 발생하고, 일별 전체 건수 한 행만 저장한다고 가정한다.

| 구분 | 원본 인덱스 | Summary Index |
| :--- | ---: | ---: |
| 1일 | 1,000,000건 | 1건 |
| 7일 | 7,000,000건 | 7건 |
| 31일 | 31,000,000건 | 31건 |
| 31일 전체 집계에서 비교할 이벤트 수 | 3,100만 건 | 31건 |

이 사례의 비교 대상 이벤트 수는 100만 분의 1이다. 이는 이벤트 **건수**의 예시이며, 저장 바이트 수·실제 스캔량·검색 시간이 같은 비율로 감소한다는 뜻은 아니다. 집계 차원 수, 필드의 고유값 개수, 검색 조건, 인덱스 구조 및 예약 집계 비용에 따라 실제 효과는 달라진다. 필요한 차원만 유지하고 원본 검색과 요약 검색의 실행 시간 및 처리량을 비교해 판단한다.

---

## 2. Summary Indexing 구현 방법 2가지와 Alert 연계

먼저 요약 결과를 저장할 이벤트 인덱스(예: `summary_auth`)가 있어야 한다. 기본 제공되는 `summary` 인덱스도 사용할 수 있지만 업무별 접근 권한, 보존 기간 및 용량 정책을 구분하려면 전용 인덱스가 유리하다.

### 2.1. 방법 A: Scheduled Report의 Summary Indexing 기능 사용

1. 집계 검색을 작성해 Report로 저장하고 일정하게 예약한다.
2. `Settings → Searches, reports, and alerts → Edit → Edit Summary Indexing`에서 Enable Summary Indexing을 선택한다.
3. Index type을 Event로 지정하고 대상 이벤트 인덱스를 선택한다. 필요하면 Add Fields로 `summary_kind=daily_auth_statistics`처럼 식별 필드를 추가한다.

이 방식은 예약 실행이 완료되면 Splunk가 내부적으로 결과를 수집해 대상 인덱스에 저장한다. SPL 끝에 별도의 `collect`를 추가할 필요가 없다. Report 이름 등 자동으로 부가되는 검색 정보와 명시적인 식별 필드를 사용하면 동일 인덱스에 저장된 다른 요약 데이터를 구분할 수 있다.

관련 설정은 `savedsearches.conf`의 Report 스탠자에 저장된다. 핵심 속성은 다음과 같다.

| 속성 | 의미 |
| --- | --- |
| `action.summary_index = 1` | Summary Indexing 활성화 |
| `action.summary_index._name = summary_auth` | 대상 인덱스 |
| `action.summary_index.summary_kind = daily_auth_statistics` | 요약 이벤트에 식별 필드 추가 |

Splunk는 통계 결과를 다시 집계하는 데 필요한 중간 정보를 생성하는 요약 집계 명령어 `sistats`, `sitimechart`, `sichart`, `sitop`, `sirare`를 제공한다. 예를 들어 평균을 계산하는 Report의 적재 검색에 `sistats avg(response_ms)`를 사용했다면, 해당 요약 인덱스와 Report를 한정해 조회할 때 대응되는 `stats avg(response_ms)`를 사용한다.

**`sistats` 자체는 인덱스에 기록하는 명령어가 아니다.** 요약 통계를 재구성할 수 있는 결과를 만들며, 인덱싱은 Report의 Summary Indexing 설정이나 `collect`가 수행한다. `si*` 결과는 원래 통계 함수 및 저장된 차원에 맞춰 조회해야 하며, 임의의 새 집계나 모든 백분위수의 정확도를 보장하지 않는다. 고유 개수·백분위수와 같이 중간 상태가 큰 집계는 정확도와 저장 비용을 함께 고려한다.

### 2.2. 방법 B: SPL의 collect 명령어 직접 사용

`collect`는 현재 검색 파이프라인의 결과를 지정한 이벤트 인덱스로 보내는 명령어다. 다음은 인증 로그의 일간 결과를 저장하는 예약 검색 예시다. [5.8편](/posts/00-splunk-learning/ch05-5-8-saved-search-report-alert/)과 동일하게 매일 01:00(`0 1 * * *`)에 전날 날짜 범위(`-1d@d` 이상, `@d` 미만)를 조회한다.

```spl
index IN (linux, windows, vpn) tag::eventtype=authentication earliest=-1d@d latest=@d
| bin _time span=1d
| stats count(eval(action="success")) as success_cnt
        count(eval(action="failure")) as failure_cnt by _time sourcetype
| rename sourcetype as original_sourcetype
| collect index=summary_auth source="daily_auth_statistics"
```

- `bin _time span=1d`: 조회한 이벤트를 일 단위로 묶어 요약 이벤트에 집계 기준 시각을 유지한다. 검색 시간대와 일 경계가 일치해야 한다.
- `rename sourcetype as original_sourcetype`: 원본 로그 유형을 별도 차원 필드로 보존한다. 요약 이벤트 자체의 `sourcetype`은 기본적으로 `stash`이므로 원본 메타데이터와 이름이 충돌하지 않도록 구분한다. 원본 `index`, `source`, `host` 역시 필요한 경우 독립적인 이름으로 보존한다.
- `source="daily_auth_statistics"`: 기본 raw 형식에서 집계의 출처를 지정한다.
- `collect`는 결과를 임시 stash 파일로 생성하고 색인 경로로 전달한다. 분산 환경에서는 Search Head에서 생성된 요약 데이터가 대상 Indexer로 전달되도록 출력 설정 및 인덱스 존재 여부를 확인한다. 실제 기록 직후에는 색인 지연이 존재할 수 있다.

적재가 누적된 이후 동일한 요약 종류의 이전 달 인증 합계를 다음과 같이 조회한다.

```spl
index=summary_auth sourcetype=stash source="daily_auth_statistics" earliest=-1mon@mon latest=@mon
| stats sum(success_cnt) as monthly_success
        sum(failure_cnt) as monthly_failure by original_sourcetype
```

이 검색은 원본 인증 유형별로 저장한 건수를 합산한다. `stats count`를 사용하면 원본 이벤트 수가 아니라 요약 행 수를 집계하게 된다.

> **중복 적재 주의:** 동일 집계에 대해 Report의 자동 Summary Indexing과 SPL 내부 `collect`를 동시에 활성화하면 두 개의 적재 경로가 생겨 중복이나 예상치 못한 결과가 발생할 수 있다. 같은 요약 데이터를 만드는 경우 한 방식만 선택한다. `collect`의 기본 `testmode=false`는 실제 기록을 수행하므로 설정을 검토할 때에는 쓰기 여부를 신중하게 확인한다.

### 2.3. Alert와 collect의 실행 순서

`collect`는 Report 전용 기능이 아니므로 Alert 검색에도 포함할 수 있다. 예를 들어 [5.8편](/posts/00-splunk-learning/ch05-5-8-saved-search-report-alert/)의 5분 주기 인증 실패 탐지에 1분의 수집 지연 여유를 반영한 검색에서, 임계치를 넘긴 IP의 요약만 별도 인덱스에 적재할 수 있다.

```spl
index IN (linux, windows, vpn) tag::eventtype=authentication action=failure src=* earliest=-6m@m latest=-1m@m
| stats count as failure_count by src
| where failure_count >= 100
| addinfo
| eval _time=info_min_time
| collect index=summary_security source="auth_failure_spike_ip"
```

`addinfo`는 검색 범위 정보를 추가하고, `_time=info_min_time`은 요약 이벤트를 해당 검색 구간의 시작 시각으로 기록한다. `summary_security` 인덱스는 미리 준비되어 있어야 한다.

**`collect`는 Alert Trigger 평가나 Throttling보다 앞서 SPL 실행 단계에서 수행된다.** 따라서 이 검색에서 `where`를 빼고 Trigger Condition에만 임계치를 설정하면 기준 미만 IP까지 기록될 수 있다. Throttling은 후속 알림을 억제할 뿐 이미 실행한 `collect`를 취소하지 않는다. 실제 발송 이력만 저장하려면 별도의 Alert Action(예: Log Event)을 설계한다.

---

## 3. 요약 이벤트의 메타데이터와 라이선스·스토리지 영향

| 필드 | 의미 | 운영 시 확인할 내용 |
| --- | --- | --- |
| `index` | 적재 대상 인덱스 | 별도 보존 정책 및 권한 |
| `source` | 요약 데이터 출처 | 직접 적재 시 명시적 식별값 |
| `sourcetype` | 기본 raw 이벤트 요약 형식은 `stash` | 원본 로그 유형과 별개 |
| `_time` | 집계 기준 이벤트 시간 | 시간 범위 및 일·시간 경계 |
| `_indextime` | 요약 데이터가 색인된 시간 | 최근 적재 여부와 Backfill 확인 |
| 집계 및 차원 필드 | 통계 수치·분석 축 | `success_cnt`, `failure_cnt`, `original_sourcetype` 등 |

기본 raw 형식의 `collect`에서 이벤트 인덱스로 적재할 때 `addtime=true`가 기본이며, 결과에 `_time`이 있으면 그 값을 이벤트 시각으로 사용한다. 따라서 방금 Backfill한 요약 이벤트라도 `_time`은 과거일 수 있다.

### 3.1. stash와 라이선스 규칙

Splunk Enterprise의 인제스트 용량 기반 라이선스에서는 기본 요약 형식으로 적재한 데이터가 추가 인제스트 사용량에 포함되지 않는다.

| 저장 형식 | 인제스트 용량 기반 라이선스 영향 |
| --- | --- |
| `collect` 기본 raw 형식, `sourcetype=stash` | 추가 사용량 미산정 |
| raw 형식에서 사용자 정의 `sourcetype=auth_summary` 지정 | 요약 데이터 사용량 산정 |
| `output_format=hec`의 기본 `stash_hec` | 기본 요약 소스 유형 사용 시 미산정 |
| 메트릭 요약 기본 `mcollect_stash` | 기본 형식 사용 시 미산정 |

HEC 형식은 원래 소스 유형을 사용하면 라이선스 사용량이 산정될 수 있으며 raw 형식과 달리 `source`, `sourcetype` 옵션을 직접 지정할 수 없다. 이 글의 예시는 기본 raw 형식을 유지한다. 구분은 `source` 또는 별도 식별 필드로 한다.

워크로드 기반 가격 모델에서는 요약 인덱싱 작업의 컴퓨팅 자원 사용량도 산정 대상이다. 따라서 `stash`를 사용한다고 모든 비용이 없어지는 것은 아니다.

> **스토리지와 검색 자원:** 요약 이벤트도 인덱서의 저장 공간과 보존 정책을 사용한다. 원본을 집계하는 예약 검색은 Search Head·Indexer 자원과 동시 실행 슬롯을 사용한다. `indexes.conf`의 `frozenTimePeriodInSecs`, `maxTotalDataSizeMB` 등 보존 및 용량 설정과 라이선스 모델을 함께 고려한다. Splunk Cloud Platform에서도 요약 데이터는 해당 구독의 저장 용량 조건에 영향을 줄 수 있다.

---

## 4. 검색 결과 저장 전략 비교: Summary Index vs Lookup

Summary Index와 Lookup은 검색 결과를 Search Artifact의 TTL과 독립적으로 유지할 때 활용할 수 있다. 시간에 따른 이력을 누적할 것인지, 참조하기 위한 상태표를 관리할 것인지에 따라 적합한 구조가 달라진다.

![Summary Index와 Lookup 저장 전략 비교 및 평균 왜곡·중복·누락 방지 기준](/images/splunk/ch05-5-9-summary-indexing-storage-fig02.svg)

*그림 2. 이력 누적에 적합한 Summary Index와 상태표 관리에 적합한 Lookup을 비교하고, 요약 데이터에서 통계 정확도와 시간 구간을 관리하는 원리를 보여 준다.*

| 비교 항목 | Summary Index (`collect`) | Lookup (`outputlookup`) |
| --- | --- | --- |
| 저장 대상 | 이벤트 인덱스 | CSV Lookup 또는 KV Store Collection |
| 데이터 구조 | 이벤트 시간 기반 이력 | 행·열 테이블 또는 키 기반 레코드 |
| 기본 기록 방식 | 이벤트 추가(Append) | 기본 덮어쓰기; `append=true` 또는 KV Store의 `key_field`로 갱신 가능 |
| 시간 범위 검색 | 이벤트 `_time`과 `earliest`/`latest` 활용 | 저장한 시간 필드를 `where` 등으로 직접 필터링 |
| 확장성 | 대용량 이력의 분산 검색에 적합 | 참조표·상태 데이터에 적합; 크기, 복제 및 동시 갱신 제약 고려 |
| 대표 활용 | 일별·월별 통계, SLA 이력 | 최신 장비 상태, 자산 목록, 참조 IP 목록 |

CSV Lookup의 `limits.conf` 내 `[lookup]`의 `max_memtable_bytes` 기본값인 26,214,400바이트(25MiB)는 메모리 인덱싱 기준이며 CSV 전체 크기의 절대 상한이 아니다. 더 큰 파일은 디스크 인덱싱을 사용하므로 검색 성능과 Knowledge Bundle 전송 비용도 함께 고려한다.

**선택 기준:** 지난 1년 동안 일별 인증 실패 건수를 누적하려면 Summary Index를 사용한다. 현재 장비 목록과 상태를 갱신하려면 Lookup을 고려한다.

```spl
| outputlookup override_if_empty=false status.csv
```

이 옵션은 검색 결과가 0건이면 기존 파일을 삭제하지 않는다. 일시적인 검색 실패나 예상치 못한 빈 결과로부터 기존 표를 보호할 수 있지만, 정말로 대상이 하나도 없어진 경우에는 이전 목록이 그대로 남는 문제가 발생한다. 특히 접근 제어나 차단 목록에서는 최신 갱신 시각과 정상적인 빈 결과를 구분할 수 있도록 설계한다. KV Store의 키 갱신 또한 동시 조회 시 일부 이전 데이터가 반환될 수 있으므로 동시 실행을 통제한다.

---

## 5. Summary Indexing 설계 시 피해야 할 5가지 실무 함정

### 5.1. 평균값(avg)·고유 건수(dc)의 재집계 왜곡

일별 평균의 평균은 각 날짜의 유효 관측 수가 같지 않으면 전체 평균과 달라진다.

| 날짜 | 응답 시간 | 유효 요청 수 | 합계 | 일 평균 |
| --- | --- | ---: | ---: | ---: |
| 1일차 | 100ms | 1 | 100ms | 100ms |
| 2일차 | 각 10ms | 99 | 990ms | 10ms |

일 평균을 단순 평균하면 `(100 + 10) / 2 = 55ms`가 된다. 실제 평균은 `(100 + 990) / (1 + 99) = 10.9ms`로, 약 5배 차이가 난다.

직접 집계할 때는 `sum(response_ms) as total_ms`와 `count(response_ms) as req_cnt`를 따로 저장하고, 조회 시 각각의 합계를 나눈다. 평균의 분모는 전체 이벤트 수가 아니라 유효한 수치가 있는 관측 수여야 한다. 원본 값이 문자열이거나 결측인 경우 숫자 변환과 유효성 검사를 선행하고 분모가 0일 때도 처리한다.

```spl
| stats sum(total_ms) as total_ms sum(req_cnt) as req_cnt
| eval monthly_avg = if(req_cnt>0, total_ms/req_cnt, null())
```

또는 `sistats avg(response_ms)`와 대응되는 `stats avg(response_ms)`를 사용한다.

고유 건수도 마찬가지다. 일별 `dc(user)` 값만 저장하면 같은 사용자가 여러 날에 나타날 때 일별 고유 건수를 합산해서 월별 고유 건수를 구할 수 없다. 해당 함수를 `sistats dc(user)`로 적재하고 대응되는 조회를 사용하는 방식 등을 검토한다. 원본 고유값의 범위와 크기에 따라 저장 비용이 커질 수 있다.

### 5.2. 시간 범위 겹침에 의한 중복 저장

Summary Index에는 기존 행을 덮어쓰는 기본 Upsert 동작이 없다. 동일 구간을 두 번 `collect`하거나 예약 검색 범위가 서로 겹치면 합계를 부풀릴 수 있다.

- 매시간 예약 검색의 범위를 `-65m`~`now`로 설정하면 일반적으로 앞뒤 검색의 5분이 겹친다.
- 일 단위라면 `-1d@d` 이상, `@d` 미만처럼 반개구간을 사용하고 실제 Job의 범위를 확인한다.
- 테스트 목적의 수동 실행이나 Backfill도 실제 기록이 발생할 수 있다. 집계 단위별 식별 키(예: 요약 종류, 집계 날짜 및 차원)를 설계하고 이미 적재된 구간인지 점검한다.

스냅 기반 경계는 정상적인 예약 실행에서 시간 범위를 정렬하는 방법이며, 재시도나 수동 실행까지 포함한 중복 방지를 보장하지 않는다.

### 5.3. 수집 지연·Skipped Search와 Backfill

자정에 즉시 전날 요약을 실행하면 뒤늦게 수집되는 로그가 누락될 수 있다. 검색 실패, 실행 시간이 예약 주기를 초과한 경우, 동시 실행 한도에 의한 Skipped Search 역시 요약 결과에 공백을 만들 수 있다.

[5.8편](/posts/00-splunk-learning/ch05-5-8-saved-search-report-alert/)처럼 검색 종료 경계와 실행 시각을 분리하고 실제 수집 지연 분포에 맞는 여유를 확보한다. Scheduler 로그와 적재 데이터의 시간 범위를 함께 대조한다.

Splunk Enterprise의 자동 Summary Indexing용 예약 검색은 `$SPLUNK_HOME/bin/fill_summary_index.py`로 과거 예약 구간을 재실행하는 Backfill을 지원한다. 지정한 App·검색 이름·시간 범위를 확인하고 중복 검사 옵션을 유지한다. 이 스크립트는 누락된 스케줄 구간을 확인하는 도구로, 이벤트 단위의 중복 여부를 판별하지는 않는다. SPL에 직접 `collect`가 들어간 저장 검색은 이미 적재된 구간을 제외하고 명시적 기간으로 보정하는 방식을 검토한다. Splunk Cloud에서는 스크립트 실행에 Splunk Support의 지원이 필요하다.

요약 구간이 완전히 비어 있는 경우의 재적재와 일부 늦게 도착한 이벤트 때문에 불완전한 구간을 수정하는 작업은 다르다. 불완전한 구간을 단순히 재실행하여 추가하면 기존 결과와 합산되어 중복될 수 있다. 수정된 집계 버전 관리 또는 승인된 재구축 절차와 원본 보존 여부를 고려한다.

### 5.4. 집계 단위(Granularity) 부족과 정보 손실

Summary Index에서 사후에 그룹을 나누려면 해당 차원이 저장되어 있어야 한다. 일별 총 접속 건수만 남겼다면 부서별·장비별 요청을 요약 데이터만으로 다시 분리할 수 없다.

최종 보고서에 필요한 최소 시간 단위와 차원 필드를 미리 정하고, 서로 다른 분석 요구에 따라 요약 종류를 분리할지 검토한다. 모든 필드를 `by`에 넣으면 요약 크기가 커져 성능 이점이 희석될 수 있다. 세부 분석과 재집계를 위한 원본 데이터 보존 정책도 함께 설계한다.

### 5.5. 예약 실행 집중 부하와 보관 정책

여러 일간 요약 검색을 모두 오전 1시에 실행하면 순간 부하가 집중될 수 있다. Cron 분을 0분, 10분, 20분 등으로 분산하거나 `schedule_window`를 활용하고, 예약 검색의 실제 실행 시간과 Skipped 여부를 추적한다. Window와 비기본 Priority 설정의 제약은 5.8편에서 설명했다.

Summary Index의 보관 기간은 보고서의 조회 요구, 감사 정책 및 디스크 예산에 따라 정한다. 원본보다 긴 기간이 필요할 수 있지만 고정된 정답은 없으며, 용량 상한으로 인해 설정한 기간보다 먼저 데이터가 정리될 수도 있다.

---

## 6. 설정 적용 위치 및 검증·트러블슈팅 체크리스트

### 6.1. 인스턴스별 설정 적용 위치

| 설정 | 배치 위치 | 운영 기준 |
| --- | --- | --- |
| `indexes.conf` | Indexer | 인덱스 생성·보존·용량 설정 |
| Indexer Cluster | Cluster Manager의 `$SPLUNK_HOME/etc/manager-apps/` | 클러스터 인덱스에 `repFactor=auto` 지정 후 번들 검증·배포 |
| `savedsearches.conf` | Search Head | 요약 생성 SPL, Cron 및 Summary Indexing Action |
| Search Head Cluster | Deployer 또는 Web UI를 통한 지식 객체 복제 | Captain이 예약 검색 분배를 조율 |

새 인덱스 스탠자 추가 자체는 공식 재시작 판단 기준상 Indexer 재시작이 필요하지 않은 변경이다. 단독 인스턴스의 파일 직접 편집 시 지원되는 반영 절차를 사용하고, 클러스터에서는 번들 검증과 재시작 필요 여부를 확인한 뒤 배포한다. 기존 인덱스의 저장 경로 변경 등 특정 변경에는 재시작이 필요할 수 있다. Search Head에서 요약 이벤트가 실제 대상 Indexer로 전달되고 필요한 쓰기·읽기 권한이 있는지도 확인한다.

### 6.2. 설정 및 저장 데이터 점검

```bash
# Indexer: 대상 인덱스 설정 확인
$SPLUNK_HOME/bin/splunk btool indexes list summary_auth --debug

# Search Head: 요약 적재 예약 검색 설정 확인
$SPLUNK_HOME/bin/splunk btool savedsearches list Daily_Auth_Summary --app=auth_analytics --debug
```

```spl
index=summary_auth earliest=-7d@d latest=@d
| timechart span=1d count by source
```

위 쿼리는 날짜별 **요약 행 수**를 보여 준다. 일별 통계의 차원 수가 달라질 수 있고 실제 원본이 없는 날짜도 있으므로 이 결과만으로 중복과 누락을 확정할 수 없다.

방법 B의 일간 요약에서 날짜·원본 유형당 한 행이 정상이라는 설계라면 다음과 같이 중복 후보를 찾을 수 있다.

```spl
index=summary_auth sourcetype=stash source="daily_auth_statistics" earliest=-7d@d latest=@d
| stats count as summary_rows by _time original_sourcetype
| where summary_rows > 1
```

```spl
index=summary_auth earliest=-7d@d latest=@d
| stats count by source sourcetype
```

소스 유형별 적재 형태를 확인하되 실제 인제스트 사용량은 라이선스 모델과 License Usage Report 등으로 확인한다. 스케줄의 적재 공백은 `index=_internal sourcetype=scheduler`의 `status`, 실행 범위와 원본의 건수 및 예상 요약 키를 함께 비교한다.

### 6.3. 실무 점검 기준 6가지

1. **설정 파일:** 대상 인덱스는 `indexes.conf`, 예약 요약 정의는 `savedsearches.conf`에서 관리한다.
2. **속성:** 적재 경로, 기본 `stash` 형식, 식별 필드, 검색 시간 경계와 원본 메타데이터의 별도 이름 보존 여부를 확인한다.
3. **배치:** Indexer(클러스터는 CM)와 Search Head(SHC는 Deployer 및 복제)를 구분하고 요약 데이터 전달 경로를 확인한다.
4. **변경 반영:** 설정 변경 종류별 reload/restart 요구와 클러스터 번들 검증 결과를 확인한다.
5. **검증:** `btool`로 병합 설정을 보고 대상 인덱스의 메타데이터·날짜·차원별 집계 행 수를 원본 및 Scheduler 로그와 대조한다.
6. **이상 수치 대응:** 두 적재 경로 중복, 겹치는 검색 범위, 수동 재실행, 늦은 이벤트, Skipped Search, 평균·고유 건수의 재집계 방식, 라이선스 산정 유형을 각각 점검한다.

---

Summary Indexing은 반복 통계를 미리 생성하여 장기 보고서와 추이 대시보드가 활용할 수 있도록 별도의 인덱스에 저장한다. Lookup은 갱신 가능한 참조표와 상태 정보 관리에 적합하다. 요약 이벤트의 정확한 시간, 차원 설계, 통계의 재집계 가능성 및 중복·누락 관리를 함께 고려해야 한다.

다음 편에서는 **Data Model Acceleration과 tstats 검색 최적화**를 살펴보고, Summary Indexing·Report Acceleration·Data Model Acceleration의 선택 기준을 정리한다.

- **이전 편:** [Saved Search와 예약 검색 자동화: Report와 Alert](/posts/00-splunk-learning/ch05-5-8-saved-search-report-alert/)
- **다음 편:** Data Model Acceleration과 tstats 검색 최적화 (작성 예정)
- **관련 글:** [Splunk Lookup의 구조와 운영 기준](/posts/00-splunk-learning/ch05-5-5-lookup-architecture/)

---

## 참고 자료

- Splunk Enterprise Documentation — [Use summary indexing for increased search efficiency](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.6/use-data-summaries-to-accelerate-searches/use-summary-indexing-for-increased-search-efficiency)
- Splunk Enterprise Documentation — [Create a summary index in Splunk Web](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.6/use-data-summaries-to-accelerate-searches/create-a-summary-index-in-splunk-web)
- Splunk Enterprise Documentation — [Configure summary indexes](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/9.3/use-data-summaries-to-accelerate-searches/configure-summary-indexes)
- Splunk Enterprise Documentation — [collect](https://help.splunk.com/en/splunk-enterprise/search/spl-search-reference/10.6/search-commands/collect)
- Splunk Enterprise Documentation — [sistats](https://help.splunk.com/en/splunk-enterprise/search/spl-search-reference/9.4/search-commands/sistats)
- Splunk Enterprise Documentation — [outputlookup](https://help.splunk.com/en/splunk-enterprise/spl-search-reference/10.4/search-commands/outputlookup)
- Splunk Enterprise Documentation — [Manage summary index gaps](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.6/use-data-summaries-to-accelerate-searches/manage-summary-index-gaps)
- Splunk Enterprise Documentation — [Determine which indexes.conf changes require restart](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.4/manage-index-storage/determine-which-indexes.conf-changes-require-restart)
- Splunk Enterprise Documentation — [Update common peer configurations and apps](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.6/configure-the-peers/update-common-peer-configurations-and-apps)
- Splunk Enterprise Documentation — [limits.conf](https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/10.4/configuration-file-reference/10.4.3-configuration-file-reference/limits.conf)
