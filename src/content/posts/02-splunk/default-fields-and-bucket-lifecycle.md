---
title: "기본 필드와 Bucket 생명주기"
description: "Splunk의 대표 기본 필드 6종과 _time 및 _indextime을 활용한 수집 지연 진단, Bucket의 저장 구조와 보관 및 복구 정책을 정리한다."
category: 02-splunk
publishedAt: "2026-12-16T14:26:56+09:00"
tags: [Splunk, 기본필드, sourcetype, indextime, Bucket, Indexer, 데이터보관]
draft: false
---

## 개요

Splunk는 로그를 수집하고 인덱싱하는 과정에서 별도의 사용자 정의 필드 추출 규칙을 작성하지 않아도 이벤트에 기본 필드를 부여한다. 이후 저장된 데이터는 단일 거대 파일로 쌓이지 않고, 이벤트 시간 범위를 기준으로 묶인 **Bucket(버킷)** 디렉터리 단위로 관리되며 보관 기간과 용량 정책에 따라 상태가 바뀐다.

이 글에서는 로그의 출처와 시각을 식별하는 **대표 기본 필드 6종**, 장애 진단의 핵심 단서가 되는 **`_time`과 `_indextime` 비교 분석**, 그리고 Indexer 디스크 저장 구조인 **Bucket 생명주기 5가지 상태**를 정리한다. *(본문의 로그 예시, 호스트명, 파일 경로는 개념 설명을 위해 구성한 가상 데이터다. Bucket 설명은 SmartStore를 사용하지 않는 Splunk Enterprise의 일반적인 이벤트 인덱스를 기준으로 한다.)*

---

## 1. 대표 기본 필드 6종: 로그에 자동으로 붙는 이름표

웹 서버에서 아래와 같은 로그 한 줄이 수집되었다고 가정해 보자.

```text
2026-12-16 09:00:00 ERROR Failed login user=admin
```

Splunk에는 다양한 기본 필드가 존재한다. 그중 데이터 수집과 인덱싱을 이해하는 데 중요한 **출처 정보(기본 메타데이터) 3종**과 **내부 핵심 정보 3종**을 살펴본다. 공식 문서에는 이외에도 `index`, `splunk_server`, `linecount`, `punct` 등의 기본 필드가 정의되어 있다.

### 1.1. 기본 메타데이터 3종 (`host`, `source`, `sourcetype`)

로그가 어디에서 왔으며 어떤 형식인지 알려주는 기본 식별자다.

- **`host` (발생 호스트):** 로그의 출처를 나타내도록 지정된 호스트명 또는 IP다. *(예: `web-server-01`)* 수집 방식과 설정에 따라 값이 결정되므로 반드시 실제 로그 생성 서버의 주소와 일치하는 것은 아니다.
- **`source` (수집 출처):** 해당 로그의 파일 경로, 네트워크 입력의 프로토콜·포트 등 수집 출처를 식별하는 값이다. *(예: `/var/log/nginx/error.log`)*
- **`sourcetype` (로그 양식):** 로그의 구조와 형식을 분류하는 이름표다. *(예: `syslog`, `access_combined`)*

`sourcetype`은 실무에서 중요한 기본 필드다. 서버명(`host`)이나 파일 경로(`source`)가 서로 다르더라도 로그 양식이 같으면 하나의 `sourcetype`으로 묶어 `props.conf`의 공통 파싱·추출 규칙을 적용할 수 있다.

### 1.2. 내부 핵심 필드 3종 (`_raw`, `_time`, `_indextime`)

아래 필드들은 Splunk가 내부적으로 관리하는 핵심 필드이며, 이름 앞에 밑줄(`_`)이 붙는다.

- **`_raw` (원시 이벤트 데이터):** 저장된 이벤트의 원시 텍스트다. 인덱싱 전에 마스킹이나 문자열 치환 등의 가공을 적용했다면 수집 전 원본과 다를 수 있다.
- **`_time` (이벤트 시각):** Splunk가 이벤트에 부여한 타임스탬프다. 일반적으로 로그 본문에 기록된 시각을 파싱하지만, 타임스탬프를 확인할 수 없는 경우 수집 방식과 설정에 따라 다른 시각이 할당될 수도 있다. Splunk 검색 화면에서 "최근 1시간" 같은 시간 범위를 지정하면 기본적으로 이 `_time`을 기준으로 조회한다.
- **`_indextime` (인덱싱 시각):** 이벤트가 인덱싱된 시각을 Unix time으로 나타낸 값이다. 정확한 디스크 물리 기록 완료 시각을 측정하는 필드는 아니다.

### 1.3. 대표 기본 필드 6종 한눈에 정리

| 구분 | 필드명 | 의미 및 예시 | 핵심 역할 |
| --- | --- | --- | --- |
| **기본 메타데이터** | `host` | 발생 호스트 (`web-server-01`) | 로그 출처 장비 식별 |
| | `source` | 파일·네트워크 입력 등 (`/var/log/messages`) | 구체적인 로그 출처 추적 |
| | `sourcetype` | 로그 형식 (`syslog`, `access_combined`) | `props.conf` 스탠자 규칙 매칭 |
| **내부 필드** | `_raw` | 저장된 이벤트 원시 텍스트 | 검색 및 필드 추출의 원천 텍스트 |
| | `_time` | 이벤트에 할당된 **시각** | Splunk 시간 범위 검색의 기준 |
| | `_indextime` | **인덱싱 시각** | 수집 지연 및 타임존 오류 진단 근거 |

---

## 2. 실무 진단 포인트: `_time`과 `_indextime`의 차이

정상적인 실시간 수집 환경에서 로그 발생 직후 인덱싱이 이루어진다면 `_time`과 `_indextime`의 차이는 작다. 다만 정상적인 지연 시간은 수집 방식, 시스템 부하, 로그 생성 주기 등에 따라 달라진다. 두 시각 사이에 큰 격차가 벌어졌을 때는 **어느 쪽이 더 이른 시각인지** 비교하면 장애 원인을 좁힐 수 있다.

| 현상 | 예시 (한국 표준시 KST 기준) | 유력한 원인 |
| --- | --- | --- |
| **`_time`이 `_indextime`보다 크게 과거** | `_time`: 전날 `23:00:00`<br/>`_indextime`: 당일 `09:00:05` | 수집·전송 지연, 과거 로그 재수집, Indexer 큐 적체 또는 타임스탬프 오류 |
| **`_time`이 `_indextime`보다 미래** | `_time`: 당일 `18:00:05`<br/>`_indextime`: 당일 `09:00:05` | 타임존 파싱 오류, 타임스탬프 추출 오류 또는 서버 시계 불일치 |

특히 한국(KST, UTC+9) 환경에서 두 필드가 정확히 **9시간 차이**를 보인다면 타임존(`TZ`) 설정 누락이나 오지정을 의심할 수 있다. KST 로그를 UTC로 잘못 해석하면 실제보다 9시간 미래로, UTC 로그를 KST로 잘못 해석하면 실제보다 9시간 과거로 이벤트 시각이 기록될 수 있다. 다만 9시간 차이만으로 타임존 오류를 확정할 수는 없다.

`_time`이 `_indextime`보다 늦은 시각이라면 타임존, 타임스탬프 추출 규칙 및 수집 대상 서버와 Indexer의 시계 동기화 상태부터 점검한다.

두 필드의 차이는 SPL에서 초 단위로 계산할 수 있다. 아래는 예시 호스트의 이벤트를 조회하는 검색이다.

```spl
index=main host=web-server-01
| eval delay_sec=_indextime-_time
| eval indexed_at=strftime(_indextime, "%Y-%m-%d %H:%M:%S")
| table _time indexed_at delay_sec host source sourcetype
```

`delay_sec`가 양수이면 이벤트에 부여된 시각보다 늦게 인덱싱된 것이고, 음수이면 이벤트에 부여된 시각이 인덱싱 시각보다 미래라는 뜻이다. 양수도 반드시 실제 전송 지연을 의미하지는 않는다.

위 검색은 검색 화면의 이벤트 시간 범위에 해당하는 데이터만 반환한다. 최근에 인덱싱된 데이터 중 과거 또는 미래 시각으로 잘못 분류된 이벤트까지 확인하려면 이벤트 시간 범위를 충분히 넓히고 `_index_earliest`, `_index_latest` 시간 조건을 함께 사용할 수 있다. 운영 환경에서는 검색 대상 인덱스와 호스트를 구체적으로 제한한다.

---

## 3. Bucket(버킷) 생명주기 5가지 상태

Indexer가 모든 로그를 단일 파일에 계속 이어 붙이면 시간 범위를 기준으로 데이터를 관리하고 보관 기간이 지난 오래된 데이터만 제거하기 어렵다.

이를 해결하기 위해 Splunk는 일정한 이벤트 시간 범위의 데이터를 Bucket(버킷)이라는 디렉터리 단위로 묶어 저장한다. 각 버킷에는 원시 데이터와 검색에 사용하는 인덱스 파일 등이 포함된다. 버킷은 사무실 서류 보관 과정과 유사하게 상태가 바뀐다.

```text
[Hot]     쓰기 + 검색
  │ Roll
  ▼
[Warm]    검색 가능
  │ 이동
  ▼
[Cold]    검색 가능
  │ 보관 정책 도달
  ▼
[Frozen]  검색 불가
  ├── 기본 동작: 삭제
  └── 아카이빙 설정 시: 외부 보관
                          │ 수동 복구
                          ▼
                       [Thawed]  검색 가능
```

Hot, Warm, Cold, Frozen은 일반적인 보관 흐름을 나타낸다. Thawed는 아카이빙된 버킷을 관리자가 복구할 때만 나타나는 상태다. 스토리지 용량 정책에 따라 버킷이 Cold 상태를 거치지 않고 제거될 수도 있다.

### 3.1. 단계별 동작 원리

1. **Hot (쓰기 + 검색 가능)**
   - 현재 유입되는 로그를 기록하면서 동시에 검색도 가능한 상태다. 하나의 인덱스에도 여러 Hot 버킷이 존재할 수 있다.
   - `homePath`에 생성되며, ① 버킷 최대 용량 도달(`maxDataSize`), ② 이벤트 시간 범위 또는 유휴 시간 관련 조건(`maxHotSpanSecs`, `maxHotIdleSecs`), ③ `splunkd` 재시작 등의 조건에 따라 쓰기를 마감하고 Warm 상태로 전환(**Roll**)된다.

2. **Warm (새 이벤트 기록 불가 · 검색 가능)**
   - 더 이상 새로운 이벤트를 기록하지 않는 상태다.
   - Hot과 동일한 `homePath` 경로에 유지된다. 빠른 스토리지를 사용하도록 구성하면 검색 성능에 유리하다.

3. **Cold (새 이벤트 기록 불가 · 검색 가능)**
   - Warm 버킷 개수가 `indexes.conf`에 설정된 상한(`maxWarmDBCount`)을 초과하거나 `homePath`의 용량 제한(`homePath.maxDataSizeMB`) 등 이동 조건에 해당하면, 오래된 Warm 버킷부터 `coldPath`로 이동한다.
   - 운영 환경에서는 비용 절감을 위해 `coldPath`를 용량이 크고 저렴한 스토리지로 분리해 두는 경우가 많으며, 이 상태에서도 검색할 수 있다.

4. **Frozen (검색 불가 · 기본값은 영구 삭제)**
   - 설정된 보관 기간(`frozenTimePeriodInSecs`)이나 인덱스 전체 최대 용량(`maxTotalDataSizeMB`) 등 만료 조건에 따라 버킷이 인덱스에서 제거된다.
   - 시간 기반 만료는 버킷 내 가장 최근 이벤트까지 지정한 보관 기간을 초과했는지를 기준으로 판단한다. 용량 한도에 먼저 도달하면 설정한 보관 기간보다 일찍 데이터가 제거될 수 있다.
   - **운영 시 반드시 주의할 점:** `indexes.conf`에 외부 아카이빙 경로(`coldToFrozenDir`)나 백업 스크립트(`coldToFrozenScript`)를 별도로 설정하지 않으면 **Frozen 상태의 기본 동작은 영구 삭제**다. 아카이빙을 구성하면 버킷을 인덱스에서 제거하기 전에 보관할 수 있으며, Frozen 상태에서는 검색되지 않는다.

5. **Thawed (복구 후 재검색)**
   - 삭제되지 않고 외부 경로에 보관해 둔 Frozen 버킷을 보안 감사나 과거 사고 재조사 때문에 다시 조회해야 할 때 사용한다.
   - 일반적인 `coldToFrozenDir` 방식으로 보관한 버킷은 관리자가 대상 버킷을 `thawedPath`로 복사하고, `splunk rebuild`를 통해 검색에 필요한 인덱스 파일을 재구성한 뒤 공식 복구 절차에 따라 Indexer를 재시작해야 검색할 수 있다.
   - 복구 시에는 버킷 ID 충돌, 스토리지 용량 및 권한을 확인해야 한다. Thawed 버킷은 일반적인 자동 만료 정책의 대상이 아니므로 관리자가 별도로 관리한다.

### 3.2. Bucket 생명주기 5가지 상태 비교

| 상태 | 새 이벤트 기록 | 검색 가능 | 경로 설정 | 핵심 특징 |
| --- | --- | --- | --- | --- |
| **Hot** | O | O | `homePath` | 인덱싱 진행 중, 조건 충족 시 Warm으로 Roll |
| **Warm** | X | O | `homePath` | 새 이벤트 기록 종료 |
| **Cold** | X | O | `coldPath` | Warm 이동 조건 충족 시 별도 경로로 이동 |
| **Frozen** | X | X | `coldToFrozenDir` 또는 `coldToFrozenScript` | 만료 시 인덱스에서 제거, **아카이빙 미설정 시 기본 삭제** |
| **Thawed** | X | O | `thawedPath` | 아카이빙된 Frozen 버킷을 수동 복구해 재검색 |

표에서 새 이벤트 기록이 불가능하다는 것은 해당 버킷에 새로운 이벤트를 인덱싱하지 않는다는 의미다. 파일 시스템 자체에 읽기 전용 권한을 설정한다는 뜻은 아니다.

SmartStore를 사용하는 인덱스는 원격 스토리지와 로컬 캐시를 이용하므로 일반적으로 Cold 상태가 존재하지 않으며, 위의 일반적인 로컬 저장 구조와 보관 정책을 그대로 적용할 수 없다.

---

대표 기본 필드와 Bucket 생명주기는 Splunk 데이터 관리의 출발점이다. `sourcetype`으로 로그 파싱 기준을 세우고, `_time`과 `_indextime`으로 수집 건전성을 점검하며, `indexes.conf`에서 각 Bucket 상태의 경로와 보관 기간을 설계하는 흐름을 연결해 두면 운영 중 발생하는 타임존 오류나 디스크 용량·보관 정책 이슈에 체계적으로 대응할 수 있다.

## 참고 자료

- [Use default fields](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.4/fields-and-field-extractions/use-default-fields)
- [How timestamp assignment works](https://help.splunk.com/en/splunk-enterprise/get-started/get-data-in/10.0/configure-timestamps/how-timestamp-assignment-works)
- [Specify time zones for timestamps](https://help.splunk.com/en/splunk-enterprise/get-started/get-data-in/9.2/configure-timestamps/specify-time-zones-for-timestamps)
- [Event indexing delay](https://help.splunk.com/en/splunk-enterprise/administer/troubleshoot/10.6/data-acquisition-problems/event-indexing-delay)
- [Time modifiers](https://help.splunk.com/en/splunk-enterprise/search/spl-search-reference/10.6/time-format-variables-and-modifiers/time-modifiers)
- [How the indexer stores indexes](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.6/manage-index-storage/how-the-indexer-stores-indexes)
- [Configure index storage](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.6/manage-index-storage/configure-index-storage)
- [indexes.conf](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/indexes.conf)
- [Set a retirement and archiving policy](https://help.splunk.com/en/splunk-enterprise/administer/manage-indexers-and-indexer-clusters/10.4/back-up-and-archive-your-indexes/set-a-retirement-and-archiving-policy)
- [Restore archived indexed data](https://help.splunk.com/en/data-management/manage-splunk-enterprise-indexers/9.1/back-up-and-archive-your-indexes/restore-archived-indexed-data)
