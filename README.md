# 모아 · 기프티콘 지갑

사진첩의 기프티콘 여러 장을 한 번에 등록하고 관리하는 반응형 웹앱입니다. 별도의 **horapha/gift-pocket** 저장소용 프로젝트이며 기존 `horapha/horapha.github.io` 블로그와 독립적입니다.

## 실행

Node.js와 Python 3가 있는 환경에서:

```sh
npm start
```

브라우저에서 http://127.0.0.1:4173 접속. 의존성 설치나 빌드 없이 `dist/`를 정적 호스팅할 수 있습니다. ES 모듈과 IndexedDB를 사용하므로 파일을 더블클릭하는 대신 HTTP 서버로 실행하세요.

```sh
npm test
```

## 기능

- 여러 이미지 선택 (한 번에 최대 30장, 각 20MB 이하), 중복 사진 감지
- Tesseract.js 한국어·영어 OCR, 브랜드/상품/유효기간/금액 추출
- 원본과 비교하며 수정 후 각 항목을 확인해야 일괄 저장 가능
- 브랜드 사전으로 카페, 음식점, 디저트, 편의점, 상품권, 문화생활, 기타 분류 및 수동 변경
- 한국 시간 자정 기준 D-day, 오늘 만료 및 7일 이내 만료 표시
- 미사용/사용 완료/만료 상태, 검색, 분류, 정렬, 정보 수정, 삭제
- 원본 사진 확대·축소 및 지원 브라우저에서 전체화면
- 원본 포함 JSON 백업/복원, 중복을 제외하고 병합
- 실제 데이터와 분리된 샘플 둘러보기

## 비용과 데이터

OCR은 오픈소스 Tesseract.js를 브라우저에서 실행합니다. 유료 API, 서버, 로그인, 데이터베이스 이용료가 없습니다. 최초 OCR 실행 시 jsDelivr에서 엔진 및 언어 데이터를 다운로드합니다. 웹폰트도 외부에서 내려받습니다. 사진과 OCR 텍스트를 외부 서버에 업로드하는 코드는 없습니다.

사진 원본과 정보는 **현재 브라우저의 IndexedDB**에 저장됩니다. 기기·브라우저·사이트 주소가 달라지면 자동 공유되지 않습니다. 브라우저 데이터 삭제, 시크릿 모드 종료, 저장 공간 정리로 데이터가 사라질 수 있으므로 백업하세요. 백업에는 실제 사용할 수 있는 기프티콘 사진이 포함되므로 공개 저장소에 넣지 마세요.

Tesseract OCR과 브랜드 사전은 완벽하지 않습니다. 복잡한 배경, 작은 글자, HEIC 등 브라우저에서 해석할 수 없는 사진은 자동 인식이 어려울 수 있습니다. HEIC가 열리지 않으면 JPEG/PNG로 변환한 사진을 선택하세요. 미인식 정보는 수동 입력 가능하며 날짜·상품·금액은 반드시 확인해야 합니다. 실제 기프티콘 사업자의 사용 여부와 연동되지 않아 사용 완료는 직접 표시합니다. 앱이 닫힌 동안 푸시 알림을 보내는 기능은 없습니다.

## 새 GitHub 저장소 배포

1. **horapha 계정으로 `gift-pocket`이라는 새 public 저장소**를 만듭니다. 기존 블로그 저장소를 사용하지 않습니다.
2. 이 폴더의 소스를 새 저장소 `main` 브랜치에 올립니다. `dist`만이 아니라 `.github/workflows/pages.yml`도 포함합니다.
3. GitHub 저장소 Settings → Pages → Build and deployment → Source를 **GitHub Actions**로 설정합니다.
4. Actions의 `Deploy gift-pocket to GitHub Pages` 워크플로를 실행하거나 `main`에 push합니다.
5. 배포 성공 시 주소는 `https://horapha.github.io/gift-pocket/`입니다. 계정 기본 Pages 도메인을 쓰지만 **저장소와 배포는 블로그와 별개**입니다. 계정의 사용자 사이트에 별도 도메인을 설정했다면 실제 주소는 GitHub Pages에 표시된 URL을 따릅니다.

GitHub Free는 공개 저장소에서 GitHub Pages를 지원합니다. 이용 한도가 있으며 상업적 SaaS 호스팅을 위한 서비스는 아닙니다. 개인 기프티콘 관리용 정적 앱으로 사용하세요.

공식 참고: [GitHub Pages 한도](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits), [Tesseract.js](https://github.com/naptha/tesseract.js).
