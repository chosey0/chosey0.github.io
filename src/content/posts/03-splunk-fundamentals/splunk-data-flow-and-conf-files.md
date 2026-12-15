---
title: "[Splunk] 기본 데이터 흐름(UF·HF·IDX·SH)과 핵심 .conf 설정 파일 관리 원리"
description: "Splunk Enterprise의 데이터 수집·전송·파싱·저장·검색 흐름과 핵심 설정 파일 5종, default/local 우선순위 및 btool 검증 방법을 정리한다."
category: 03-splunk-fundamentals
publishedAt: 2026-12-15
tags: [Splunk, SplunkArchitecture, Forwarder, Indexer, btool, conf]
---

## 개요

Splunk Enterprise를 구축하고 운영하기 위해서는 원본 로그가 수집되어 검색 결과로 표시되기까지의 **데이터 흐름**과, 각 단계의 동작을 제어하는 **설정 파일(`.conf`) 관리 원리**를 정확히 이해해야 한다.

---

## 1. Splunk 기본 데이터 흐름과 구성 요소

```text
원본 로그
   │
   ▼
Forwarder (UF / HF)   ── 데이터 수집 및 전달
   │
   ▼
Indexer (IDX)         ── 데이터 파싱·인덱싱·저장 및 검색 처리
   ▲  │
   │  ▼ (검색 요청 및 결과 반환)
Search Head (SH)      ── 사용자 질의 처리, 보고서·대시보드 시각화
```

- **Forwarder:** 로그가 발생하는 서버에서 데이터를 수집해 Indexer 또는 중간 Forwarder로 전송한다.
- **Indexer:** 전달받은 데이터를 인덱싱하여 저장하며, 필요하면 파싱을 수행한다. Search Head에서 들어온 분산 검색 요청도 처리한다.
- **Search Head:** 사용자의 검색 쿼리(SPL)를 받아 Indexer에 질의하고, 반환된 결과를 통합하여 표·차트·대시보드 형태로 제공한다.

위 그림은 대표적인 분산 구성이다. 중간 Heavy Forwarder가 필요한 경우에는 `UF → HF → IDX` 구조로 배치할 수도 있다.

### Universal Forwarder(UF) vs Heavy Forwarder(HF)

두 Forwarder의 주요 차이는 데이터 파싱 능력과 리소스 사용량이다.

| 구분 | Universal Forwarder (UF) | Heavy Forwarder (HF) |
| --- | --- | --- |
| **핵심 특징** | 일반적인 이벤트 파싱 기능이 제한된 경량 에이전트 | Splunk Enterprise 전체 패키지 기반 |
| **리소스 사용** | 낮음 (수집 대상 서버의 부담 최소화) | 상대적으로 높음 |
| **주요 역할** | 데이터 수집 및 전달 | 수집 + **파싱, 필터링, 라우팅, 민감정보 마스킹** |
| **주요 배치** | 로그가 발생하는 개별 운영 서버 | 전처리가 필요한 중간 수집(중계) 서버 |

일반 텍스트 로그는 UF에서 수집하고, 이후 최초로 데이터를 파싱하는 HF 또는 Indexer에서 이벤트 분리와 시간 추출 등의 처리를 수행한다. UF도 구조화된 데이터(CSV 등)의 입력 처리와 같은 일부 예외적인 파싱 기능을 지원한다.

HF에서 이미 파싱된 데이터가 Indexer로 전달되면 동일한 파싱 과정을 다시 수행하지 않는다. 따라서 인덱싱 전 처리 규칙을 설정할 때는 실제 데이터 흐름에서 파싱이 이루어지는 노드를 확인해야 한다.

---

## 2. 데이터 흐름순 핵심 `.conf` 파일 5종

Splunk의 많은 동작은 텍스트 기반 `.conf` 파일로 제어된다. 데이터가 **수집 → 전송 → 가공 → 저장**되는 대표적인 흐름에 맞춰 핵심 파일을 정리하면 다음과 같다.

| 설정 파일 | 핵심 역할 | 주로 설정하는 위치 |
| --- | --- | --- |
| **`inputs.conf`** | 어떤 로그 파일·포트에서 데이터를 수집(입력)할지 정의 | Forwarder / 수신 노드 |
| **`outputs.conf`** | 수집한 데이터를 어느 대상(IP:포트)으로 **전달**할지 정의 | Forwarder |
| **`props.conf`** | 이벤트 줄바꿈, 타임스탬프 추출, 필드 추출 등 **데이터 처리 규칙** 정의 | HF / Indexer / SH |
| **`transforms.conf`** | `props.conf` 등과 연계해 **정규표현식 기반 추출·마스킹·필터링·변환** 수행 | HF / Indexer / SH |
| **`indexes.conf`** | **인덱스 생성, 저장 경로, 데이터 보존 정책(용량·기간)** 설정 | Indexer |

이 순서는 파일의 역할을 이해하기 위한 분류다. 실제로는 각 노드에서 필요한 설정을 읽고, `props.conf`와 `transforms.conf`의 적용 위치와 시점은 설정 항목마다 달라진다.

예를 들어 이벤트 줄바꿈(`LINE_BREAKER`)과 인덱싱 전 필터링은 파싱 노드에서 처리한다. 검색 시점의 필드 추출(`EXTRACT-*`, `REPORT-*`)은 Search Head에 구성하며 분산 검색에서는 지식 번들을 통해 검색 피어에도 전달될 수 있다. 데이터가 들어갈 인덱스는 사전에 생성되어 있어야 한다.

---

## 3. 설정 파일 관리 원리: `default` vs `local`, 그리고 `btool`

### 3.1. default 대신 local을 수정하는 이유

1. **업그레이드 시 설정 보호:** Splunk 본체나 App을 업그레이드하면 제품 또는 App이 제공하는 `default` 디렉터리의 파일이 새 버전으로 교체될 수 있다. 운영 환경에서 변경한 설정은 일반적으로 `local`에 저장하여 업그레이드 이후에도 유지한다.
2. **설정 우선순위(병합):** 같은 App의 동일한 스탠자(Stanza)와 설정 항목이 `default`와 `local`에 모두 존재하면 `local`의 값이 우선한다. Splunk는 필요한 설정 항목을 병합하므로 기본 설정 파일 전체를 복사할 필요가 없다.

대표적인 설정 경로는 다음과 같다.

```text
$SPLUNK_HOME/etc/
├── system/
│   ├── default/
│   └── local/
└── apps/
    └── my_app/
        ├── default/
        └── local/
```

전역 설정과 App·사용자 범위 설정의 우선순위는 서로 다르다. 예를 들어 일반적인 독립 인스턴스의 전역 설정에서는 `system/local`이 App의 `local`보다 우선한다. 클러스터 환경에서는 배포된 설정의 추가 우선순위도 고려해야 한다.

### 3.2. btool로 최종 병합 설정 검증하기

실제 운영 환경에서는 설정이 `system`, 여러 `apps`, `default`, `local` 디렉터리에 분산되어 있어 최종 설정값을 눈으로 추적하기 어렵다.

설정을 변경했는데 의도대로 동작하지 않을 때는 `btool` 명령어로 **디스크에 저장된 최종 병합 설정값과 해당 설정의 출처 파일 경로**를 확인할 수 있다.

```bash
# inputs.conf의 병합 설정 및 출처 파일 경로 확인
/opt/splunk/bin/splunk btool inputs list --debug

# props.conf의 특정 sourcetype 설정 확인
/opt/splunk/bin/splunk btool props list example:access --debug
```

`btool`은 설정 충돌이나 잘못된 설정 배치 등을 조사할 때 유용하다. 다만 디스크의 설정을 기준으로 병합 결과를 보여주므로 실행 중인 프로세스에 실제로 반영되었는지까지 보장하지는 않는다. 해당 설정에 필요한 재시작 또는 다시 읽기 절차를 확인하고, 테스트 데이터 수집이나 검색으로 동작을 검증해야 한다.

## 참고 자료

- [Splunk Docs — Types of forwarders](https://help.splunk.com/?resourceId=Splunk_Forwarding_Typesofforwarders)
- [Splunk Docs — Configuration parameters and the data pipeline](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.6/administer-splunk-enterprise-with-configuration-files/configuration-parameters-and-the-data-pipeline)
- [Splunk Docs — Configuration file precedence](https://help.splunk.com/en/splunk-enterprise/administer/admin-manual/10.2/administer-splunk-enterprise-with-configuration-files/configuration-file-precedence)
- [Splunk Docs — Configuration file directories](https://help.splunk.com/?resourceId=Splunk_Admin_Configurationfiledirectories)
- [Splunk Docs — Use btool to troubleshoot configurations](https://help.splunk.com/en/splunk-enterprise/administer/troubleshoot/10.4/first-steps/use-btool-to-troubleshoot-configurations)
