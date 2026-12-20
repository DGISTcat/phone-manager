# 폰매니저 백엔드 설치 (Google Apps Script)

데이터는 내 구글 드라이브의 시트 한 개에만 저장돼요. 서버 비용은 없어요.

## 1. 시트 만들기
1. 구글 드라이브 → 새로 만들기 → Google 스프레드시트. 이름은 `폰매니저 데이터`로 해요.
2. 파일 → 설정 → **시간대를 `(GMT+09:00) 서울`로** 바꿔요. 이렇게 해야 날짜가 밀리지 않아요.

## 2. 스크립트 붙이기
1. 시트 메뉴 → 확장 프로그램 → Apps Script를 열어요.
2. `Code.gs`의 내용을 모두 지우고, 이 폴더의 `Code.gs`를 통째로 붙여 넣은 뒤 저장해요.
3. 위쪽 함수 선택에서 `setup` → 실행해요. 권한 요청이 나오면 내 계정으로 허용해요.
4. 아래 실행 로그에 `API 토큰: ...`이 나와요. 이 값은 **비밀번호처럼** 다뤄요(단축어와 웹앱에만 넣어요).

## 3. 웹앱으로 배포
1. 오른쪽 위 배포 → 새 배포 → 유형은 **웹 앱**으로 골라요.
2. 실행 사용자: **나**, 액세스 권한: **모든 사용자**로 둬요. 주소를 아는 사람은 호출할 수 있지만, 토큰이 없으면 거절돼요.
3. 배포 후 나오는 `https://script.google.com/macros/s/.../exec` 주소를 복사해요.

> 나중에 `Code.gs`를 고치면 배포 → 배포 관리 → 연필 → 버전을 "새 버전"으로 바꿔야 반영돼요.
> 토큰이 새어 나갔다면 `rotateToken`을 실행하고 단축어·웹앱의 토큰을 바꿔요.

## 4. 연결 확인 (PowerShell)
```powershell
$u = "여기에_exec_주소"; $t = "여기에_토큰"
Invoke-RestMethod -Method Post -Uri $u -ContentType "text/plain" -Body (@{token=$t; action="ping"} | ConvertTo-Json)
Invoke-RestMethod -Method Post -Uri $u -ContentType "text/plain" -Body (@{token=$t; action="logUsage"; app="테스트"; event="open"} | ConvertTo-Json)
```
`ok: True`가 나오고 `usage_events` 시트에 줄이 생기면 끝이에요. (테스트 줄은 지워도 돼요.)

## API 요약
모두 `POST`이고 본문은 `{"token": "...", "action": "...", ...}` 형식이에요. 브라우저 CORS 문제를 피하려고 `Content-Type: text/plain`으로 보내요.

| action | 입력 | 돌려주는 값 |
|---|---|---|
| ping | – | now |
| logUsage | app, event(open/close), ts? | 오늘 opens·minutes·goal·message |
| logUsageBatch | events[] | added |
| todayStats | app | logUsage와 같음 |
| importTransactions | rows[{date, merchant, amount, card, category, memo}], source | added, skipped(중복) |
| updateTransactions | updates[{id, category?, memo?}] | changed |
| deleteTransactions | ids[] | deleted |
| saveRules | rules[{keyword, category, remove?}] | count |
| saveSettings | settings{key: value} | settings |
| getData | from? | usage, transactions, rules, settings |

금액은 결제는 양수, 취소·환불은 음수로 저장해요. 중복은 날짜·가맹점·금액·카드로 구분해요.
