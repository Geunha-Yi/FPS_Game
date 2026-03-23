# 배틀로얄 FPS (웹)

Three.js 기반 1인칭 슈팅 클라이언트와 Socket.io 멀티플레이어 서버로 구성된 배틀로얄 모드입니다. 안전지대(존)가 줄어들고, 밖에 있으면 지속 피해를 받으며, 마지막까지 살아남은 플레이어가 승리합니다.

## 구성

- `client/`: Vite + TypeScript + Three.js
- `server/`: Express + Socket.io (권위 있는 이동·사격 판정)

## 로컬 실행

터미널 두 개를 쓰거나, 루트에서 한 번에 실행할 수 있습니다.

```bash
npm install
npm run dev
```

- 게임 클라이언트: http://127.0.0.1:5173 (Vite가 `/socket.io`를 서버로 프록시)
- API/소켓 서버: http://127.0.0.1:3000

프로덕션 빌드:

```bash
npm run build
node server/dist/index.js
```

클라이언트를 다른 호스트에서 서빙할 경우 `client` 빌드 시 `VITE_SERVER_URL`에 WebSocket이 붙을 서버 베이스 URL을 지정하세요.

## GitHub Actions

`.github/workflows/ci.yml`에서 `npm ci`, `npm run lint`, `npm run build`를 실행하고, 빌드된 `client/dist`를 아티팩트로 저장합니다.

## 조작

- WASD: 이동
- Shift: 스프린트
- Space: 점프
- 마우스: 시점 (화면 클릭 후 포인터 잠금)
- 좌클릭: 사격
