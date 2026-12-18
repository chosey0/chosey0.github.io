---
title: "Data Model과 CIM 기반 데이터 정규화"
description: "Data Model의 Dataset 유형, 상속 및 저장 구조와 CIM 표준 필드·값·태그 규격을 이해하고, 인증 로그 3종의 모델 매핑부터 분산 검색, 가속화 조건, SPL 검증까지 정리한다."
category: 00-splunk-learning
publishedAt: "2026-12-18T09:50:17+09:00"
chapter: 5
section: 7
tags: [Splunk, SplunkConfiguration, DataModel, CIM, EnterpriseSecurity, KnowledgeBundle]
draft: false
---

## 개요

[5.4편](/posts/00-splunk-learning/ch05-5-4-search-time-fields/)부터 [5.6편](/posts/00-splunk-learning/ch05-5-6-eventtype-tag/)까지 Linux·Windows·VPN 인증 로그의 필드를 `user`, `src`, `action`으로 통일하고, 자산 Lookup을 결합한 뒤 Event Type과 공통 `authentication` Tag를 부여했다. 이제 이 지식 객체들을 하나의 분석 구조로 묶는 방법을 살펴보자.

**Data Model**은 분석 대상 이벤트의 검색 조건과 필드를 계층적으로 정의하는 기능이다. **CIM**(Common Information Model)은 서로 다른 장비의 로그를 같은 의미의 필드명·필드값·분류 조건으로 통일하기 위한 Splunk의 표준 데이터 모델 및 규격 체계다.

이 글은 Splunk Enterprise 10.6 및 CIM Add-on 6.2 공식 문서를 기준으로 한다. Chapter 05의 가상 인증 로그 환경(`auth_analytics` App)을 이어서 사용하며, 실습 결과는 예시 설정으로부터 계산한 **예상값**이다.

---

## 1. Data Model (데이터 모델)의 개념과 구조

### 1.1. Schema-on-Read와 논리적 데이터 통합

일반적인 관계형 데이터베이스에서는 테이블과 컬럼의 구조를 먼저 정하고 데이터를 저장한다(Schema-on-Write). Splunk는 색인 시 이벤트 경계, 시간, 메타데이터 등을 정하고, 필요한 분석 필드와 구조를 검색 시점에 정의할 수 있다(Schema-on-Read). 이는 색인 시 가공이 없거나 원본이 언제나 손실 없이 보존된다는 뜻은 아니다. 마스킹·필터링·색인 설정은 별도로 적용될 수 있다.

| 구분 | 일반적인 Schema-on-Write | Splunk의 Schema-on-Read와 Data Model |
| --- | --- | --- |
| 구조 정의 | 저장할 테이블의 스키마를 사전에 정의 | 수집된 이벤트의 분석 구조를 검색 시점에 정의 |
| 데이터 형태 | 미리 정한 컬럼 중심 | 정형·반정형·비정형 이벤트에서 필드 추출 |
| 다중 소스 통합 | 테이블, 뷰, ETL 등으로 통합 | 여러 인덱스의 이벤트를 공통 조건과 필드로 조회 |
| 구조 변경 | 저장 스키마 변경 등이 필요할 수 있음 | 검색 시점 지식 객체 및 모델 정의 수정 가능 |

Data Model은 특정 분석 목적(인증, 네트워크 트래픽, 웹 요청 등)에 맞춰 **검색 조건**(Constraints)과 **필드**(Fields)를 정의한 논리적 분석 구조다. 예를 들어 Authentication 모델이 Linux·Windows·VPN 인증 이벤트를 표현하더라도 기존 인덱스를 통합하거나 원본 이벤트를 다른 인덱스로 복사할 필요는 없다. 가속화를 활성화하면 검색에 사용할 별도의 요약 데이터가 생성될 수 있다.

### 1.2. Dataset 계층 구조와 4가지 유형

Data Model에는 하나 이상의 Dataset이 있으며, 최상위 Root Dataset이 기준 조건과 필드를 정의한다. Child Dataset은 부모의 조건과 필드를 상속받고, 추가 조건으로 범위를 좁히거나 자체 필드를 추가한다.

![Data Model의 다중 인덱스 논리 통합, Dataset 상속 및 설정 파일 저장 구조](/images/splunk/ch05-5-7-datamodel-cim-fig01.svg)

*그림 1. 가상의 Lab_Authentication 모델을 이용한 논리 통합과 상속 예시, Dataset 유형별 가속화 조건 및 설정 저장 구조. Successful·Failed는 설명용 사용자 정의 Dataset 이름이다.*

| Dataset 유형 | 정의 방식 | 영구 Data Model Acceleration(DMA) |
| --- | --- | --- |
| **Root Event Dataset** | 이벤트를 선별하는 기본 검색 조건 | 가능 |
| **Root Search Dataset** | SPL 검색 결과 기반 | 스트리밍 명령어만 사용하는 등 조건 충족 시 가능 |
| **Root Transaction Dataset** | 관련 이벤트를 트랜잭션으로 묶음 | 불가 |
| **Child Dataset** | 부모의 조건·필드를 상속하고 범위를 세분화 | 상위 계층의 가속화 지원 여부에 따름 |

영구 가속화에는 모델의 공유 범위 등 추가 조건이 있다. Private 모델은 영구 가속화할 수 없다. Root Search 또는 Transaction을 포함한 모델에서도 가속화 자격을 갖춘 계층만 지원된다. 모델 정의와 가속화는 서로 다른 기능이며, 가속화는 5.10편에서 자세히 다룬다.

예를 들어 실습 전용 모델 `Lab_Authentication`을 다음처럼 설계할 수 있다. 아래 계층은 CIM Add-on이 제공하는 실제 모델 이름이나 하위 Dataset 목록을 나타내지 않는다.

~~~text
Lab_Authentication
└── AuthEvents (Root Event Dataset)
    Constraints: index IN (linux, windows, vpn) tag=authentication
    Fields: user, src, dest, app, action
    ├── Successful (Child Dataset): action=success
    └── Failed (Child Dataset): action=failure
~~~

`Successful`의 최종 조건에는 부모의 인덱스·태그 조건과 `action=success`가 함께 적용된다. 자동 추출 필드를 모델에 추가하려면 Root Event Dataset의 필드 편집에서 필요한 필드를 선택한다. Child Dataset에서 별도 규칙으로 필요한 필드를 추가할 수도 있다.

### 1.3. Data Model의 실제 설정 파일 저장 구조

모델 구조와 가속화 등의 동작 설정은 서로 다른 파일에 저장된다. 다음은 App 범위로 공유된 모델의 대표 경로다.

~~~text
$SPLUNK_HOME/etc/apps/
├── Splunk_SA_CIM/
│   ├── default/
│   │   ├── datamodels.conf
│   │   └── data/models/Authentication.json
│   ├── local/
│   │   ├── datamodels.conf
│   │   └── macros.conf
│   └── metadata/
│       ├── default.meta
│       └── local.meta
└── auth_analytics/
    ├── local/
    │   ├── datamodels.conf
    │   └── data/models/Lab_Authentication.json
    └── metadata/local.meta
~~~

| 파일 | 역할 | Web UI |
| --- | --- | --- |
| `data/models/*.json` | 모델 및 Dataset 계층, Constraints, Fields 정의 | Settings → Data models → 모델 편집 |
| `datamodels.conf` | 가속화 여부(`acceleration`), 요약 범위(`acceleration.earliest_time`) 등 동작 설정 | Data models → Edit Acceleration |
| `metadata/*.meta` | 역할별 접근 권한 및 공유 범위 설정 | Data models → Edit Permissions |

배포 패키지의 기본 파일은 `default/`에, App의 운영 변경 사항은 보통 `local/`에 저장된다. Private 객체는 해당 사용자의 디렉터리에 저장될 수 있다. 배포된 `default/` 파일을 직접 덮어쓰면 Add-on 업그레이드 때 변경 사항이 사라질 수 있으므로 피한다. 모델 JSON은 Web UI에서 관리하는 것이 편리하며, `btool`은 설정 파일의 병합 상태를 점검하는 도구이므로 JSON 내부 구조까지 검증해 주지는 않는다.

---

## 2. CIM (Common Information Model)의 개념과 표준 규격

CIM은 Splunk가 보안 및 IT 운영에 공통으로 사용할 수 있도록 설계한 모델과 필드·태그 규격이다. Splunkbase의 [Splunk Common Information Model (CIM) Add-on](https://splunkbase.splunk.com/app/1621/)을 설치해 제공되는 모델을 사용할 수 있다. CIM Add-on 자체가 모든 벤더 로그를 자동 파싱하는 것은 아니며, 데이터별 TA 또는 직접 정의한 검색 시점 지식 객체가 규격에 맞는 필드를 제공해야 한다.

### 2.1. 이기종 인증 로그의 필드 정규화

| 정보 의미 | Linux (`linux_auth`) | Windows (`windows_auth`) | VPN (`vpn_auth`) | CIM 표준 필드 |
| --- | --- | --- | --- | --- |
| 사용자 계정 | `username` | `Account_Name` | `username` | `user` |
| 인증 요청 출발지 | `src_ip` | `IpAddress` | `client_ip` | `src` |
| 인증 대상 | 대상 장비의 `host` | `ComputerName` 또는 실제 대상 `host` | 게이트웨이 필드 또는 실제 대상 `host` | `dest` |
| 인증 서비스 | SSH | Windows 보안 로그인 | VPN | `app` |
| 인증 결과 | `result` | `Logon_Status` | `auth_result` | `action` |

필드 이름만 맞추면 정규화가 끝나는 것은 아니다. 같은 필드가 같은 의미를 가져야 한다. CIM 6.2 Authentication 모델에서 `action`의 규정 값은 `success`, `failure`, `pending`, `error`이다. 5.4편에서 `case(..., true(), "unknown")`으로 처리한 미분류 값은 실제 원인을 확인해 매핑을 보완한다. 알 수 없는 값을 임의로 `failure`나 `error`로 바꾸면 집계와 보안 탐지가 왜곡될 수 있다.

`src_host`는 5.5편 Lookup으로 찾은 출발지 자산명이다. 인증을 처리하는 목적지 `dest`와 의미가 다르다. 수집기 이름이 `host`에 들어간 환경에서는 실제 인증 대상 장비를 원본 필드에서 추출해야 한다.

5.6편에서 부여한 `authentication` 태그는 인증 모델의 분류 조건과 연결된다. `default`는 기본 계정 등 모델 해당 조건에 부합하는 이벤트에만 사용하며, 모든 인증 로그에 일괄 적용하지 않는다.

### 2.2. 실무 대표 CIM Data Model 10종

다음은 대표 모델과 필드 예시다. 모델별 필수 조건, 하위 Dataset 및 필드의 required·recommended·optional 구분은 설치한 CIM 버전의 명세를 확인해야 한다.

| CIM Data Model | 주요 분석 대상 | 대표 필드 예시 |
| --- | --- | --- |
| **Authentication** | 로그인 및 인증 | `user`, `src`, `dest`, `action`, `app` |
| **Network Traffic** | 네트워크 통신 및 방화벽 허용·차단 | `src`, `dest`, `dest_port`, `action`, `bytes` |
| **Network Sessions** | 네트워크 접속 및 세션 | `src_ip`, `dest_ip`, `user`, `signature` |
| **Web** | 웹 요청·응답 | `src`, `dest`, `url`, `status`, `http_method` |
| **Endpoint** | 프로세스·파일·서비스·레지스트리 | `dest`, `user`, `process` |
| **Malware** | 악성코드 탐지·대응 | `dest`, `signature`, `action`, `file_name` |
| **Intrusion Detection** | IDS/IPS 이벤트 | `src`, `dest`, `signature`, `severity` |
| **Network Resolution (DNS)** | DNS 질의 및 응답 | `src`, `dest`, `query`, `answer` |
| **Email** | 이메일 송수신 | `src_user`, `recipient`, `subject` |
| **Change** | 계정·권한·설정 변경 | `user`, `object`, `action`, `status` |

---

## 3. CIM 정규화 절차와 분산 아키텍처

### 3.1. 실무에서 적용할 8단계 작업 흐름

`tag=authentication` 검색이 성공해도 모델의 다른 제약 조건을 충족하지 못하거나, 정규화 필드가 비어 있으면 분석에 문제가 생긴다. 다음은 앞선 절의 지식 객체를 활용한 실무 작업 순서다. Splunk 내부의 고정 실행 순서를 의미하는 것은 아니다.

![CIM 정규화 작업 흐름과 Search Head 중심 분산 검색 아키텍처](/images/splunk/ch05-5-7-datamodel-cim-fig02.svg)

*그림 2. CIM 매핑을 위한 실무 8단계와 Search Head·검색 피어의 역할. 7·8단계는 가속화가 필요하거나 ES를 사용하는 환경에서 검증한다.*

1. **수집:** 정확한 `index`, `sourcetype`, `host`, 이벤트 시간으로 수집한다.
2. **Field Extraction:** `EXTRACT-`, `REPORT-`, `KV_MODE` 등으로 원시 필드를 추출한다.
3. **필드 정규화:** `FIELDALIAS-`와 `EVAL-`로 이름·값을 통일하고 필요하면 Lookup으로 정보를 보강한다.
4. **분류:** Event Type을 정의하고 모델에 필요한 Tag를 부여한다.
5. **모델 매핑:** CIM 모델의 실제 Constraints, 인덱스 범위, 지식 객체 공유 및 Role 권한을 확인한다.
6. **검증:** 원본 이벤트 수, 모델 포함 여부, 필드 채움률 및 표준 값 준수 여부를 독립적으로 확인한다.
7. **가속화(필요 시):** 모델의 가속화 지원 조건, 요약 범위, 요약 구축 상태를 확인한다.
8. **사용처 검증(ES 사용 시):** 해당 모델을 참조하는 탐지 검색과 대시보드를 검증한다.

### 3.2. CIM 설정의 관리 위치와 분산 검색

검색 시점 지식 객체와 CIM Add-on은 Search Head에 배치한다. SHC의 App 배포는 Deployer에서 관리하며, 사용자 생성 지식 객체는 SHC 복제 규칙을 따른다.

Search Head는 분산 검색에 필요한 지식 객체의 설정을 Knowledge Bundle로 검색 피어에 전달한다. 검색 피어는 전달받은 규칙을 사용해 해당 데이터에서 검색을 수행하고 결과를 Search Head에 반환한다. 모든 파일이 무조건 복제되는 것은 아니며, Bundle 복제 정책 및 지식 객체 공유 범위에 영향을 받는다. 따라서 Search Head에서 검색 시점 규칙을 수정하면 과거 이벤트에도 수정한 규칙을 적용할 수 있지만, 설정 반영·복제 및 모델 가속화 상태는 별도로 확인해야 한다.

| 설치 계층 | 대표 설정 및 역할 |
| --- | --- |
| UF 또는 HF 등 수집 담당 인스턴스 | `inputs.conf`, 데이터 수집 |
| HF 또는 Indexer 등 최초 전체 파싱 담당 인스턴스 | Index-time `props.conf`·`transforms.conf`, 줄바꿈·시간 추출·마스킹 |
| Search Head (SHC는 Deployer 관리 배포) | Search-time 추출·별칭·계산·Lookup·분류·CIM Data Model |
| Indexer/Search Peer | 검색 실행 및 결과 반환, DMA 사용 시 요약 데이터 저장 |

Index-time 설정이 잘못되어 이벤트 경계나 `_time`이 잘못 저장된 경우에는 Search Head의 CIM 설정만으로 원래 색인 상태를 되돌릴 수 없다.

### 3.3. Splunk Enterprise Security(ES)와 CIM

ES는 CIM Add-on이 제공하는 데이터 모델과 표준 의미를 활용해 여러 데이터 소스의 보안 이벤트를 분석한다. 많은 ES 대시보드·탐지는 가속화 모델에서 데이터를 조회하며, 예를 들어 `tstats ... FROM datamodel=Authentication.Authentication` 형식의 검색이 있다. 다만 모든 탐지나 대시보드가 동일한 모델을 참조하거나 가속화된 모델만 사용하는 것은 아니다.

DMA를 활성화한 경우 Search Head가 요약 검색을 예약하고, 검색 피어가 요약 결과를 인덱스 버킷과 함께 저장한다. 모델을 사용하는 `summariesonly=true` 검색은 가용한 요약만 조회하므로 가속화 누락이나 요약 범위 밖의 이벤트가 결과에 나타나지 않을 수 있다. CIM 매핑이 잘못되면 해당 모델을 참조하는 탐지와 대시보드에 누락이 발생할 수 있다.

ES 환경에서는 일부 모델의 가속화 설정을 Data Model Acceleration Enforcement가 관리하므로 CIM Setup에서 임의로 값을 바꿔도 그대로 유지되지 않을 수 있다. 운영 시스템에서는 적용된 ES 버전의 설정 정책을 확인한다.

---

## 4. 실습: 인증 로그 3종의 Authentication 모델 매핑

### 4.1. 준비 및 실습 데이터

5.4~5.6편의 설정과 격리된 Splunk Enterprise 실습 환경을 준비하고, 사용 가능한 버전의 CIM Add-on을 Search Head에 설치한다. 검색 Role은 실습 인덱스를 조회할 수 있어야 한다. 이번 절은 모델 매핑 자체를 확인하기 위해, ES가 설치되지 않고 가속화가 꺼진 실습 환경을 기준으로 한다.

5.6편의 인증 이벤트 5건과 비인증 대조군 1건을 재사용한다. 중복을 피하기 위해 `lab_run`을 변경하고 이벤트 시간도 실습을 실행하는 시점의 고유한 시간대로 조정한다. 아래 날짜를 그대로 사용할 경우 해당 날짜의 절대 시간 범위를 선택한다. 실습 인덱스에 다른 이벤트가 없는 격리된 시간 범위를 사용한다.

~~~text
# index=linux, sourcetype=linux_auth, host=auth-lnx-01
2026-12-17 10:15:02 auth-lnx-01 sshd[4821]: INFO user="admin" src_ip=192.168.10.25 token=**** result=ok lab_run=ch057_run01
2026-12-17 10:16:30 auth-lnx-01 sshd[4822]: INFO user="admin" src_ip=192.168.10.25 token=**** result=denied lab_run=ch057_run01
# index=windows, sourcetype=windows_auth, host=win-dc-01
2026-12-17 10:15:30 win-dc-01 Security: EventCode=4625 Account_Name=lee_dev IpAddress=192.168.20.14 Logon_Status=Failed lab_run=ch057_run01
# index=vpn, sourcetype=vpn_auth, host=vpn-gw-01
2026-12-17 10:16:10 vpn-gw-01 vpnd: INFO user="kim_ops" client_ip=203.0.113.44 token=**** auth_result=denied lab_run=ch057_run01
2026-12-17 10:16:20 vpn-gw-01 vpnd: INFO user="guest" client_ip=198.51.100.77 token=**** auth_result=denied lab_run=ch057_run01
# index=linux, sourcetype=linux_system_lab, host=auth-lnx-01
2026-12-17 10:17:00 auth-lnx-01 kernel: INFO disk_check=ok lab_run=ch057_run01
~~~

주석 행은 메타데이터 지정 지침이며 이벤트로 수집하지 않는다. Splunk의 `host` 메타데이터가 각각 실제 인증 대상 장비를 가리키도록 수집 설정에서 지정해야 한다. 본문의 호스트명이 자동으로 `host`에 설정된다고 가정하지 않는다.

### 4.2. `props.conf`에 `dest`·`app` 보완 (Search Head)

5.4~5.5편에서 작성한 각 sourcetype 스탠자에 아래 속성을 추가한다. 기존 추출·별칭·`EVAL-action`·자동 Lookup 설정은 유지한다.

~~~ini
# $SPLUNK_HOME/etc/apps/auth_analytics/local/props.conf

[linux_auth]
FIELDALIAS-linux_dest = host ASNEW dest
EVAL-app = "ssh"

[windows_auth]
FIELDALIAS-win_dest = host ASNEW dest
EVAL-app = "win_security"

[vpn_auth]
FIELDALIAS-vpn_dest = host ASNEW dest
EVAL-app = "vpn"
~~~

`ASNEW`는 이미 값이 있는 `dest`를 덮어쓰지 않는다. 기존 `dest`가 올바른 값인지 먼저 확인해야 한다. `EVAL-app`의 고정값은 세 sourcetype이 각각 SSH, Windows 보안 인증, VPN 전용이라는 실습 가정에 따른다. `win_security`는 실습에서 선택한 서비스 구분값이며 Windows 인증 로그가 항상 로컬 로그온이라는 의미는 아니다. 실제 복합 sourcetype에서는 인증 서비스의 원본 필드와 CIM 매핑 가이드를 확인해 `app`을 결정한다.

### 4.3. CIM 모델의 인덱스 범위와 실제 Constraints 확인

CIM Setup에는 모델이 검색할 인덱스를 지정하는 옵션이 있다. 기본적으로 모든 인덱스를 검색할 수 있으므로 필요한 범위로 제한하면 검색·요약 대상이 줄어든다.

1. Splunk Web에서 `Apps → Manage Apps`를 열고 Splunk Common Information Model 항목의 `Set up`을 선택한다.
2. Authentication 모델의 `Indexes allowlist`에 실습 인덱스 `linux`, `windows`, `vpn`을 추가하고 저장한다.
3. 실제 모델에서 사용하는 인덱스 매크로 및 Constraints를 확인한다.

CIM 6.2에서 해당 모델의 인덱스 매크로를 사용하는 환경이라면 설정 결과는 다음과 같은 형태가 된다. 설치 버전과 현재 매크로 정의를 먼저 확인한다.

~~~ini
# $SPLUNK_HOME/etc/apps/Splunk_SA_CIM/local/macros.conf
[cim_Authentication_indexes]
definition = (index=linux OR index=windows OR index=vpn)
~~~

실습 전용 인덱스로만 좁히는 예시다. 이미 운영 중인 CIM에서 기존 인덱스를 제거하면 탐지 대상이 누락될 수 있으므로 기존 범위를 보존한다. 새로운 관련 인덱스를 추가할 때는 allowlist도 갱신한다. 모델의 제약 조건은 설치된 버전과 설정에 따라 태그 외에 추가 조건이나 매크로를 포함할 수 있다.

CIM Add-on이 없는 별도 학습 환경이라면 `Settings → Data models → New Data Model`에서 `Lab_Authentication`을 만들고, 1.2절의 `AuthEvents`를 Root Event Dataset으로 구성한다. Constraints를 입력하고 `user`, `src`, `dest`, `app`, `action`을 모델 필드로 추가한 뒤 하위 Dataset을 만든다. 이렇게 만든 모델은 Data Model의 원리를 실습하는 사용자 정의 모델이며 공식 CIM Authentication과의 호환을 자동으로 보장하지 않는다.

---

## 5. 설정 검증 방법

### 5.1. CLI `btool` 검증 (Search Head)

~~~bash
$SPLUNK_HOME/bin/splunk btool datamodels list Authentication --app=Splunk_SA_CIM --debug
$SPLUNK_HOME/bin/splunk btool macros list cim_Authentication_indexes --app=Splunk_SA_CIM --debug
$SPLUNK_HOME/bin/splunk btool props list linux_auth --app=auth_analytics --debug
$SPLUNK_HOME/bin/splunk btool props list windows_auth --app=auth_analytics --debug
$SPLUNK_HOME/bin/splunk btool props list vpn_auth --app=auth_analytics --debug
$SPLUNK_HOME/bin/splunk btool eventtypes list --app=auth_analytics --debug
$SPLUNK_HOME/bin/splunk btool tags list --app=auth_analytics --debug
$SPLUNK_HOME/bin/splunk btool check
~~~

설정의 병합 및 출처를 확인한다. Web UI에서 관리하는 모델의 구조는 Data models 또는 `datamodel` 명령으로 검증한다. CLI로 설정을 변경한 경우 해당 파일의 지원되는 리로드 절차나 계획된 재시작으로 반영하고, SHC에서는 배포 절차에 따른다. 디스크의 설정이 보이는 것만으로 실행 중인 설정이 적용되었다고 판단하지 않는다.

### 5.2. SPL 3단계 정규화 검증

모든 검색에서 동일한 시간 선택기(Time Picker)와 Role을 사용하고, 필요하면 Verbose Mode에서 확인한다. 격리된 실습 시간 범위의 데이터에는 위 6개 이벤트만 존재한다고 가정한다.

#### 1단계: 원본 이벤트 수와 정규화 필드 확인

인증과 비인증 이벤트를 함께 확인한다.

~~~spl
index IN (linux, windows, vpn) "ch057_run01"
| stats count by index sourcetype
~~~

예상: `linux_auth` 2건, `windows_auth` 1건, `vpn_auth` 2건, `linux_system_lab` 1건. 총 6건이다.

~~~spl
index IN (linux, windows, vpn) "ch057_run01" tag::eventtype=authentication
| table _time sourcetype username Account_Name user src_ip IpAddress client_ip src host dest app result Logon_Status auth_result action eventtype tag
~~~

인증 태그에 해당하는 5건만 조회되어야 한다. 원본 필드와 정규화된 필드를 비교한다. 원본 필드 중 해당 장비에 존재하지 않는 필드는 비어 있어도 정상이다.

~~~spl
index IN (linux, windows, vpn) "ch057_run01" tag::eventtype=authentication
| stats count AS total
    count(user) AS user_filled count(src) AS src_filled
    count(dest) AS dest_filled count(app) AS app_filled
    count(action) AS action_filled
    count(eval(action="success")) AS success
    count(eval(action="failure")) AS failure
    count(eval(isnull(action) OR NOT in(action,"success","failure","pending","error"))) AS invalid_action
~~~

예상: `total=5`, 다섯 필드의 `*_filled=5`, `success=1`, `failure=4`, `invalid_action=0`. 개별 이벤트의 빈 문자열이나 의미가 잘못된 값도 다음 단계에서 확인한다.

#### 2단계: 실제 CIM 모델 제약과 유입 확인

현재 환경에서 Authentication 모델 검색이 어떤 SPL로 구성되는지 확인한다.

~~~spl
| datamodel Authentication Authentication search_string strict_fields=false
~~~

인덱스 조건·매크로, 태그 및 기타 제약을 검토한다. `datamodel`의 첫 번째 인자는 모델 이름, 두 번째 인자는 Dataset 이름이다. 표시 이름과 내부 이름이 다른 경우 Data models에서 실제 이름을 확인한다.

~~~spl
| datamodel Authentication Authentication flat strict_fields=false
| table _time sourcetype user src dest app action
~~~

`datamodel ... search`는 모델 계층을 반영한 필드 이름을 반환할 수 있다. `flat`은 필드명의 계층 접두사를 제거해 `user`, `src` 등으로 조회하기 쉽다. `strict_fields`의 기본값은 `true`이므로, 모델에서 정의된 필드를 폭넓게 확인하려면 `false`를 명시한다.

아래는 **예상 결과**이며 시간 순서대로 나열했다.

| sourcetype | user | src | dest | app | action |
| --- | --- | --- | --- | --- | --- |
| linux_auth | admin | 192.168.10.25 | auth-lnx-01 | ssh | success |
| windows_auth | lee_dev | 192.168.20.14 | win-dc-01 | win_security | failure |
| vpn_auth | kim_ops | 203.0.113.44 | vpn-gw-01 | vpn | failure |
| vpn_auth | guest | 198.51.100.77 | vpn-gw-01 | vpn | failure |
| linux_auth | admin | 192.168.10.25 | auth-lnx-01 | ssh | failure |

공식 CIM 대신 사용자 정의 모델을 만든 경우 `| datamodel Lab_Authentication AuthEvents flat strict_fields=false`로 별도 확인한다. 실제 CIM 검증과 혼동하지 않는다.

#### 3단계: 필드 채움률과 표준 값 검증

~~~spl
| datamodel Authentication Authentication flat strict_fields=false
| fieldsummary maxvals=100 user src dest app action
| table field count distinct_count is_exact values
~~~

`fieldsummary`는 필드별 존재 건수, 고유값 및 값 분포를 요약한다. `maxvals` 한도에 따라 모든 고유값이 표시되지 않을 수 있고, 완전히 누락된 필드의 행도 나오지 않을 수 있다. `count`만으로 값의 의미까지 확인할 수 없으므로 별도 검증식으로 모든 결과를 검사한다.

~~~spl
| datamodel Authentication Authentication flat strict_fields=false
| stats count AS total
    count(eval(isnull(user) OR len(trim(user))=0)) AS missing_user
    count(eval(isnull(src) OR len(trim(src))=0)) AS missing_src
    count(eval(isnull(dest) OR len(trim(dest))=0)) AS missing_dest
    count(eval(isnull(app) OR len(trim(app))=0)) AS missing_app
    count(eval(isnull(action) OR NOT in(action,"success","failure","pending","error"))) AS invalid_action
    count(eval(action="success")) AS success
    count(eval(action="failure")) AS failure
    count(eval(sourcetype="linux_system_lab")) AS non_auth
~~~

정상 동작의 예상 기준:

- 모델의 전체 이벤트 수는 5건이며, 원본 인증 검색의 5건과 일치한다. `non_auth=0`이어야 한다.
- `missing_user`, `missing_src`, `missing_dest`, `missing_app`, `invalid_action`은 모두 0이어야 한다. 모델의 기본값으로 빈 값이 대체될 수도 있으므로 1단계의 원본 쿼리 및 예상 결과 표를 함께 대조한다.
- `success=1`, `failure=4`가 예상된다. `unknown`이나 원본 결과값 `ok`·`denied` 등은 규격에 맞지 않는 값으로 남아 있지 않아야 한다.
- `src`는 요청 출발지, `dest`는 실제 인증 대상이어야 한다. 필드가 채워져 있어도 의미가 잘못되었거나 여러 값이 생성되면 매핑을 재검토한다.

위 기준은 실습의 다섯 주요 필드에 대한 판정 기준이며 모든 CIM 필드가 모든 실데이터에서 반드시 100% 채워져야 한다는 뜻은 아니다. 운영에서는 이용하는 Dataset의 필드 명세와 탐지 요구 사항에 따라 채움률 기준을 정한다.

---

## 6. 실무 주의사항 및 트러블슈팅 체크리스트

| 현상 | 점검 항목 |
| --- | --- |
| 원본 인증 로그가 검색되지 않음 | 인덱스, 시간 범위, Role 검색 권한, 수집 및 파싱 상태 |
| `tag=authentication` 검색 누락 | Event Type 조건과 Tag 매핑, 해당 App에서의 지식 객체 가시성 확인 |
| Tag 검색은 되지만 모델은 비어 있음 | `datamodel ... search_string`, 인덱스 allowlist·매크로, 모델 추가 Constraints 확인 |
| `dest`가 수집기 이름으로 출력 | `host`의 의미 확인 후 실제 대상 필드 추출·매핑 |
| `action`에 `unknown`이 남음 | 원본 상태값의 종류와 `EVAL-action` 조건 재검토 |
| 특정 App에서만 매핑이 실패 | 연관 `props`, `transforms`, Lookup, Event Type, Tag, 매크로, 모델의 공유 범위·읽기 권한 확인. 타 App에서 사용해야 하는 객체는 필요한 범위로 공유 |
| 모델에 나오지만 가속화 기반 패널에서 누락 | DMA 활성 상태, 요약 범위·진행 상태, 변경된 모델의 요약 호환 여부, `summariesonly` 옵션 및 패널 조건 |
| `btool check`는 통과하나 결과 오류 | 실제 적용 App·설정 출처·배포 및 리로드 상태와 모델 JSON 구조, SPL 검증 결과 확인 |

Data Model은 분석 대상을 조건과 필드로 정의하는 구조이고, CIM은 그 구조 위에서 이기종 로그의 의미를 통일하는 표준이다. 수집, 추출, 정규화, Lookup, Event Type·Tag, 모델 검증까지 연결하면 여러 장비의 인증 로그를 일관된 기준으로 분석할 수 있다. 다음 편에서는 이렇게 정제한 검색을 저장하고 주기적으로 실행해 보고서(Report)와 경보(Alert)로 연결하는 방법을 다룬다.

- **이전 편:** [Event Type과 Tag를 이용한 이벤트 분류](/posts/00-splunk-learning/ch05-5-6-eventtype-tag/)
- **다음 편:** Saved Search와 예약 검색 자동화: Report와 Alert (작성 예정)
- **관련 글:** [검색 시점 필드 처리와 Knowledge Object 적용 순서](/posts/00-splunk-learning/ch05-5-4-search-time-fields/) · Data Model Acceleration과 tstats 검색 최적화 (작성 예정)

---

## 참고 자료

- Splunk Enterprise 10.6 — [Design data models](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.6/build-a-data-model/design-data-models)
- Splunk Enterprise 10.6 — [Manage data models](https://help.splunk.com/en/splunk-enterprise/manage-knowledge-objects/knowledge-management-manual/10.6/build-a-data-model/manage-data-models)
- Splunk Enterprise 10.6 — [datamodels.conf](https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/datamodels.conf)
- Splunk Enterprise 10.6 — [datamodel](https://help.splunk.com/en/splunk-enterprise/search/spl-search-reference/10.6/search-commands/datamodel)
- Splunk Enterprise 10.6 — [fieldsummary](https://help.splunk.com/en/splunk-enterprise/spl-search-reference/10.6/search-commands/fieldsummary)
- Splunk CIM 6.2 — [Install the Splunk Common Information Model Add-on](https://help.splunk.com/en/splunk-enterprise/common-information-model/6.2/introduction/install-the-splunk-common-information-model-add-on)
- Splunk CIM 6.2 — [Set up the Splunk Common Information Model Add-on](https://help.splunk.com/en/splunk-cloud-platform/common-information-model/6.2/introduction/set-up-the-splunk-common-information-model-add-on)
- Splunk CIM 6.2 — [Use the CIM to normalize data at search time](https://help.splunk.com/en/data-management/common-information-model/6.2/using-the-common-information-model/use-the-cim-to-normalize-data-at-search-time)
- Splunk CIM 6.2 — [Authentication](https://help.splunk.com/en/data-management/common-information-model/6.2/data-models/authentication) · [Network Sessions](https://help.splunk.com/en/data-management/common-information-model/6.2/data-models/network-sessions) · [Email](https://help.splunk.com/en/data-management/common-information-model/6.2/data-models/email) · [Change](https://help.splunk.com/en/data-management/common-information-model/6.2/data-models/change)
- Splunk Enterprise Security 8.9 — [Configure data models for Splunk Enterprise Security](https://help.splunk.com/en/splunk-enterprise-security-8/install/8.9/installation/configure-data-models-for-splunk-enterprise-security)
