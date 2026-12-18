---
title: "Saved Search와 예약 검색 자동화: Report와 Alert"
description: "Saved Search의 실행 생명주기와 Search Job·Artifact, Cron과 검색 범위 분리, 스케줄러 운영 설정, Report와 Alert의 트리거·중복 억제·Actions, savedsearches.conf 검증을 정리한다."
category: 00-splunk-learning
publishedAt: "2026-12-18T10:05:03+09:00"
chapter: 5
section: 8
tags: [Splunk, SplunkConfiguration, SavedSearch, ScheduledSearch, Report, Alert, Scheduler]
draft: false
---

## 개요

[5.7편](/posts/00-splunk-learning/ch05-5-7-datamodel-cim/)까지 설정 파일의 병합 원리, App 구조, 필드 정규화, Lookup, Event Type·Tag, CIM Data Model을 살펴보았다. 이제 구축한 분석 로직을 반복 실행하고 결과를 활용하는 검색 자동화와 성능 최적화 영역으로 넘어간다.

Splunk의 Saved Search 기능은 반복해서 사용할 검색문과 시간 범위, 실행 주기 및 후속 조치 설정을 저장한다. 이를 활용하면 일정에 따라 보고서를 생성하거나, 지정한 탐지 조건을 충족했을 때 알림을 발생시킬 수 있다. 예약 검색 결과를 재사용하도록 구성하면 여러 사용자가 동일한 검색을 반복하는 비용도 줄일 수 있다.

이 글은 Splunk Enterprise 10.6 공식 문서를 기준으로 한다. 실습은 Chapter 05 공통 가상 인증 로그 환경(`auth_analytics` App)을 이어서 사용한다. 설정과 검증 결과는 설명용 예시이며, 실제 고객사 데이터 또는 실제 Splunk 실행 결과를 기록한 것은 아니다.

---

## 1. Saved Search의 개념과 검색 실행 생명주기

### 1.1. Saved Search가 저장하는 것

Saved Search는 SPL 검색문, 검색 대상 시간 범위, 스케줄, 후속 조치 등을 정의하는 지식 객체다. 설정의 본체는 `savedsearches.conf`에 저장된다. 모든 Saved Search가 자동으로 실행되는 것은 아니며, 예약 실행을 활성화한 객체만 Scheduler가 일정에 따라 실행한다.

검색을 실행하면 Search Job이 만들어지고, 검색 결과와 실행 관련 정보는 Search Artifact로 보관된다. Artifact는 지정된 보관 기간(TTL)과 관리 정책에 따라 만료될 수 있으므로 장기 저장소처럼 사용할 수 없다. 이력을 장기간 누적해야 한다면 Summary Indexing을, 기준 정보나 최신 상태를 갱신하려면 Lookup을 별도로 구성한다.

![Saved Search의 예약 실행 생명주기 및 Cron과 검색 시간 범위 분리](/images/splunk/ch05-5-8-saved-search-report-alert-fig01.svg)

*그림 1. 예약 Saved Search의 실행 생명주기와 선택적인 결과 저장·활용 방식. 매일 01:00 예약 실행이 전날의 이벤트 시간 범위와 분리되는 예시(도식의 시간 축 간격은 실제 비율과 다름).*

### 1.2. 핵심 개념 6가지

| 개념 | 의미 및 역할 | 보관 성격과 활용 |
| --- | --- | --- |
| **Saved Search** | SPL, 시간 범위, 스케줄, Actions 등 검색 정의 | 설정 객체 |
| **Scheduled Search** | 예약 실행이 활성화된 Saved Search | Cron 일정에 맞춰 Job 실행 |
| **Search Job** | 사용자의 요청 또는 Scheduler에 의해 실행되는 작업 | 고유 식별자 SID(Search ID), 실행 상태·리소스 추적 |
| **Search Artifact** | Job 실행 과정에서 생성되는 결과·메타데이터 등 | TTL 동안 보관, 조건 충족 시 `loadjob`으로 재조회 |
| **Summary Index** | 검색·집계 결과를 별도의 인덱스에 적재 | 인덱스의 보존 정책과 저장 용량에 따라 관리 |
| **Lookup** | 검색 결과를 참조할 수 있는 테이블로 저장 | `outputlookup` 등으로 CSV 또는 KV Store 갱신 |

검색 Artifact는 일반적으로 Search Head의 `$SPLUNK_HOME/var/run/splunk/dispatch/<SID>/`에 생성된다. SHC에서는 예정된 저장 검색의 Artifact가 복제 정책에 따라 여러 멤버에 복제될 수 있다. 모든 Job의 결과가 자동으로 모든 멤버에 복제되는 것은 아니다.

`dispatch.ttl`은 예약 검색의 Artifact 보관 기간을 초 또는 실행 주기의 배수로 지정한다. 예를 들어 매시간 실행하는 검색에서 `2p`는 두 시간이다. 실행된 Action이 자체 TTL을 정하는 경우 해당 Action의 TTL이 적용될 수 있다. 여러 Action이 실행되면 그중 가장 긴 Action TTL을 따른다.

### 1.3. 예약 검색 결과 재사용과 대시보드

통계 검색을 미리 실행해 두고 보관 중인 결과를 읽도록 대시보드를 구성하면, 사용자가 접속할 때마다 원본 인덱스를 다시 검색하는 비용을 줄일 수 있다.

~~~spl
| loadjob savedsearch="svc_auth:auth_analytics:Report_Daily_Auth"
~~~

`svc_auth`는 실습용 소유자 예시다. 실제 Saved Search의 Owner, App, 이름을 정확히 입력하고 적절한 시간 범위를 선택한다. `loadjob`은 조건에 맞는 보관 중인 완료 Artifact를 읽는다. 최근 Job이 실패했거나 이전 결과만 남아 있을 수 있으므로, 검색 결과의 기준 시각과 갱신 여부도 함께 확인한다. 실시간 검색 결과에는 `loadjob`을 사용할 수 없다.

반면 `| savedsearch Report_Daily_Auth`와 같이 저장된 검색 정의를 호출하면 검색을 다시 실행한다. Saved Search를 만들거나 대시보드에서 보고서를 참조하는 것만으로 모든 검색이 항상 캐시된다거나 최신값을 즉시 보장한다고 가정해서는 안 된다. `loadjob` 재사용, 예약 보고서 참조, Summary Index 조회 등 목적에 맞는 방식을 선택한다.

---

## 2. 예약 검색과 Search Scheduler

### 2.1. Cron 표현식

Splunk의 예약 검색은 분·시·일·월·요일 순서의 5필드 Cron 표현식으로 실행 일정을 지정한다. 아래는 Search Head가 현지 시간대로 설정된 환경의 예시다.

| Cron 표현식 | 실행 일정 | 대표 용도 |
| --- | --- | --- |
| `*/5 * * * *` | 5분마다 | 짧은 주기의 이상 탐지 |
| `0 * * * *` | 매시간 정각 | 시간별 통계 |
| `0 1 * * *` | 매일 01:00 | 전날 일간 통계 |
| `0 9 * * 1` | 매주 월요일 09:00 | 주간 보고 |
| `0 9 1 * *` | 매월 1일 09:00 | 월간 보고 |

Splunk Enterprise의 Cron은 기본적으로 Search Head가 사용하는 시간대에 따라 해석된다. Splunk Cloud Platform의 Cron 시간대는 UTC라는 차이가 있다. Search Head의 설정, Saved Search의 Scheduled time 표시, 소유자의 검색 시간대와 실제 검색 경계가 일치하는지 확인한다. 특히 `@d`와 같은 단위 절삭(Snap-to-time)은 검색 시간대의 날짜 경계를 기준으로 하므로 DST가 있는 지역에서는 하루가 항상 24시간인 것은 아니다.

### 2.2. 실행 시각과 검색 시간 범위의 분리

Cron은 언제 실행할지를, `dispatch.earliest_time`과 `dispatch.latest_time`은 어느 이벤트 시간 범위를 검색할지를 결정한다. Splunk의 일반 이벤트 시간 검색 조건은 `earliest <= _time < latest`이다.

예를 들어 전날 인증 로그를 집계할 때 자정에 바로 실행하면 23:59:55에 발생한 이벤트가 아직 수집·색인되지 않았을 수 있다.

| 속성 | 설정 예시 | 의미 |
| --- | --- | --- |
| `cron_schedule` | `0 1 * * *` | 당일 01:00 예약 실행 |
| `dispatch.earliest_time` | `-1d@d` | 전날 00:00 포함 |
| `dispatch.latest_time` | `@d` | 당일 00:00 제외 |

서울 시간대를 기준으로 12월 18일 01:00에 실행할 경우, 12월 17일 00:00부터 12월 18일 00:00 직전까지 검색한다. 하루 범위와 별도로 한 시간의 수집 지연 여유를 둔 것이다. Scheduler의 부하로 실제 실행이 늦어질 수도 있다.

5분 주기의 Alert도 같은 원리를 적용할 수 있다. 1분의 지연 여유를 주면서 5분씩 겹치지 않는 이벤트 시간 범위를 조회하는 예다.

| 예정 실행 시각 | Earliest: `-6m@m` | Latest: `-1m@m` (미포함) |
| --- | --- | --- |
| 10:05 | 09:59 | 10:04 |
| 10:10 | 10:04 | 10:09 |
| 10:15 | 10:09 | 10:14 |

이는 정상적인 예정 실행을 가정한 예시이며, 스킵·실패·지연 및 시간이 잘못 파싱된 데이터까지 해결하지는 않는다. 실제 Job Inspector의 검색 범위와 Scheduler 로그에서 Scheduled time·Dispatch time을 검증한다. 시간 범위와 Cron 주기가 서로 다르면 의도하지 않은 중복 또는 공백이 생긴다. 이동 창의 중첩이 필요한 탐지에는 중복 억제와 별도의 검증이 필요하다.

수집 지연은 평균값만으로 결정하지 않는다. 일부 소스의 지연 분포와 상위 백분위수, 시간 파싱 오류 및 장애 시 발생하는 지연을 함께 확인한다.

~~~spl
index IN (linux, windows, vpn) tag::eventtype=authentication earliest=-24h
| eval latency_sec=_indextime-_time
| stats count avg(latency_sec) AS avg_sec
    perc95(latency_sec) AS p95_sec perc99(latency_sec) AS p99_sec
    max(latency_sec) AS max_sec
    count(eval(latency_sec<0)) AS negative_count by sourcetype
~~~

오래된 로그를 재수집하거나 실습용 과거 이벤트를 지금 색인하면 지연 값이 크게 나타날 수 있다. 음수는 이벤트 시계 또는 파싱 문제 등을 의심해 점검한다. 위 수치와 탐지 지연 허용 시간을 근거로 버퍼를 정하고, 버퍼보다 늦게 들어온 데이터의 재처리 방안도 마련한다.

### 2.3. Scheduler의 핵심 운영 매개변수

같은 시각에 실행하는 검색이 많으면 CPU·메모리 사용량과 검색 동시 실행 한도를 놓고 경쟁한다. Scheduler는 실행 가능 여부와 우선순위를 판단해 작업을 배정한다.

| 관리 항목 | 의미 및 운영 목적 |
| --- | --- |
| **Search Concurrency** | 전체 검색 동시 실행 한도 및 예약 검색에 할당된 비율. `limits.conf`의 `[search]`, `[scheduler]` 및 Role 등의 제한 확인 |
| **Schedule Window** | 실행 시각의 유연성을 지정해 낮은 우선순위 검색을 지연시킬 수 있는 시간(분). `0` 또는 `auto`, 주기보다 짧은 양의 정수 |
| **Schedule Priority** | 검색 간 우선순위 조정. `default` / `higher` / `highest` |
| **Skipped Search** | 리소스 경합 등으로 예정된 검색이 실행되지 않은 상태 |
| **Ingestion Latency** | 이벤트 시간과 색인 시간 차이. 검색 종료 시각과 실행 일정 사이의 여유 시간을 결정하는 기준 |
| **Backfill** | 누락된 과거 시간 범위를 다시 검색하여 결과를 보충하는 작업 |

`schedule_priority`를 높이려면 Owner에게 `edit_search_schedule_priority` Capability가 필요하다. 기본이 아닌 우선순위와 0이 아닌 `schedule_window`는 상호 배타적이다. 두 설정을 모두 부여해도 양쪽 효과를 동시에 얻는다고 가정할 수 없다. 소유자 권한에 따라 우선순위 또는 Window가 적용된다.

`schedule_window=auto`는 낮은 우선순위의 보고서가 정확히 정각에 시작하지 않아도 될 때 유용하다. 1분 주기 검색에서는 Window 설정을 권장하지 않으며, 검색 주기에 맞춰 Cron의 분 값을 분산하는 방법도 검토한다. 스케줄 윈도우로 일시적인 경합을 완화할 수 있지만, 모든 Job의 실행을 보장하지 않는다.

### 2.4. Real-time Scheduling과 Continuous Scheduling

아래 두 설정은 예약 검색의 다음 실행 시각을 계산하는 정책이다. 실시간으로 계속 수행하는 Real-time Search 및 Real-time Alert의 검색 유형과 구분해야 한다.

| `realtime_schedule` | Scheduler의 처리 방식 | 운영 사례 |
| --- | --- | --- |
| `1` (기본값) | 현재 시각을 기준으로 다음 실행 시각 계산. 최신 시간 범위를 우선하기 위해 일부 실행 구간을 건너뛸 수 있음 | 최신 상태 탐지 |
| `0` | 마지막 실행 시각을 기준으로 다음 실행 시각 계산. 예정 구간을 건너뛰지 않도록 순차 진행하되 밀릴 수 있음 | Summary Indexing 등 구간의 연속성이 중요한 작업 |

기본적으로 Real-time Scheduling 계층의 검색이 Continuous Scheduling보다 우선한다. `higher`는 같은 스케줄링 계층에서의 우선순위를 높이며 `highest`는 계층 간 비교에도 영향을 준다. 중요 검색에만 높은 우선순위를 부여한다. Summary Indexing이 활성화된 보고서는 별도 강제 설정이 없으면 Continuous Scheduling을 사용하는 것이 기본 동작이다.

Continuous Scheduling은 누락 없는 적재를 위한 선택지이지만, 개별 검색의 실행 오류나 원본 데이터의 수집 지연을 없애지는 않는다. Splunk의 Durable Search 기능도 실패·부분 결과의 재처리를 지원하며 별도 제약과 설정이 있다. 운영 환경에서 수동으로 Backfill할 때는 중복 적재와 알림 재발송을 예방해야 한다.

---

## 3. Report와 Alert의 동작 방식

Report와 Alert는 모두 Saved Search를 활용한다. Report는 검색 또는 Pivot을 저장해 반복 분석에 활용하고, Alert는 실행된 검색 결과에 트리거 조건을 적용해 후속 조치를 수행한다.

![Report와 Alert의 동작 구조 및 Scheduler 운영 통제 요소 비교](/images/splunk/ch05-5-8-saved-search-report-alert-fig02.svg)

*그림 2. 예약 보고서와 조건 기반 알림의 정상 동작 흐름. Alert의 조건 평가와 중복 억제 이후 설정된 Action이 수행되며, 하단은 Scheduler 및 권한 관리의 점검 요소다.*

### 3.1. 핵심 비교

| 구분 | Report | Alert |
| --- | --- | --- |
| 목적 | 통계, 추이, 정기 보고, 대시보드 | 조건 기반 이상 탐지와 대응 |
| 실행 방식 | 수동 또는 예약 실행 | 예약 실행 또는 Real-time Search |
| 트리거 조건 | 예약 Report의 설정된 Action은 실행 완료 시 결과 건수와 무관하게 수행되는 방식 | 정의된 트리거 조건을 만족할 때 후속 Action 수행 |
| 중복 억제 | 일반적인 Report는 사용하지 않음 | Once 또는 Per Result 방식에 따라 억제 구성 |
| 이메일·외부 연동 | 예약 실행 결과 발송 등 | 경보 발생 시 발송, Webhook, Custom Action 등 |
| 장기 저장 | Summary Indexing Action 또는 SPL로 명시적 저장 | 명시적 저장 가능. SPL 내 저장과 Alert Action의 실행 시점을 구분해야 함 |

### 3.2. Report — 일간 인증 현황

[5.6편](/posts/00-splunk-learning/ch05-5-6-eventtype-tag/)에서 만든 인증 Event Type 태그 및 [5.7편](/posts/00-splunk-learning/ch05-5-7-datamodel-cim/) 정규화 필드를 사용해 인증 이벤트만 집계한다.

~~~spl
index IN (linux, windows, vpn) tag::eventtype=authentication earliest=-1d@d latest=@d
| stats count AS total
    count(eval(action="success")) AS success_cnt
    count(eval(action="failure")) AS failure_cnt by sourcetype
~~~

`total`에는 성공·실패 외의 상태도 포함될 수 있다. 따라서 `total`이 성공과 실패의 합과 다르면 `pending`, `error` 또는 미분류 값이 존재하는지 확인한다.

Report는 Web UI에서 `Save As → Report`로 저장하고 필요하면 Schedule을 설정한다. 일간 보고서라면 완료 후 이메일 발송, Summary Indexing 또는 대시보드 결과 재사용을 각각 구성할 수 있다.

### 3.3. Alert — 5분간 인증 실패 급증 탐지

다음은 1분 수집 지연을 고려한 5분 검색 범위에서 동일 출발지 IP의 로그인 실패가 100건 이상 발생하는 경우를 남기는 개념 예시다. 실제 운영 임계치는 정상 인증 패턴을 분석해 결정한다.

~~~spl
index IN (linux, windows, vpn) tag::eventtype=authentication action=failure src=* earliest=-6m@m latest=-1m@m
| stats count AS failure_count by src
| where failure_count >= 100
~~~

Search 결과에 남는 행은 원시 이벤트 한 건 한 건이 아니라 임계치를 넘긴 IP별 집계 행이다. Trigger Condition을 `Number of Results > 0`으로 지정하면 조건에 해당하는 IP가 하나 이상 있을 때 Alert가 트리거된다. SPL에서 이미 필터링했으므로 `100`을 트리거 결과 수 기준으로 다시 넣으면 의미가 달라진다.

Alert Trigger 방식은 두 가지다.

- **Once:** 조건 충족 시 전체 결과 집합에 대해 Action을 한 번 실행한다.
- **For each result:** 조건 충족 시 개별 결과 행에 대해 Action을 실행한다. IP마다 독립적으로 경보를 발생시키는 경우 이 방식이 적합하다.

IP별 중복 경보를 30분 동안 억제하는 Throttling을 설정하려면 Per Result 방식을 선택하고 최종 결과에 `src` 필드가 존재해야 한다. 설정 파일에서는 `alert.digest_mode = 0`과 `alert.suppress.fields = src`를 함께 사용한다. 기본 Digest 모드는 전체 결과 단위이므로 `src` 필드만 설정해서는 IP별 중복 억제가 구현되지 않는다.

Throttling은 조건을 만족한 반복 경보의 후속 Action을 억제하며 검색 Job 자체를 건너뛰거나 부하를 줄이는 기능은 아니다. 서로 다른 IP의 첫 경보는 각각 발동할 수 있다. 너무 긴 억제 기간이나 잘못된 키는 관련 탐지를 놓치게 할 수 있다. 실제 실행 환경에서 억제 기간 및 복수 IP의 동작을 검증한다.

Real-time Alert는 지속 검색에 자원을 사용하기 때문에 단기 응답이 요구되는 탐지에 제한적으로 이용한다. 탐지 허용 지연, 검색 비용, 수집 지연을 비교하여 예약 검색을 선택하는 것이 일반적으로 효율적이다.

### 3.4. 검색 실행 후 작업(Actions)

| Action 또는 저장 방식 | 역할 | 실무 주의사항 |
| --- | --- | --- |
| Send Email | 결과·링크·선택적인 CSV/PDF 첨부 전송 | SMTP, 수신자 권한, 첨부 크기 및 지원 형식 확인 |
| Webhook | 지정한 HTTPS 등 엔드포인트에 JSON POST | 허용 목록, 네트워크·TLS, 수신 측 페이로드 처리 확인 |
| Custom Alert Action | App에서 정의한 사용자 지정 Action 코드 실행 | 설정 명세, 실행 권한과 토큰 보호, 재시도 및 오류 처리 설계 |
| Summary Indexing | 예약 결과를 Summary Index에 저장 | 보존 정책·중복 적재 확인 (5.9편) |
| Lookup 갱신 | `outputlookup` 등으로 CSV·KV Store 갱신 | 쓰기 권한·덮어쓰기·빈 결과 처리 확인 |
| Log Event | 탐지·감사 이벤트를 지정 인덱스에 기록 | 대상 인덱스·저장 권한·보존 정책 확인 |

`collect`나 `outputlookup`을 Alert의 SPL에 직접 넣으면 검색 실행 과정에서 저장을 수행하므로 그 뒤의 Alert 트리거 또는 중복 억제와는 별개로 동작할 수 있다. 조건에 의해 제어되어야 하는 외부 작업은 적절한 Alert Action으로 분리한다.

기본 Webhook Action의 페이로드에는 검색 ID, 결과 링크, 소유자, App, 첫 번째 결과 행 등의 정보가 포함된다. 전체 결과가 전달된다고 가정하거나 Slack·Teams 등 서비스가 이 JSON을 그대로 수신한다고 가정하지 않는다. 필요한 경우 승인된 중계 서비스 또는 Custom Action으로 형식을 변환한다.

---

## 4. 설정 파일 구조와 적용 위치

### 4.1. `savedsearches.conf` 구성 예시

다음은 5.4~5.7편의 가상 인증 로그 환경에서 사용할 수 있는 Report와 Alert 설정이다. 예시 App을 Search Head에 배치하고 이전 편의 정규화 및 분류 설정이 정상 동작하는지 확인한다. 외부 알림은 기본적으로 비활성화한다.

~~~ini
# $SPLUNK_HOME/etc/apps/auth_analytics/local/savedsearches.conf

[Report_Daily_Auth]
search = index IN (linux, windows, vpn) tag::eventtype=authentication | stats count AS total count(eval(action="success")) AS success_cnt count(eval(action="failure")) AS failure_cnt by sourcetype
dispatch.earliest_time = -1d@d
dispatch.latest_time = @d
enableSched = 1
cron_schedule = 0 1 * * *
realtime_schedule = 0
schedule_window = auto
counttype = always
dispatch.ttl = 2p

[Alert_Auth_Failure_Spike]
search = index IN (linux, windows, vpn) tag::eventtype=authentication action=failure src=* | stats count AS failure_count by src | where failure_count >= 100
dispatch.earliest_time = -6m@m
dispatch.latest_time = -1m@m
enableSched = 1
cron_schedule = */5 * * * *
realtime_schedule = 1
schedule_window = 0
schedule_priority = default
counttype = number of events
relation = greater than
quantity = 0
alert.digest_mode = 0
alert.suppress = 1
alert.suppress.fields = src
alert.suppress.period = 30m
alert.track = 1
dispatch.ttl = 2p
action.webhook = 0
~~~

| 속성 | 의미 |
| --- | --- |
| `enableSched` / `cron_schedule` | 예약 실행 활성화 및 실행 일정 |
| `dispatch.earliest_time` / `dispatch.latest_time` | 이벤트 시간 검색 범위 |
| `realtime_schedule` / `schedule_window` / `schedule_priority` | 실행 정책과 검색의 스케줄링 유연성·우선순위 |
| `counttype` / `relation` / `quantity` | Alert 트리거 기준. `number of events`는 명세상의 값이며 집계 후에는 해당 결과를 기준으로 평가 |
| `alert.digest_mode` | `1`: 전체 결과에 한 번, `0`: 결과별 실행 |
| `alert.suppress` / `alert.suppress.fields` / `alert.suppress.period` | 중복 억제 활성화, Per Result 억제 키 및 기간 |
| `alert.track` | Triggered Alerts에 경보 추적 |
| `dispatch.ttl` | Artifact 보관 정책 |
| `action.<이름>` | 후속 Action 활성화 및 설정 |

예시에서는 Report와 Alert의 시간 범위를 SPL 본문에 중복 지정하지 않았다. SPL에 직접 작성한 시간 수정자가 Dispatcher/Search Time Picker의 범위보다 우선할 수 있으므로 한곳에서 일관되게 관리한다. `counttype=always`인 보고서에는 `relation`과 `quantity`를 지정하지 않는다.

### 4.2. Webhook 허용 목록과 안전한 테스트

Splunk Enterprise 9.0 이상에서는 Webhook Allow List 기능이 제공된다. 엔드포인트 제한을 운영 정책으로 활성화하고 허용 패턴을 설정한다. Splunk 10.6의 `alert_actions.conf` 명세는 허용 목록 활성화 설정과 별도 패턴을 함께 사용할 것을 요구하며, 기능을 켜 놓고 정작 패턴을 지정하지 않으면 모든 URL 요청이 허용될 수 있다고 경고한다.

다음은 관리자가 승인된 테스트 수신기로 전송하는 경우의 설정 구조 예시다. `example.com` 주소는 설명용이며 실제 요청 대상이 아니다. 기존 운영 허용 목록을 삭제하거나 덮어쓰지 말고, 사용할 수신기의 정확한 주소로 교체한 다음 이 목적의 제한된 패턴을 추가한다.

~~~ini
# $SPLUNK_HOME/etc/system/local/alert_actions.conf
[webhook]
enable_allowlist = true
allowlist.auth_alert = ^https://hooks[.]example[.]com/services/auth-alert$
~~~

허용 목록은 정규표현식이다. 도메인과 경로를 정확하게 제한하고 과도하게 광범위한 패턴을 피한다. App 전체에 영향을 주는 설정이므로 관리자가 권한(`edit_webhook_allow_list`)과 기존 정책을 확인해야 한다.

실제 Webhook 수신기가 준비됐고 Splunk Search Head에서 정상 연결 가능하며 전송할 필드와 접근 범위가 승인된 경우에만 Alert 설정에 다음과 같은 파라미터를 추가하고 활성화한다.

~~~ini
# [Alert_Auth_Failure_Spike] 스탠자에 설정하는 형태
# 실습에서는 유효한 승인된 테스트 주소로 교체하기 전 활성화하지 않는다.
action.webhook.param.url = https://hooks.example.com/services/auth-alert
action.webhook = 0
~~~

`action.webhook = 1`은 Action을 켜는 속성이다. 일반적인 설정 구조를 보여 주기 위해 비활성 상태로 두었다. URL에 비밀 토큰이 포함되는 서비스의 주소는 게시글이나 공유 설정에 그대로 노출하지 않는다.

### 4.3. 저장 경로와 분산 환경

| 범위 또는 인스턴스 | 관리 위치 및 역할 |
| --- | --- |
| Private | `$SPLUNK_HOME/etc/users/<username>/<app_name>/local/savedsearches.conf` |
| App / Global | `$SPLUNK_HOME/etc/apps/<app_name>/local/savedsearches.conf` 등의 App 설정과 `metadata/*.meta` 공유·권한 |
| Single Search Head | 지식 객체 관리 및 Scheduler에 의한 실행 |
| Search Head Cluster (SHC) | Deployer로 App 기본 패키지 배포. Captain이 예약 검색을 멤버에게 배정하며 SHC 복제 정책에 따라 런타임 지식 객체를 복제 |
| Search Peer | Search Head의 분산 검색에 참여. 예약 Report·Alert 지식 객체의 주 관리 위치가 아님 |

예약 보고서와 Alert는 일반적으로 Owner의 권한으로 실행된다. 소유자 계정의 인덱스 조회 권한과 관련 지식 객체 접근 권한, 검색 스케줄링 및 Alert Action 권한을 확인한다. 공유된 비예약 Report는 Owner 또는 User 권한으로 실행할 수 있어 예약 보고서와 차이가 있다.

Search Head Cluster의 Captain은 검색 작업을 여러 멤버에게 부하를 고려해 배정하며, 예약 검색 Artifact는 설정된 복제 정책에 따라 복제될 수 있다. Web UI 및 REST 등의 지원되는 경로로 생성·변경한 지식 객체의 복제와 Deployer를 통한 관리 설정 배포를 구분한다. SHC 멤버의 파일을 개별적으로 직접 수정하는 방식은 피한다.

Web UI에 저장한 설정은 일반적으로 재시작 없이 반영된다. 직접 설정 파일을 변경한 경우 해당 설정 및 환경에서 지원되는 리로드 절차나 계획된 재시작을 적용하고 실제 스케줄 상태를 확인한다. Splunk Cloud Platform은 관리 범위가 다르므로 Enterprise 파일 편집 절차를 그대로 적용하지 않는다.

---

## 5. 설정 검증과 운영 점검

### 5.1. CLI 및 Web UI에서 병합 확인

~~~bash
$SPLUNK_HOME/bin/splunk btool savedsearches list Report_Daily_Auth --app=auth_analytics --debug
$SPLUNK_HOME/bin/splunk btool savedsearches list Alert_Auth_Failure_Spike --app=auth_analytics --debug
$SPLUNK_HOME/bin/splunk btool alert_actions list webhook --debug
$SPLUNK_HOME/bin/splunk btool limits list search --debug
$SPLUNK_HOME/bin/splunk btool limits list scheduler --debug
$SPLUNK_HOME/bin/splunk btool check
~~~

`btool`은 파일 병합 및 명세 확인에 유용하지만 실제 Job dispatch, 트리거, 상대 시간 범위 및 Action 성공을 보증하지 않는다. Web UI의 `Settings → Searches, reports, and alerts`에서 검색 활성화 상태, Owner, App, Schedule을 확인하고 Job Inspector에서 실제 실행을 검증한다.

### 5.2. 실습 검증: 원본 데이터와 탐지 로직을 구분

5.7편의 여섯 이벤트(인증 5건, 비인증 대조군 1건)를 그대로 사용하는 경우 `ch057_run01` 표식 및 해당 절의 절대 시간 범위를 선택한다. 수동 검증 시에는 예약 시간 수정자를 제외하거나 실습에 맞춰 변경한다.

~~~spl
index IN (linux, windows, vpn) "ch057_run01" tag::eventtype=authentication
| stats count AS total
    count(eval(action="success")) AS success_cnt
    count(eval(action="failure")) AS failure_cnt by sourcetype
~~~

예상 결과:

| sourcetype | total | success_cnt | failure_cnt |
| --- | ---: | ---: | ---: |
| linux_auth | 2 | 1 | 1 |
| windows_auth | 1 | 0 | 1 |
| vpn_auth | 2 | 0 | 2 |

이 데이터만으로는 실패 100건 임계치를 넘기는 IP가 없다. 실제 매핑 결과 검증과 임계치 로직 검증을 분리하기 위해 `makeresults`로 합성 데이터를 생성한다. 이 검색은 인덱스에 데이터를 쓰거나 외부 Action을 실행하지 않는다.

~~~spl
| makeresults count=301
| streamstats count AS n
| eval src=case(n<=100,"192.0.2.10",n<=201,"192.0.2.20",n<=300,"192.0.2.30",true(),"192.0.2.40"),
       action=if(n<=300,"failure","success")
| search action=failure
| stats count AS failure_count by src
| where failure_count >= 100
~~~

TEST-NET 문서용 IP를 사용한 합성 이벤트의 예상 결과는 다음과 같다.

| src | failure_count |
| --- | ---: |
| 192.0.2.10 | 100 |
| 192.0.2.20 | 101 |

99건인 `192.0.2.30`과 성공 이벤트인 `192.0.2.40`은 제외되어야 한다. 결과 2행은 `Number of Results > 0` 조건을 충족한다.

별도의 테스트 Alert를 만들고 외부 Action은 비활성화한 채 `Triggered Alerts`에서 결과별 경보를 확인한다. 첫 실행에서 위 두 IP에 대한 경보가 각각 발생하고, 30분 이내 동일 키를 재검출했을 때 억제되는지 검증한다. 테스트에서 결과 행을 생성하는 SPL과 스케줄을 따로 저장하고 검증 종료 후 테스트 예약 검색을 비활성화한다.

### 5.3. Scheduler 내부 로그 검증

Search Head의 내부 로그를 검색할 권한이 있고 해당 로그가 수집·보관되고 있는 경우 다음 SPL로 Scheduler 상태를 확인한다.

~~~spl
index=_internal sourcetype=scheduler earliest=-24h
| stats count by savedsearch_name status
| sort - count
~~~

~~~spl
index=_internal sourcetype=scheduler earliest=-24h status=skipped
| stats count BY savedsearch_name reason
| sort - count
~~~

특정 Alert의 실행 시각과 결과 수는 아래와 같이 조사한다. 필드 가용성은 버전과 로그 종류에 따라 확인한다.

~~~spl
index=_internal sourcetype=scheduler earliest=-24h
    savedsearch_name="Alert_Auth_Failure_Spike"
| table _time host savedsearch_name status scheduled_time dispatch_time run_time result_count reason sid
~~~

`status=success`는 스케줄된 검색 작업의 성공 여부를 조사하는 기준이지 Webhook이나 이메일 수신 자체가 성공했다는 뜻은 아니다. Triggered Alerts, Action 관련 로그(예: `splunkd.log`, `python.log` 또는 해당 Action 로그), 수신 측 기록을 교차 확인한다. SHC에서는 Monitoring Console의 Search Scheduler 및 Scheduler Delegation 대시보드로 클러스터 전체의 실행 상태를 함께 조사한다.

### 5.4. 트러블슈팅 및 운영 관리

| 현상 | 점검 및 대응 |
| --- | --- |
| 예약 검색이 실행되지 않음 | `enableSched`, 비활성 여부, Cron·시간대, Owner의 Capability와 Role, App 가시성 |
| 스킵 또는 심한 지연 | Scheduler 로그의 `status`·`reason` 확인, 검색 실행 시간 및 동시 실행 한도 점검, 정각 Cron 분산, 적절한 Window 또는 우선순위 적용 |
| 정기 보고서가 과거 일부 이벤트를 놓침 | `_time`과 `_indextime` 차이, 실제 Job 검색 범위, 지연 분포, 실패한 구간 검증 및 Backfill |
| 탐지 행은 존재하나 경보 누락 | Trigger 조건·결과 건수, `alert.digest_mode`, Suppress 키·기간, `alert.track` 및 Actions 설정 |
| Webhook 요청이 차단되거나 실패 | 승인된 URL과 허용 목록 정규식, `enable_allowlist`, TLS·네트워크·Action 로그·수신 측 기록 |
| 대시보드에 오래된 결과 표시 | `loadjob` Artifacts의 보관 기간, Owner·App·이름·검색 Time Picker, 최근 예약 실행 성공 여부 |
| Owner 계정 삭제 또는 권한 변경 | Settings의 Reassign Knowledge Objects 등으로 검토 후 적절한 운영 계정에 소유권 이전 |

운영용 Report와 Alert는 장기 관리 가능한 계정에 최소한의 필요한 권한을 부여하고 소유자·변경 이력을 관리한다. 무조건 관리자 계정을 소유자로 지정하는 방식은 제한된 인덱스의 데이터가 공유된 결과에 노출될 수 있어 위험하다. 소유권 이전 뒤에는 검색 권한과 App 의존성을 다시 검증한다.

---

Saved Search를 활용하면 반복 검색의 정의와 실행 일정을 일관되게 관리하고 결과 보관 및 후속 조치를 구성할 수 있다. 특히 실행 시각과 이벤트 검색 범위의 분리, Scheduler의 동시 실행 및 우선순위 정책, Alert의 트리거와 중복 억제 단위를 정확히 구분해야 한다. 다음 편에서는 예약 검색의 결과를 장기적으로 보관하고 재사용하기 위한 Summary Indexing을 살펴본다.

- **이전 편:** [Data Model과 CIM 기반 데이터 정규화](/posts/00-splunk-learning/ch05-5-7-datamodel-cim/)
- **다음 편:** Summary Indexing과 검색 결과 저장 전략 (작성 예정)
- **관련 글:** [Splunk Lookup의 구조와 운영 기준](/posts/00-splunk-learning/ch05-5-5-lookup-architecture/) · [Search Head Cluster의 구조와 동작 원리](/posts/00-splunk-learning/ch02-2-6-search-head-cluster/)

---

## 참고 자료

- Splunk Enterprise 10.6 — [About reports](https://help.splunk.com/en/splunk-enterprise/create-dashboards-and-reports/reporting-manual/10.6/reporting-overview/about-reports)
- Splunk Enterprise 10.6 — [Schedule reports](https://help.splunk.com/en/splunk-enterprise/create-dashboards-and-reports/reporting-manual/10.6/report-management/schedule-reports) · [Configure the priority of scheduled reports](https://help.splunk.com/en/splunk-enterprise/create-dashboards-and-reports/reporting-manual/10.6/report-management/configure-the-priority-of-scheduled-reports)
- Splunk Enterprise 10.6 — [savedsearches.conf](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/savedsearches.conf)
- Splunk Enterprise 10.6 — [loadjob](https://help.splunk.com/en/splunk-enterprise/search/spl-search-reference/10.6/search-commands/loadjob) · [savedsearch](https://help.splunk.com/en/splunk-enterprise/spl-search-reference/10.6/search-commands/savedsearch)
- Splunk Enterprise 10.6 — [Time modifiers](https://help.splunk.com/en/splunk-enterprise/search/spl-search-reference/10.6/time-format-variables-and-modifiers/time-modifiers) · [Use cron expressions for alert scheduling](https://help.splunk.com/en/splunk-enterprise/alert-and-respond/alerting-manual/10.6/create-alerts/use-cron-expressions-for-alert-scheduling)
- Splunk Enterprise 10.6 — [Alert types](https://help.splunk.com/en/splunk-enterprise/alert-and-respond/alerting-manual/10.6/choose-an-alert-type/alert-types) · [Alert scheduling tips](https://help.splunk.com/en/splunk-enterprise/alert-and-respond/alerting-manual/10.6/create-alerts/alert-scheduling-tips)
- Splunk Enterprise 10.6 — [Configure webhook allow list](https://help.splunk.com/en/splunk-enterprise/alert-and-respond/alerting-manual/10.6/manage-alert-and-alert-action-permissions/configure-webhook-allow-list) · [Use a webhook alert action](https://help.splunk.com/en/splunk-enterprise/alert-and-respond/alerting-manual/10.6/configure-alert-actions/use-a-webhook-alert-action)
- Splunk Enterprise 10.6 — [alert_actions.conf](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/alert_actions.conf)
- Splunk Enterprise 10.6 — [Search head clustering architecture](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/overview-of-search-head-clustering/search-head-clustering-architecture) · [Control search concurrency on search head clusters](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/manage-search-head-clustering/control-search-concurrency-on-search-head-clusters)
- Splunk Enterprise 10.6 — [Set report permissions](https://help.splunk.com/en/splunk-enterprise/create-dashboards-and-reports/reporting-manual/10.6/report-management/set-report-permissions) · [Manage orphaned knowledge objects](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.6/get-started-with-knowledge-objects/manage-orphaned-knowledge-objects)
