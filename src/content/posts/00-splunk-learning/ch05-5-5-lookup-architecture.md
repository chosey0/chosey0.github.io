---
title: "Splunk Lookup의 구조와 운영 기준"
description: "CSV·KV Store Lookup의 구성 요소와 선택 기준, 25MiB 메모리 인덱스 임계값 및 Knowledge Bundle 복제 영향, Lookup SPL 옵션과 인증 로그 실습을 정리한다."
category: 00-splunk-learning
publishedAt: "2026-12-18T09:23:17+09:00"
chapter: 5
section: 5
tags: [Splunk, SplunkConfiguration, Lookup, KVStore, TransformsConf, LookupFileEditor, KnowledgeBundle]
draft: false
---

## 개요

[이전 편](/posts/00-splunk-learning/ch05-5-4-search-time-fields/)에서 Linux·Windows·VPN 인증 로그의 필드를 `user`, `src`, `action`으로 통일했다. 그러나 원본 로그인 이벤트에 IP 주소만 남아 있다면 해당 IP의 자산명, 담당 부서, 자산 등급까지 알기 어렵다.

**Lookup**은 이벤트의 필드값과 참조 데이터의 키를 비교해 관련 정보를 검색 결과에 추가하는 지식 객체다. Automatic Lookup은 검색 시점 처리 순서의 7단계에서 적용되며, 추가된 필드를 Event Type과 Tag 등에서 활용할 수 있다.

Splunk Enterprise 10.6 공식 문서를 기준으로 Lookup의 구성, CSV와 KV Store의 선택 기준, `max_memtable_bytes` 및 분산 검색 복제, Lookup SPL 명령과 관리 도구를 살펴본다. 실습 환경과 결과는 가상 예제이며 실제 Splunk에서 실행한 결과는 아니다.

---

## 1. Lookup의 개념과 4가지 구성 요소

Lookup을 구성할 때에는 참조 데이터가 어디에 저장되는지, 어떤 설정에서 이를 정의하고 어떻게 검색에 사용하는지 구분한다.

![Splunk Lookup 구성 요소와 검색 시점 데이터 보강 흐름](/images/splunk/ch05-5-5-lookup-architecture-fig01.svg)

*그림 1. CSV 또는 KV Store를 참조하는 Lookup Definition과 이를 사용하는 Automatic Lookup 또는 SPL 명령의 관계.*

| 구성 요소 | 역할 | 파일 및 저장 위치 | 특징 |
| :--- | :--- | :--- | :--- |
| Lookup Table File | CSV 참조 데이터 저장 | `etc/apps/<app>/lookups/*.csv` | 첫 행의 헤더가 필드명 |
| KV Store Collection | 레코드 기반 데이터 저장 | `collections.conf`, KV Store 관리 영역 | 고유 키 `_key`, 레코드 CRUD |
| Lookup Definition | 참조 대상과 매칭 조건 정의 | `transforms.conf` | 논리적 이름으로 데이터와 검색 연결 |
| Automatic Lookup | 일치하는 이벤트에 자동 적용 | `props.conf`의 `LOOKUP-<class>` | 검색 시점 7단계에서 실행 |

CSV 파일과 KV Store Collection은 참조 데이터를 저장하는 두 가지 대안이다. 모든 Lookup이 네 가지 구성 요소를 동시에 필요로 하는 것은 아니다. CSV Lookup은 파일에 직접 접근할 수 있으며, KV Store Lookup은 Collection과 Definition이 필요하다. 자동 적용이 필요할 때는 별도로 Automatic Lookup을 구성한다.

### 1.1. Lookup Definition을 사용하는 이유

단순한 CSV 조회는 파일명을 직접 지정할 수 있다.

~~~spl
| lookup asset_list.csv ip AS src OUTPUT hostname AS src_host
~~~

Lookup Definition을 정의하면 검색에서 이름을 참조하면서 매칭 정책을 관리할 수 있다.

~~~ini
# transforms.conf
[asset_lookup_def]
filename = asset_list.csv
~~~

~~~spl
| lookup asset_lookup_def ip AS src OUTPUTNEW hostname AS src_host
~~~

CSV Definition에서 `match_type = CIDR(ip)`, `match_type = WILDCARD(hostname)`과 같은 일치 규칙, `case_sensitive_match`, `min_matches`, `max_matches`, `default_match` 등의 옵션을 설정할 수 있다. 예를 들어 CIDR은 참조표의 네트워크 범위와 이벤트의 IP를 비교할 때 유용하다.

Definition은 저장 방식과 검색문 사이의 연결 지점이다. CSV에서 KV Store로 변경하더라도 외부에 제공하는 필드명, 타입, 매칭 규칙, 권한과 의미를 동일하게 유지할 수 있다면 기존 검색문의 수정 범위를 줄일 수 있다. 다만 CSV와 KV Store는 지원하는 옵션이 다르므로 단순히 Definition 한 곳의 설정만 바꾸면 모든 검색이 그대로 동작한다고 가정해서는 안 된다.

---

## 2. CSV Lookup vs KV Store Lookup 선택 기준

Splunk의 Lookup에는 CSV, KV Store, External Lookup, Geospatial Lookup 등이 있다. 그중 운영 참조표에서 자주 쓰이는 CSV와 KV Store의 특성을 비교한다.

| 비교 항목 | CSV Lookup | KV Store Lookup |
| :--- | :--- | :--- |
| 저장 방식 | CSV 텍스트 파일 | MongoDB 기반 App Key Value Store Collection |
| 데이터 구조 | 행과 열 | 문서형 레코드 및 고유 `_key` |
| 설정 | `transforms.conf` | `collections.conf`, `transforms.conf` |
| 데이터 수정 | 일반적인 쓰기 작업에서 파일 재작성 | 개별 레코드 추가·수정·삭제 |
| 타입 관리 | CSV 헤더 및 값 형식 관리 | 타입 강제 및 필드 가속 설정 가능 |
| API | 파일 업로드·관리 인터페이스 | Collection 및 레코드 CRUD REST API |
| 대소문자 무시 | `case_sensitive_match=false` 사용 가능 | 지원하지 않으므로 저장값과 입력값 정규화 필요 |
| SHC 데이터 동기화 | 지원되는 런타임 변경의 지식 객체 복제 | KV Store 자체 복제와 상태 관리 |
| 검색 피어 전달 | 기본 번들 포함 대상, 복제 설정 및 정책에 따름 | Collection `replicate` 설정, 기본값 false |
| 사례 | 부서 코드, 정적 자산 목록 | 자주 변경되는 자산 상태, IOC 목록, 상태 테이블 |

CSV는 변경이 드물고 관리자가 직접 파일을 확인해야 하는 기준표에서 간편하다. KV Store는 키 단위 갱신, 타입 관리, 자동화 API, 필드 가속이 필요한 경우 검토할 가치가 있다. 데이터 크기와 갱신 빈도 외에도 읽기 부하, 동시 수정, 검색 피어에서의 사용 여부, 복제 비용, 복구 방식을 측정해서 선택한다. 특정 행 수를 넘으면 무조건 KV Store를 써야 한다는 고정 기준은 없다.

KV Store의 서비스 통신에는 기본 TCP 8191 포트가 사용된다. REST API는 Splunk의 관리 인터페이스를 이용한다. KV Store의 네트워크 접근은 필요한 Splunk 노드에만 허용하도록 구성하며 DB 엔진에 직접 접속해 데이터를 수정하는 방식은 사용하지 않는다.

---

## 3. 25MiB 임계값과 Knowledge Bundle 영향

CSV Lookup의 크기는 검색 시점 인덱스 생성 비용과 분산 검색 복제 비용에 각각 영향을 준다. 두 메커니즘의 설정과 장애 증상은 서로 다르다.

![CSV Lookup의 메모리와 디스크 인덱스 처리 분기, KV Store 및 Knowledge Bundle 비교](/images/splunk/ch05-5-5-lookup-architecture-fig02.svg)

*그림 2. 정적 Lookup의 25MiB 기본 임계값, KV Store의 레코드 관리 방식, 검색 피어에 대한 번들 복제 영향.*

### 3.1. max_memtable_bytes 동작 원리

Splunk Enterprise 10.6의 `limits.conf`에서 정적 Lookup의 메모리 인덱스 사용 기준을 확인할 수 있다.

~~~ini
# etc/system/default/limits.conf (읽기 전용 참고)
[lookup]
max_memtable_bytes = 26214400
~~~

26,214,400바이트는 25 × 1024 × 1024바이트, 즉 정확히 **25MiB**다. 이는 파일 업로드 또는 Lookup 사용을 금지하는 용량 제한이 아니다.

| 정적 Lookup 파일 크기 (기본 설정 기준) | 처리 방식 | 운영 시 고려사항 |
| :--- | :--- | :--- |
| 25MiB 이하 | 메모리 인덱스 사용 | 파일 크기 및 탐색 비용에 따른 프로세스 메모리 사용 |
| 25MiB 초과 | 디스크 인덱스 사용 | 파일 인덱싱과 디스크 I/O 비용, 조회 지연 가능 |

Splunk는 위 기준에 따라 정적 Lookup의 인덱스를 메모리 또는 디스크에 구성한다. 파일 크기가 그대로 RAM 사용량이 되는 것은 아니며, 25MiB를 넘었다고 모든 검색이 반드시 느려지는 것도 아니다. 데이터의 분포, 검색 횟수, 인덱싱 비용, 저장장치 성능에 따라 차이가 난다.

임계값을 높이면 여러 검색 프로세스가 큰 Lookup을 메모리에 적재하면서 메모리 사용량이 커질 수 있다. 불필요한 데이터 정리, 갱신 주기 조정, 쿼리 최적화, KV Store 전환을 먼저 검토하고 부하 테스트 후에 필요할 때만 승인된 설정 변경을 수행한다. 기본 파일(`default/`)을 직접 수정하지 않는다.

### 3.2. Knowledge Bundle 복제

분산 검색에서 Search Head는 검색 피어가 검색을 실행하는 데 필요한 설정과 참조 파일을 Knowledge Bundle로 전달한다. 전체 또는 변경분 번들이 전송되며, CSV Lookup은 기본적으로 포함 대상이다. 파일 및 Definition의 복제 정책, `distsearch.conf`의 허용·제외 규칙 등에 따라 실제 포함 여부가 달라질 수 있다.

큰 CSV의 누적이나 잦은 재작성은 네트워크 전송량과 검색 피어의 Lookup 인덱싱 비용을 늘릴 수 있다. 번들 크기가 `distsearch.conf`의 `[replicationSettings]` 내 `maxBundleSize`를 초과하면 새 번들이 전송되지 않고 피어가 이전 번들을 사용할 수 있어 결과가 오래된 참조표에 기반할 위험이 있다.

| 설정 | 관할 | 역할 |
| :--- | :--- | :--- |
| `limits.conf`의 `[lookup] max_memtable_bytes` | Lookup을 처리하는 검색 프로세스 | 정적 Lookup의 메모리 인덱스 사용 크기 기준 (바이트) |
| `distsearch.conf`의 `[replicationSettings] maxBundleSize` | Search Head | Knowledge Bundle 크기 제한 (MB 단위) |
| `server.conf`의 `[httpServer] max_content_length` | Search Peer | 전송받는 HTTP 요청 크기 제한 (바이트) |
| `transforms.conf` Lookup Definition의 `replicate` | CSV | 검색 피어 복제 여부, 기본 true (번들 정책 필요) |
| `collections.conf` Collection의 `replicate` | KV Store | 검색 피어에 Collection 데이터 복제 여부, 기본 false |

번들 제한을 조정해야 한다면 Search Head와 피어의 관련 제한을 함께 검토해야 한다. 먼저 불필요한 번들 항목을 찾아 크기를 줄이되 실제 검색에 필요한 Lookup을 제외하지 않는다.

KV Store를 선택하면 모든 복제 비용이 사라지는 것은 아니다. Collection의 `replicate=false`에서는 Search Head의 로컬 Lookup을 사용한다. 분산 검색에서 KV Store Automatic Lookup을 구성하려면 공식 지침에 따라 `replicate=true`를 설정해 검색 피어에서 사용할 수 있도록 하고 번들 크기와 상태를 확인한다. SHC 멤버 간 KV Store 자체 복제와 검색 피어에 대한 Knowledge Bundle 복제는 별개다.

---

## 4. 주요 Lookup SPL 명령어와 안전 옵션

| 명령어 | 역할 | 예시 |
| :--- | :--- | :--- |
| `lookup` | 이벤트와 참조 데이터 매칭 | `lookup asset_lookup_def ip AS src OUTPUTNEW hostname` |
| `inputlookup` | 참조 테이블 데이터 자체 조회 | `inputlookup asset_lookup_def` |
| `outputlookup` | 검색 결과를 참조 테이블에 기록 | `outputlookup override_if_empty=false auth_src_activity_lab.csv` |

`inputlookup`은 검색을 시작하는 생성 명령으로 흔히 `|`에서 시작한다. `lookup`은 이벤트 파이프라인에 결과 필드를 추가한다. `outputlookup`은 지속적으로 보존되는 파일이나 Collection을 바꾸는 쓰기 명령이므로 대상, App Context, 백업, 권한 및 결과를 확인한다.

### 4.1. OUTPUT과 OUTPUTNEW

~~~spl
| lookup asset_lookup_def ip AS src OUTPUT hostname AS src_host
~~~

~~~spl
| lookup asset_lookup_def ip AS src OUTPUTNEW hostname AS src_host
~~~

`OUTPUT`은 Lookup의 출력 필드 이름이 기존 검색 결과 필드와 같으면 이를 덮어쓸 수 있다. Automatic Lookup의 경우 입력 키가 있지만 참조 행이 일치하지 않으면 기존 출력 필드가 제거될 수도 있다. 기존 필드를 유지하려는 경우 `OUTPUTNEW`을 사용한다.

`OUTPUTNEW`의 핵심은 기존 출력 필드를 보호하는 것이다. `props.conf`의 Automatic Lookup 명세에서는 이전에 존재하지 않은 출력 필드만 기록한다고 설명한다. 수동 `lookup` 명령에서도 출력 필드가 이미 존재하는 이벤트에 대한 조회가 생략될 수 있다. 빈 문자열을 반드시 채우거나 모든 필드를 독립적으로 새로 계산한다고 가정하지 말고, 기존 값과 NULL 조건을 검증한다.

### 4.2. outputlookup의 옵션

| 옵션 | 운영 시 의미 |
| :--- | :--- |
| `append=false` | 기본적으로 현재 검색 결과로 대상 교체 |
| `append=true` | 기존 CSV 또는 Collection에 결과 추가 시도. CSV에서는 기존 헤더 기준으로 필드가 기록됨 |
| `override_if_empty=false` | 검색 결과 0건일 때 기존 파일 삭제 방지 |
| `key_field=<field>` | KV Store의 갱신 키 지정. 기본 append=true |
| `allow_updates=true` | 기존 레코드 갱신 및 신규 레코드 추가 허용 |

특히 `outputlookup`의 기본 `override_if_empty=true`에서 결과가 0건이면 기존 Lookup 파일이 삭제될 수 있다. `override_if_empty=false`는 이를 막지만, 불완전하거나 잘못된 결과가 1건 이상 반환되는 경우까지 방어하지는 않는다.

KV Store에서 `key_field=_key append=true allow_updates=true`를 함께 명시하면 키 기반 갱신 의도가 분명해진다. 반대로 `key_field`가 있어도 `append=false`를 명시하면 Collection 전체를 비운 뒤 다시 쓸 수 있다. 동시에 조회하면 일부 갱신 전후의 데이터가 섞일 수 있으며, CSV에서도 여러 작성자의 파일 갱신 충돌 및 부분 결과를 고려해야 한다.

~~~spl
index=linux sourcetype=linux_auth earliest=-24h latest=now
| where isnotnull(src)
| stats latest(_time) AS last_seen count AS auth_count by src
| outputlookup append=false override_if_empty=false auth_src_activity_lab.csv
~~~

위 예시는 가상 App의 별도 활동 요약표를 교체하는 실습용이다. 쓰기 전에 마지막 줄을 제외한 검색 결과와 대상 파일을 먼저 확인하고, 기존 파일 복원 방법을 확보한다. 운영 예약 검색에는 결과 건수·필수 필드·품질 검증, 작성자 단일화, 검토 및 백업 절차를 추가한다.

---

## 5. Web UI 기반 Lookup 관리 도구

[Splunk App for Lookup File Editing](https://splunkbase.splunk.com/app/1724)은 Splunkbase에서 제공하는 Lookup 편집 App이다. CSV와 KV Store의 참조 데이터를 표 형태의 UI에서 확인하거나 수정할 수 있다.

| 기능 | 활용 |
| :--- | :--- |
| CSV·KV Store 조회 및 편집 | 행과 필드 값 확인 및 수정 |
| 가져오기·내보내기 | 참조 데이터 이관, 편집용 사본 작성 |
| 변경 이력 및 복원 | 지원되는 Lookup의 이전 버전 확인과 복원 |
| SHC 연동 | 지원되는 Lookup 편집 변경 사항을 클러스터에 전파 |

App 설치 전에 Splunkbase에서 설치할 버전의 Splunk 호환성, 지원 범위, 변경 승인 절차를 확인한다. 실제 운영 데이터를 읽고 쓰는 App이므로 편집 권한은 업무상 필요한 사용자에게만 부여한다.

CSV Lookup의 `outputlookup` 쓰기 권한 점검은 Definition의 `check_permission`과 `limits.conf`의 `outputlookup_check_permission` 설정을 함께 고려한다. 공식 명세상 두 값의 기본값은 false이며, ACL을 설정했다는 사실만으로 모든 SPL 쓰기 경로가 동일하게 통제된다고 단정할 수 없다. Role과 권한, SPL safeguards, App의 접근 제어를 확인하고 테스트 계정으로 검증한다.

---

## 6. 실습: 인증 로그에 자산 정보 자동 결합

5.4에서 작성한 추출·별칭·계산 설정이 적용된 가상 테스트 Splunk에서 실습한다. Search Head의 `auth_analytics` App에 CSV를 배치하고 `src`를 기준으로 `src_host`, `src_dept`, `src_tier`를 추가한다.

### 6.1. CSV Lookup Table File 생성

~~~bash
lookup_dir="$SPLUNK_HOME/etc/apps/auth_analytics/lookups"
mkdir -p "$lookup_dir"

# 새 실습용 파일만 생성한다. 이미 존재하면 덮어쓰지 않는다.
if [ -e "$lookup_dir/asset_list.csv" ]; then
    printf '%s\n' 'Existing asset_list.csv: inspect and back up before changing it.'
else
    (set -C; cat > "$lookup_dir/asset_list.csv" << 'EOF'
ip,hostname,department,asset_tier
192.168.10.25,auth-lnx-01.example.com,Infra,critical
192.168.20.14,dev-ws-01.example.com,Development,standard
203.0.113.44,vpn-ext-client,RemoteAccess,external
EOF
    )
fi
~~~

Splunk 서비스 계정이 읽을 수 있는 경로와 권한인지 확인한다. `ip`는 매칭 키이며 나머지 세 컬럼은 출력할 자산 정보다. UTF-8 CSV를 사용한다.

5.3편의 Lookup 소개에서는 `asset_name`을 예시 필드로 사용했다. 이번 실습에서는 `hostname`, `department`, `asset_tier`로 구체화한다. 예전 예시 Definition이나 Automatic Lookup을 실제로 등록했다면 참조 규칙과 스키마 영향을 확인한 후 별도 테스트 Definition을 사용하거나 일관되게 변경한다.

### 6.2. Lookup Definition 및 Automatic Lookup 작성

Search Head의 `auth_analytics/local/transforms.conf`에 다음 스탠자를 구성한다. 기존 파일은 전체 덮어쓰지 않고 병합한다.

~~~ini
[asset_lookup_def]
filename = asset_list.csv
case_sensitive_match = false
min_matches = 1
max_matches = 1
default_match = unregistered
~~~

`min_matches=1`과 `default_match=unregistered`를 함께 설정하면 입력값에 대한 매칭 수가 부족한 경우 기본값을 제공한다. 입력 키 자체가 누락되거나 일치한 참조 행의 특정 출력값이 NULL인 경우까지 일괄 치환하는 설정은 아니다. `max_matches=1`은 단일 결과를 의도한 것이므로 중복 IP를 방치할 수 있다는 뜻이 아니다. 참조표의 키는 별도로 검증한다.

`case_sensitive_match=false`는 CSV의 대소문자 무시 매칭을 보여준다. 숫자와 점으로 구성된 IPv4 문자열만 다루는 이 예제에서는 결과에 영향이 없다.

`auth_analytics/local/props.conf`의 해당 스탠자에 `LOOKUP-` 속성을 추가한다. 5.4의 설정을 유지한다.

~~~ini
[linux_auth]
LOOKUP-asset_enrichment = asset_lookup_def ip AS src OUTPUTNEW hostname AS src_host, department AS src_dept, asset_tier AS src_tier

[windows_auth]
LOOKUP-asset_enrichment = asset_lookup_def ip AS src OUTPUTNEW hostname AS src_host, department AS src_dept, asset_tier AS src_tier

[vpn_auth]
LOOKUP-asset_enrichment = asset_lookup_def ip AS src OUTPUTNEW hostname AS src_host, department AS src_dept, asset_tier AS src_tier
~~~

`ip AS src`의 왼쪽은 참조표 필드이고 오른쪽은 이벤트 필드다. 출력에서는 `hostname AS src_host`와 같이 참조표의 정보를 검색 결과의 새 이름으로 매핑한다.

`src`는 5단계에서 생성되어 7단계에 활용할 수 있다. `OUTPUTNEW`이므로 이 실습에서 해당 출력 필드가 아직 존재하지 않는 것을 전제로 한다. 미등록은 참조표에 해당 IP가 없다는 상태이며 그 IP의 접근이 비인가라는 결론을 바로 내려서는 안 된다.

Web으로 구성하려면 Settings → Lookups에서 Lookup table files, Lookup definitions, Automatic lookups 순서로 등록하고 App·읽기 권한을 확인한다.

### 6.3. 재현 가능한 테스트 이벤트

아래 네 행을 각각 지정된 테스트 인덱스와 sourcetype으로 한 번씩 수집한다. 첫 세 행은 5.4와 동일한 형태이며 마지막 행은 테이블에 없는 IP를 검사하기 위한 추가 이벤트다. 실행 시각에 맞게 시각과 실습 식별자(`ch055_run01`)를 조정한다.

~~~text
2026-12-17 10:15:02 auth-lnx-01 sshd[4821]: INFO user="admin" src_ip=192.168.10.25 token=**** result=ok lab_run=ch055_run01
2026-12-17 10:15:30 win-dc-01 Security: EventCode=4625 Account_Name=lee_dev IpAddress=192.168.20.14 Logon_Status=Failed lab_run=ch055_run01
2026-12-17 10:16:10 vpn-gw-01 vpnd: INFO user="kim_ops" client_ip=203.0.113.44 token=**** auth_result=denied lab_run=ch055_run01
2026-12-17 10:16:20 vpn-gw-01 vpnd: INFO user="guest" client_ip=198.51.100.77 token=**** auth_result=denied lab_run=ch055_run01
~~~

1행은 `index=linux, sourcetype=linux_auth`, 2행은 `index=windows, sourcetype=windows_auth`, 3·4행은 `index=vpn, sourcetype=vpn_auth`로 수집한다. Windows 이벤트는 5.4와 동일한 가상 KV 형식이다.

### 6.4. 응용: KV Store 기반 상태 관리

자산의 현재 차단 상태와 갱신 시각을 개별 레코드로 관리한다면 새 Collection을 정의할 수 있다. 다음 예제는 Search Head에서 수동으로 조회하는 별도 Collection이며 생성 및 초기화에는 승인된 테스트 환경을 사용한다.

~~~ini
# auth_analytics/local/collections.conf
[auth_asset_status]
enforceTypes = true
field.ip = string
field.blocked_status = string
field.updated_at = number
replicate = false
~~~

~~~ini
# auth_analytics/local/transforms.conf
[auth_asset_status_lookup]
external_type = kvstore
collection = auth_asset_status
fields_list = _key, ip, blocked_status, updated_at
~~~

`collections.conf`를 파일로 생성한 후 공식 절차에 따라 적용하고 상태를 확인한다. 테스트 데이터를 기록할 권한이 있을 때만 다음 SPL을 실행한다.

~~~spl
| makeresults
| eval _key="asset_lab_01", ip="192.168.10.25", blocked_status="unknown", updated_at=now()
| fields _key ip blocked_status updated_at
| outputlookup append=true allow_updates=true key_field=_key override_if_empty=false auth_asset_status_lookup
~~~

~~~spl
| inputlookup auth_asset_status_lookup
| search _key="asset_lab_01"
| table _key ip blocked_status updated_at
~~~

이 예시는 고정된 `_key` 값을 사용하므로 같은 행을 다시 기록할 때 해당 레코드의 업데이트를 의도한다. 조회는 `| lookup local=true auth_asset_status_lookup ip AS src OUTPUTNEW blocked_status`처럼 Search Head에서 수행할 수 있다. 분산 Automatic Lookup으로 확장할 경우 Collection 복제를 별도로 활성화하고 실제 검색 피어의 결과 및 복제 부담을 검증한다.

---

## 7. 설정 적용 위치와 검증

### 7.1. 적용 위치 및 반영 방법

조회용 설정은 검색을 수행하는 인스턴스의 App에 배치한다. 분산 검색 환경에서 Search Head가 검색 피어에 필요한 지식 객체를 전달한다.

SHC 환경에서는 관리자가 유지하는 App 파일 및 Collection 정의를 Deployer로 배포하고, 지원되는 Web·REST 변경 사항은 SHC의 런타임 설정 복제를 이용한다. KV Store의 레코드는 자체 복제 메커니즘을 사용하므로 Deployer App 배포가 데이터 백업·복구를 대신하지 않는다.

CSV 파일, 검색 시점 `props.conf` 및 `transforms.conf` 변경은 일반적으로 새 검색에서 읽어진다. Web 메뉴에서 정의가 보이지 않는 경우 리로드 지침을 확인한다. 공식 파일 기반 Lookup 구성 안내에는 재시작 단계가 포함되어 있으므로 변경 종류·설치 버전·런타임 상태에 따라 적용 절차를 확인한다. 새로운 `collections.conf` 설정이나 Collection의 `replicate` 변경에는 공식 지침에 따른 재시작이 필요하다. `limits.conf` 설정 변경 시에도 해당 항목의 적용 방식을 확인하고 관련 검색 노드에서 승인된 리로드 또는 재시작을 수행한다.

### 7.2. CLI btool 검증

~~~bash
# Search Head: Lookup Definition과 Automatic Lookup 병합 결과
"$SPLUNK_HOME/bin/splunk" btool transforms list asset_lookup_def --app=auth_analytics --debug
"$SPLUNK_HOME/bin/splunk" btool props list linux_auth --app=auth_analytics --debug
"$SPLUNK_HOME/bin/splunk" btool props list windows_auth --app=auth_analytics --debug
"$SPLUNK_HOME/bin/splunk" btool props list vpn_auth --app=auth_analytics --debug

# Lookup을 실제 처리하는 노드에서 크기·메모리 관련 설정 확인
"$SPLUNK_HOME/bin/splunk" btool limits list lookup --debug

# KV Store 응용 실습을 진행한 Search Head
"$SPLUNK_HOME/bin/splunk" btool collections list auth_asset_status --app=auth_analytics --debug
"$SPLUNK_HOME/bin/splunk" btool transforms list auth_asset_status_lookup --app=auth_analytics --debug
"$SPLUNK_HOME/bin/splunk" show kvstore-status
"$SPLUNK_HOME/bin/splunk" btool check
~~~

`btool`은 디스크 설정의 병합 상태와 출처를 확인한다. 파일 존재 여부, 읽기 권한, 실행 중인 설정, 번들 상태, 실제 필드 결합까지 보장하지 않으므로 SPL 결과와 교차 검증한다.

### 7.3. 참조표 조회 및 수동 매칭 검증

`auth_analytics` App에서 먼저 참조 데이터와 키의 유일성을 확인한다.

~~~spl
| inputlookup asset_lookup_def
| table ip hostname department asset_tier
~~~

~~~spl
| inputlookup asset_lookup_def
| stats count AS rows dc(ip) AS unique_ip
    count(eval(isnull(ip) OR ip="" OR isnull(hostname) OR hostname="" OR isnull(department) OR department="" OR isnull(asset_tier) OR asset_tier="")) AS invalid
| eval verdict=if(rows=3 AND unique_ip=3 AND invalid=0,"PASS","FAIL")
~~~

기대값은 `rows=3`, `unique_ip=3`, `invalid=0`, `verdict=PASS`다. 다음 검색은 이벤트 인덱스와 무관하게 IP 네 개를 생성해 수동 Lookup의 매칭을 먼저 검사한다.

~~~spl
| makeresults
| eval src=split("192.168.10.25,192.168.20.14,203.0.113.44,198.51.100.77", ",")
| mvexpand src
| lookup local=true asset_lookup_def ip AS src OUTPUT hostname AS check_host, department AS check_dept, asset_tier AS check_tier
| table src check_host check_dept check_tier
~~~

### 7.4. Automatic Lookup 검증 (Verbose Mode)

새 검색을 열어 가상 데이터를 수집한 시각에 맞는 검색 시간 범위를 지정한다. 5.4의 Linux·VPN은 자동 KV 추출이 꺼져 있으므로 `lab_run`을 원문 문자열로 검색한다.

~~~spl
((index=linux sourcetype=linux_auth) OR (index=windows sourcetype=windows_auth) OR (index=vpn sourcetype=vpn_auth))
earliest=-30m latest=now "ch055_run01"
| table _time sourcetype user src src_host src_dept src_tier action
~~~

**예상 결과:** 별도의 수동 `lookup` 명령을 추가하지 않아도 다음과 같은 필드가 생성된다.

| src | src_host | src_dept | src_tier |
| :--- | :--- | :--- | :--- |
| 192.168.10.25 | auth-lnx-01.example.com | Infra | critical |
| 192.168.20.14 | dev-ws-01.example.com | Development | standard |
| 203.0.113.44 | vpn-ext-client | RemoteAccess | external |
| 198.51.100.77 | unregistered | unregistered | unregistered |

누락값 또는 중복 입력까지 판별하려면 다음 검색으로 검증한다.

~~~spl
((index=linux sourcetype=linux_auth) OR (index=windows sourcetype=windows_auth) OR (index=vpn sourcetype=vpn_auth))
earliest=-30m latest=now "ch055_run01"
| stats count AS total
    count(eval(sourcetype="linux_auth" AND src="192.168.10.25" AND src_host="auth-lnx-01.example.com" AND src_dept="Infra" AND src_tier="critical")) AS linux_ok
    count(eval(sourcetype="windows_auth" AND src="192.168.20.14" AND src_host="dev-ws-01.example.com" AND src_dept="Development" AND src_tier="standard")) AS windows_ok
    count(eval(sourcetype="vpn_auth" AND src="203.0.113.44" AND src_host="vpn-ext-client" AND src_dept="RemoteAccess" AND src_tier="external")) AS vpn_ok
    count(eval(sourcetype="vpn_auth" AND src="198.51.100.77" AND src_host="unregistered" AND src_dept="unregistered" AND src_tier="unregistered")) AS unmatched_ok
    count(eval(isnull(src) OR isnull(src_host) OR isnull(src_dept) OR isnull(src_tier))) AS invalid
| eval verdict=if(total=4 AND linux_ok=1 AND windows_ok=1 AND vpn_ok=1 AND unmatched_ok=1 AND invalid=0,"PASS","FAIL")
~~~

`total=4`, 네 가지 검증 카운트는 각각 1, `invalid=0`, `verdict=PASS`가 기대값이다. 매칭되지 않은 IP와 입력 키가 누락된 이벤트는 서로 다른 문제이므로 누락도 별도로 확인한다.

---

## 8. 실무 주의사항과 트러블슈팅

| 증상 | 점검 기준 |
| :--- | :--- |
| `inputlookup` 실패 | Definition 이름, CSV 파일 경로·형식, Collection 존재 여부, App Context와 ACL |
| 수동 매칭은 되지만 자동 적용 실패 | `LOOKUP-` 참조 스탠자, 검색 시점 순서, sourcetype, 입력·출력 필드명 |
| 기존 검색 필드가 바뀜 | `OUTPUT`과 `OUTPUTNEW`의 동작, 이름 충돌, 순환 참조 |
| 잘못된 자산이 조회됨 | 대소문자, CIDR 규칙, 중복 키·매칭 수, CSV 값과 최신성 |
| 다른 App에서만 실패 | Lookup 파일·Collection·Definition·Automatic Lookup 권한과 공유 범위 |
| 분산 검색에서만 실패 | Knowledge Bundle 포함 및 복제 상태, KV Store Collection의 replicate 설정 |
| Lookup 검색이 지연됨 | 파일 크기, 실제 max_memtable_bytes, 디스크 인덱싱 및 번들 전송량 |
| 예약 작업 이후 참조표 유실 | outputlookup 대상·옵션, 검색 결과 건수, 변경 이력·백업 |

Lookup이 추가한 `src_tier`는 앞 단계인 `EVAL-`에서 참조할 수 없다. 기존 값을 확인하거나 Automatic Lookup 이후 SPL에서 계산한다. 참조 파일 문제가 의심되면 UTF-8 인코딩, 헤더 공백과 BOM, 열 개수, 구분자 및 값의 형식을 확인한다. 일반적인 CRLF 줄바꿈 자체를 오류로 간주하지 않는다.

참조표 크기를 비교할 때는 디스크 할당량이 아니라 파일의 실제 바이트 수와 설정값을 비교한다.

~~~bash
# Linux: 파일 실제 크기(바이트) 조회
find "$SPLUNK_HOME/etc/apps" -path '*/lookups/*.csv' -type f -printf '%s %p\n'
~~~

Global 공유는 필요할 때만 설정한다. 데이터 및 관련 Knowledge Object를 적절한 App에 공유하고, 허용된 사용자에게 읽기 권한을 부여한 뒤 신규 검색의 App Context에서 결과를 확인한다.

---

Lookup을 운영할 때는 참조 데이터의 저장 방식과 매칭 정책, 쓰기 작업의 안전성, 분산 환경의 복제 비용을 같이 고려한다. 다음 절에서는 표준화·보강된 인증 이벤트를 Event Type과 Tag로 분류하는 방법을 살펴본다.

**이전 편:** [검색 시점 필드 처리와 Knowledge Object 적용 순서](/posts/00-splunk-learning/ch05-5-4-search-time-fields/)

**관련 글:** [props.conf와 transforms.conf의 역할과 연계 구조](/posts/00-splunk-learning/ch05-5-3-props-transforms/) · [Splunk App과 Add-on(TA)의 구조 및 지식 객체 공유 범위](/posts/00-splunk-learning/ch05-5-2-app-ta-ko-scope/)

## 참고 자료

- [About lookups — Splunk Enterprise 10.6](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.6/use-lookups-in-splunk-web/about-lookups)
- [Define a CSV lookup in Splunk Web — 10.6](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.6/use-lookups-in-splunk-web/define-a-csv-lookup-in-splunk-web)
- [Configure KV Store lookups — 10.6](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.6/use-the-configuration-files-to-configure-lookups/configure-kv-store-lookups)
- [Add field matching rules — 10.6](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.6/use-the-configuration-files-to-configure-lookups/add-field-matching-rules-to-your-lookup-configuration)
- [Make your lookup automatic — 10.6](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.6/use-the-configuration-files-to-configure-lookups/make-your-lookup-automatic)
- [limits.conf — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/limits.conf)
- [transforms.conf — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/transforms.conf)
- [collections.conf — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/collections.conf)
- [Knowledge bundle replication overview — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/distributed-search/10.6/knowledge-bundle-replication/knowledge-bundle-replication-overview)
- [lookup — 10.6](https://help.splunk.com/en/splunk-enterprise/spl-search-reference/10.6/search-commands/lookup)
- [outputlookup — 10.6](https://help.splunk.com/en/splunk-enterprise/spl-search-reference/10.6/search-commands/outputlookup)
- [When to restart Splunk Enterprise after a configuration file change — 10.6](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/administer-splunk-enterprise-with-configuration-files/when-to-restart-splunk-enterprise-after-a-configuration-file-change)
- [Splunk App for Lookup File Editing — Splunkbase](https://splunkbase.splunk.com/app/1724)
