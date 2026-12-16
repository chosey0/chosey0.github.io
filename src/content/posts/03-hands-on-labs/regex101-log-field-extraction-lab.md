---
title: "[Regex] Regex101 로그 필드 추출 실습 13제"
description: "Regex101(PCRE2)에서 애플리케이션 로그 8문항과 방화벽·서버 변형 로그 5문항을 풀이하고 최초 작성 패턴의 오류와 이름 있는 캡처 그룹을 활용한 교정 과정을 정리한 실습 기록입니다."
category: 03-hands-on-labs
publishedAt: "2026-12-15T07:34:20Z"
tags: [Regex, 정규표현식, PCRE, Regex101, Splunk, Hands-on]
---

## 개요

Splunk의 `props.conf`, `transforms.conf`, `rex`에서 로그 필드를 정확히 추출하기 위해 Regex101에서 실전 로그 기반 정규표현식 13문항(기본 8문항 + 변형 5문항)을 풀이했다.

[Regex101](https://regex101.com/)에서 다음과 같이 설정했다.

- **Flavor:** PCRE2 (PHP)
- **Flags:** `g` (전체 검색), `m` (각 줄의 시작·끝에 `^`, `$` 적용)
- `s`(dotall)는 끈다.

Splunk Enterprise의 정규표현식은 PCRE 계열 문법을 사용한다. Regex101의 PCRE2에서 검증하더라도 Splunk 제품과 버전, 적용 위치에 따라 실제 동작을 확인해야 한다.

모든 로그는 실습용 가상 데이터다. 공개용으로 IP는 문서용 주소 대역과 루프백 주소로 구성했다. 아래 1차 패턴은 학습 당시 작성한 형태이며, 교정 패턴은 해당 샘플의 경계와 줄바꿈 조건을 보완한 공개용 예제다.

---

## Part 1. 애플리케이션 로그 필드 추출 (8문항)

### 테스트 로그 (6줄)

```text
2026-12-15 13:10:01 INFO [auth-service] src_ip=192.0.2.25 user="admin" status=200 time=12.5ms path=/api/v1/login msg="login ok"
2026-12-15 13:10:05 WARN [web_api] src_ip=198.51.100.102 user="" status=401 time=45ms path=/api/v1/users?id=10 msg="missing user"
2026-12-15 13:10:12 ERROR [db.pool] src_ip=203.0.113.8 user="splunk_svc" status=503 time=3005.12ms path=/internal/health msg="connection timeout (retry=3)"
2026-12-15 13:10:18 INFO [web_api] src_ip=192.0.2.30 user="guest-01" status=200 time=8ms path=/index.html msg="page loaded"
2026-12-15 13:10:25 ERROR [auth-service] src_ip=203.0.113.44 user="root" status=403 time=15.0ms path=/admin/config.conf msg="access denied!"
2026-12-15 13:10:30 WARN [scheduler] src_ip=127.0.0.1 user="system" status=429 time=120.75ms path=/api/v2/jobs msg="rate limit exceeded"
```

### 1. WARN 또는 ERROR 매칭 (4건)

<details class="lab-answer">
<summary>정답 및 해설</summary>

**1차 작성:**

```text
(WARN|ERROR)\b
```

**교정 / 권장 패턴:**

```text
\b(WARN|ERROR)\b
```

**핵심 피드백:** 앞쪽 단어 경계가 없으면 PREWARN도 매칭될 수 있다.

</details>

### 2. IPv4 주소를 src_ip로 추출 (6건)

<details class="lab-answer">
<summary>정답 및 해설</summary>

**1차 작성:**

```text
(?<src_ip>\d{1,3}\.\d+)
```

**교정 / 권장 패턴:**

```text
\bsrc_ip=(?<src_ip>(?:\d{1,3}\.){3}\d{1,3})(?=[ \t]|\r?$)
```

**핵심 피드백:** 두 옥텟만 추출하고 소수에도 매칭된다. 키와 네 옥텟, 끝 경계를 지정한다.

</details>

### 3. 4xx/5xx 상태 코드를 err_status로 추출 (4건)

<details class="lab-answer">
<summary>정답 및 해설</summary>

**1차 작성:**

```text
status=(?<err_status>4\d+|5\d+)
```

**교정 / 권장 패턴:**

```text
\bstatus=(?<err_status>[45]\d{2})(?=[ \t]|\r?$)
```

**핵심 피드백:** 샘플에서는 통과했지만 HTTP 상태 코드는 세 자리로 고정한다.

</details>

### 4. user 내부를 username으로 추출 (빈 값 포함 6건)

<details class="lab-answer">
<summary>정답 및 해설</summary>

**1차 작성:**

```text
user="(?<username>\S+|)"
```

**교정 / 권장 패턴:**

```text
\buser="(?<username>[^"\r\n]*)"
```

**핵심 피드백:** 공백과 인접 따옴표 처리에 취약하다. 닫는 따옴표와 줄바꿈을 제외한다.

</details>

### 5. 대괄호 내부를 module로 추출 (6건)

<details class="lab-answer">
<summary>정답 및 해설</summary>

**1차 작성:**

```text
\[(?<module>\S+)\]
```

**교정 / 권장 패턴:**

```text
\[(?<module>[^\]\r\n]+)\]
```

**핵심 피드백:** 붙어 있는 대괄호에서 탐욕적 매칭이 발생할 수 있다.

</details>

### 6. time의 정수·소수를 resp_time으로 추출 (6건)

<details class="lab-answer">
<summary>정답 및 해설</summary>

**1차 작성:**

```text
time=(?<resp_time>\d+\.?\d+)
```

**교정 / 권장 패턴:**

```text
\btime=(?<resp_time>\d+(?:\.\d+)?)ms(?=[ \t]|\r?$)
```

**핵심 피드백:** 두 숫자 그룹이 필수라 8ms처럼 한 자리 정수가 누락된다.

</details>

### 7. path 뒤 URL 경로를 uri로 추출 (6건)

<details class="lab-answer">
<summary>정답 및 해설</summary>

**1차 작성:**

```text
path=(?<uri>\S+)
```

**교정 / 권장 패턴:**

```text
\bpath=(?<uri>\S+)
```

**핵심 피드백:** 샘플에서 정답. 쿼리스트링까지 추출한다.

</details>

### 8. level, src_ip, msg 동시 추출 (6건)

<details class="lab-answer">
<summary>정답 및 해설</summary>

**1차 작성:**

미작성

**교정 / 권장 패턴:**

**8번 복합 추출 최종 패턴**

```text
\b(?<level>INFO|WARN|ERROR)\b[^\r\n]*?\bsrc_ip=(?<src_ip>(?:\d{1,3}\.){3}\d{1,3})(?=[ \t])[^\r\n]*?\bmsg="(?<msg>[^"\r\n]*)"
```

`.*?`는 최소 매칭으로 중간 필드를 건너뛴다. 여기서는 CR과 LF를 넘지 않도록 `[^\r\n]*?`를 사용했다.

| level | src_ip | msg |
| --- | --- | --- |
| INFO | 192.0.2.25 | login ok |
| WARN | 198.51.100.102 | missing user |
| ERROR | 203.0.113.8 | connection timeout (retry=3) |
| INFO | 192.0.2.30 | page loaded |
| ERROR | 203.0.113.44 | access denied! |
| WARN | 127.0.0.1 | rate limit exceeded |


**핵심 피드백:** 개별 패턴을 최소 매칭으로 연결한다.

</details>


---

## Part 2. 방화벽·서버 변형 로그 함정 복습 (5문항)

Part 1에서 틀린 단어 경계, 대괄호, IPv4 형태, 빈 값과 인접 필드, 정수·소수 및 복합 추출을 변형 로그로 다시 검증했다. 요구사항에 맞는 패턴을 먼저 작성한 뒤 각 문항의 정답 토글에서 풀이를 비교한다.

### 테스트 로그 (5줄)

```text
2026-12-15T14:15:02Z [prod][fw-01] ALLOW src=198.51.100.40 dst=192.0.2.5 port=443 latency=4ms user="alice",role="ops" note="ok"
2026-12-15T14:15:08Z [prod][fw-02] DENY src=203.0.113.1 dst=192.0.2.5 port=22 latency=12.5ms user="",role="guest" note="blocked by policy"
2026-12-15T14:15:15Z [stage][web-01] DROP src=203.0.113.9 dst=198.51.100.12 port=8080 latency=0.85ms user="john doe",role="dev" note="invalid token (code=401)"
2026-12-15T14:15:22Z [prod][fw-01] ALLOW src=198.51.100.23 dst=192.0.2.10 port=80 latency=150ms user="bob_k",role="user" note=""
2026-12-15T14:15:30Z [dev][db-01] DENY src=127.0.0.1 dst=127.0.0.1 port=5432 latency=9ms user="svc-splunk",role="admin" note="PREALLOW check failed"
```

### 1. ALLOW 또는 DENY를 action으로 추출 (4건)

<details class="lab-answer">
<summary>정답 및 해설</summary>

**작성 패턴 (정답):**

```text
\b(?<action>ALLOW|DENY)\b
```

`PREALLOW`는 단어 내부이므로 매칭되지 않는다. `action`은 `ALLOW`, `DENY`, `ALLOW`, `DENY` 순서로 추출된다. 메시지에 독립된 ALLOW나 DENY가 들어오는 다른 로그에서는 액션의 위치도 지정해야 한다.

</details>


### 2. 붙어 있는 [env][host] 동시 추출 (5건)

<details class="lab-answer">
<summary>정답 및 해설</summary>

**1차 작성:**

```text
(?:\[(?<env>\w+)\]\[(?<host>\S+)\])
```

**교정:**

```text
\[(?<env>[^\]\r\n]+)\]\[(?<host>[^\]\r\n]+)\]
```

현재 샘플에는 대괄호가 두 개여서 첫 패턴도 매칭되지만, `[prod][fw-01][v2]`처럼 대괄호가 세 개 이어지면 `\S+`가 너무 많은 값을 가져올 수 있다. 닫는 대괄호와 줄바꿈을 제외하고 불필요한 외곽 비캡처 그룹을 제거했다.

</details>


### 3. dst 뒤 목적지 IPv4 주소를 dst_ip로 추출 (5건)

<details class="lab-answer">
<summary>정답 및 해설</summary>

**1차 작성:**

```text
dst=(?<dst_ip>(?:\b\d+\.){3}\d+)
```

**교정:**

```text
\bdst=(?<dst_ip>(?:\d{1,3}\.){3}\d{1,3})(?=[ \t]|\r?$)
```

각 옥텟을 1~3자리로 제한하고 키와 값의 끝 경계를 지정한다. 이 패턴은 IPv4의 형태를 추출하는 용도다. 0~255의 실제 범위까지 검증하지는 않는다.

</details>


### 4. user 내부를 username으로 추출 (5건)

<details class="lab-answer">
<summary>정답 및 해설</summary>

**1차 작성:**

```text
user="(?<username>[^"]*\w+|)"
```

**교정:**

```text
\buser="(?<username>[^"\r\n]*)"
```

`*`는 빈 값도 허용하므로 `\w+|`가 필요 없다. 값이 특수문자로 끝나도 추출하며, 닫는 따옴표가 없을 때 다음 줄을 침범하지 않도록 했다. 결과는 `alice`, 빈 문자열, `john doe`, `bob_k`, `svc-splunk`다.

</details>


### 5. src_ip, latency, note 동시 추출 (5건)

<details class="lab-answer">
<summary>정답 및 해설</summary>

**1차 작성 (오답):**

```text
src=(?<src_ip>(?:\d+\.){3}\d+).*?latency=(?<latency>\S+\d+).*?note="(?<note>[^"]*)"
```

`.*?` 연결과 note의 빈 값 처리는 가능했지만, `\S+\d+`가 최소 두 문자를 요구하기 때문에 `4ms`와 `9ms`의 한 자리 숫자를 놓친다. 현재 샘플에서는 세 건만 매칭된다.

**최종 교정:**

```text
\bsrc=(?<src_ip>(?:\d{1,3}\.){3}\d{1,3})(?=[ \t])[^\r\n]*?\blatency=(?<latency>\d+(?:\.\d+)?)ms(?=[ \t])[^\r\n]*?\bnote="(?<note>[^"\r\n]*)"
```

숫자 부분을 `\d+(?:\.\d+)?`로 작성하고 `ms`를 캡처 밖에 둔다. 중간 필드를 건너뛸 때는 줄바꿈을 제외한다. 필드 순서는 src → latency → note로 고정되어 있다고 가정한다.

| src_ip | latency | note |
| --- | --- | --- |
| 198.51.100.40 | 4 | ok |
| 203.0.113.1 | 12.5 | blocked by policy |
| 203.0.113.9 | 0.85 | invalid token (code=401) |
| 198.51.100.23 | 150 | (빈 문자열) |
| 127.0.0.1 | 9 | PREALLOW check failed |

</details>


---

## 실습 마무리 메모

<details class="lab-answer">
<summary>실습에서 배운 점</summary>

- Part 1에서 작성하지 못했던 복합 추출을 Part 2에서는 직접 조립할 수 있게 되었다.
- 정수와 소수를 함께 추출할 때 한 자리 정수를 놓치는 실수가 두 번 연속 나왔다. 앞으로 음수가 아닌 일반 정수·소수의 추출은 `\d+(?:\.\d+)?`를 기본으로 사용하고, 필드의 단위와 경계에 맞춰 보완해야겠다.

</details>


## 관련 글 및 참고 자료

- [\[Regex\] 로그 필드 추출을 위한 정규표현식 기초](/posts/01-it-fundamentals/regex-log-field-extraction-pitfalls/)
- [Regex101](https://regex101.com/)
- [PCRE2 Pattern Specification](https://www.pcre.org/current/doc/html/pcre2pattern.html)
