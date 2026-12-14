// PIR 센서 + 네오픽셀 링 12구 (WS2812B)
// 회로: D2 <- PIR OUT / D6 -> 330옴 -> 링 DIN / 링 5V, PIR VCC -> 5V / 모두 GND 공통
// 동작: 전원을 켜면 꺼진 채로 시작 (POWER_START_ON = false). 사이트에서 Enter를 누르면 host.html이 "P 1"을 보내
//       기본 밝기(BRIGHT_BASE)로 서서히 켜지고, 홈으로 돌아가면 "P 0"으로 서서히 꺼짐
//       켜져 있는 동안: 움직임 감지 -> BRIGHT_BOOST까지 서서히 밝아짐
//                       움직임이 사라지고 HOLD_MS 지나면 기본 밝기로 서서히 복귀
//       꺼져 있는 동안은 움직임을 무시함
//       (사이트 없이 조명만 쓰려면 POWER_START_ON = true)
// 켜고 끄기: 시리얼로 "P 1"(켬) / "P 0"(끔) 한 줄. 시리얼 모니터에서 직접 입력해 시험해도 됨
// 색 바꾸기: 사이트에서 산을 고르면 host.html이 시리얼로 "C r g b" 한 줄(0~255)을 보냄
//            예) C 40 190 90  -> 링 색이 부드럽게(COLOR_FADE_MS) 그 색으로 바뀜. 밝기 동작은 그대로.
//            시리얼 모니터에서 직접 입력해 시험해도 됨 (줄 끝: 새 줄 또는 Both NL & CR)
// 시리얼 모니터(9600): PIR 값 변화, 상태 변화, STATUS_MS마다 state / pir / level 출력
//
// 필요한 라이브러리: Adafruit NeoPixel
//   Arduino IDE > 툴 > 라이브러리 관리 > "Adafruit NeoPixel" 검색 후 설치

#include <Adafruit_NeoPixel.h>

// ---------- 핀 / 링 ----------
const uint8_t PIN_PIR  = 2;    // PIR OUT
const uint8_t PIN_RING = 6;    // 330옴 -> 링 DIN
const uint8_t NUM_LEDS = 12;   // 링 LED 개수

// ---------- 색 (0~255) ----------
// 기본색 = 따뜻한 흰색 (산을 고르기 전, 그리고 전원을 켠 직후). 이후엔 시리얼 "C r g b" 로 바뀜
// 차가운 흰색을 원하면 255, 255, 255 / 더 노랗게 하려면 G, B를 낮추세요
const uint8_t COLOR_R = 255;
const uint8_t COLOR_G = 140;
const uint8_t COLOR_B = 40;
// 전류 보호: R+G+B 합이 이 값을 넘으면 비율을 유지한 채 줄임 (밝은 흰색 계열이 USB 전원 500mA를 넘지 않게)
// 기본색의 합이 435. 더 밝게 쓰려면 올리되 전원을 따로 연결할 것
const uint16_t COLOR_SUM_MAX = 450;
const unsigned long COLOR_FADE_MS = 1000;   // 색이 바뀌는 데 걸리는 시간

// ---------- 켜고 끄기 ----------
const bool POWER_START_ON = false;          // true: 전원을 넣으면 바로 켜짐 / false: 꺼진 채 시작, 사이트(P 1)가 켬

// ---------- 조절값 (느낌 보고 여기 숫자만 수정) ----------
const uint8_t BRIGHT_BASE  = 30;     // 기본 밝기 (0~255)
const uint8_t BRIGHT_BOOST = 250;    // 움직임 감지 시 밝기 (0~255)
// 전류 참고: 위 색 기준 12구 전체 약 410mA x (밝기/255)
//            200이면 약 320mA -> USB 전원(약 500mA)으로 안전. 255 넘게는 못 올림

const unsigned long FADE_UP_MS    = 1500;   // 밝아지는 시간
const unsigned long HOLD_MS       = 2000;   // 움직임이 사라진 뒤 유지하는 시간
const unsigned long FADE_DOWN_MS  = 1500;   // 기본 밝기로 돌아오는 시간
const unsigned long POWER_FADE_MS = 1000;   // 켜고 끌 때 페이드 시간
const unsigned long WARMUP_MS     = 30000;  // PIR 워밍업 동안은 센서 값 무시 (테스트 땐 5000으로 줄여도 됨)
const unsigned long STATUS_MS     = 500;    // 상태 출력 간격 (0이면 출력 안 함)

// ---------- 내부 변수 ----------
Adafruit_NeoPixel ring(NUM_LEDS, PIN_RING, NEO_GRB + NEO_KHZ800);

enum State { STARTING, IDLE, ACTIVE, RETURNING, OFF };
const char* STATE_NAMES[] = {"STARTING", "IDLE", "ACTIVE", "RETURNING", "OFF"};
State state = OFF;
State lastPrinted = STARTING;      // 첫 loop에서 "-> OFF"(또는 "-> STARTING")가 한 번 출력됨

// 색: 지금 보이는 색(cur*), 바뀌기 시작할 때의 색(from*), 목표(to*)
float curR = COLOR_R, curG = COLOR_G, curB = COLOR_B;
float fromR = COLOR_R, fromG = COLOR_G, fromB = COLOR_B;
float toR = COLOR_R, toG = COLOR_G, toB = COLOR_B;
unsigned long colStart = 0;
bool colorMoving = false;
char cmdBuf[24];                 // 시리얼로 들어오는 한 줄
uint8_t cmdLen = 0;

float level = 0;                 // 현재 밝기 (0~255)
float fromLevel = 0, toLevel = 0;
unsigned long tStart = 0, tDur = 1;
unsigned long lastMotion = 0;
int lastShown = -1;              // 링에 마지막으로 보낸 밝기 (같으면 다시 안 보냄)
int lastShownR = -1, lastShownG = -1, lastShownB = -1;   // 마지막으로 보낸 색

int lastPir = -1;                // 직전 PIR 값 (변화 출력용)
unsigned long pirRiseTime = 0;   // PIR이 1이 된 시각 (유지 시간 측정용)
unsigned long lastStatus = 0;    // 직전 상태 출력 시각
bool warmDoneShown = false;

// target까지 페이드 시작. fullMs = swing(전체 변화폭)을 이동하는 데 걸리는 시간
void startFade(float target, unsigned long fullMs, float swing) {
  fromLevel = level;
  toLevel = target;
  tStart = millis();
  float dist = fabs(target - level);
  if (swing < 1) swing = 1;
  tDur = (unsigned long)(fullMs * dist / swing);
  if (tDur < 1) tDur = 1;
}

// 밝기(0~255)를 링 전체에 적용. 색 비율은 그대로 두고 크기만 줄임
void showLevel(int lv) {
  int cr = (int)(curR + 0.5), cg = (int)(curG + 0.5), cb = (int)(curB + 0.5);
  if (lv == lastShown && cr == lastShownR && cg == lastShownG && cb == lastShownB) return;
  lastShown = lv; lastShownR = cr; lastShownG = cg; lastShownB = cb;
  uint8_t r = (uint16_t)cr * lv / 255;
  uint8_t g = (uint16_t)cg * lv / 255;
  uint8_t b = (uint16_t)cb * lv / 255;
  uint32_t c = ring.Color(r, g, b);
  for (uint8_t i = 0; i < NUM_LEDS; i++) ring.setPixelColor(i, c);
  ring.show();
}

// 목표 색으로 부드럽게 이동 시작 (합 제한 적용)
void setTargetColor(int r, int g, int b) {
  r = constrain(r, 0, 255); g = constrain(g, 0, 255); b = constrain(b, 0, 255);
  int sum = r + g + b;
  if (sum > COLOR_SUM_MAX) {
    r = r * COLOR_SUM_MAX / sum; g = g * COLOR_SUM_MAX / sum; b = b * COLOR_SUM_MAX / sum;
  }
  fromR = curR; fromG = curG; fromB = curB;
  toR = r; toG = g; toB = b;
  colStart = millis();
  colorMoving = true;
}

// 색 이동 한 걸음 (밝기와 같은 smoothstep)
void updateColor() {
  if (!colorMoving) return;
  unsigned long elapsed = millis() - colStart;
  float t = (elapsed >= COLOR_FADE_MS) ? 1.0 : (float)elapsed / (float)COLOR_FADE_MS;
  float s = t * t * (3.0 - 2.0 * t);
  curR = fromR + (toR - fromR) * s;
  curG = fromG + (toG - fromG) * s;
  curB = fromB + (toB - fromB) * s;
  if (t >= 1.0) colorMoving = false;
}

// 켜기: 꺼져 있을 때만. 기본 밝기까지 서서히 (STARTING -> IDLE)
void powerOn() {
  if (state != OFF) return;
  state = STARTING;
  startFade(BRIGHT_BASE, POWER_FADE_MS, BRIGHT_BASE);
}

// 끄기: 어느 상태에서든. 지금 밝기에서 0까지 서서히
void powerOff() {
  if (state == OFF) return;
  state = OFF;
  startFade(0, POWER_FADE_MS, BRIGHT_BASE);
}

// 시리얼에서 한 줄씩 읽어 "C r g b" 와 "P 1" / "P 0" 을 처리. 기다리지 않고 들어온 글자만 읽음
void readCommands() {
  while (Serial.available() > 0) {
    char ch = (char)Serial.read();
    if (ch == '\n' || ch == '\r') {
      if (cmdLen > 0) {
        cmdBuf[cmdLen] = 0;
        int r, g, b;
        if (cmdBuf[0] == 'C' && sscanf(cmdBuf + 1, "%d %d %d", &r, &g, &b) == 3) {
          setTargetColor(r, g, b);
          Serial.print("color ");
          Serial.print(r); Serial.print(' '); Serial.print(g); Serial.print(' '); Serial.println(b);
        }
        else if (cmdBuf[0] == 'P' && sscanf(cmdBuf + 1, "%d", &r) == 1) {
          if (r != 0) powerOn(); else powerOff();
          Serial.print("power ");
          Serial.println(r != 0 ? 1 : 0);
        }
        cmdLen = 0;
      }
    } else if (cmdLen < sizeof(cmdBuf) - 1) {
      cmdBuf[cmdLen++] = ch;
    } else {
      cmdLen = 0;                                // 너무 긴 줄은 버림
    }
  }
}

// 부드러운 가감속(smoothstep)으로 밝기 갱신
void updateLevel() {
  unsigned long elapsed = millis() - tStart;
  float t = (elapsed >= tDur) ? 1.0 : (float)elapsed / (float)tDur;
  float s = t * t * (3.0 - 2.0 * t);
  level = fromLevel + (toLevel - fromLevel) * s;
  showLevel((int)(level + 0.5));
}

bool fadeDone() {
  return (millis() - tStart) >= tDur;
}

void setup() {
  pinMode(PIN_PIR, INPUT);
  ring.begin();
  ring.clear();
  ring.show();
  Serial.begin(9600);
  Serial.println("start");
  if (POWER_START_ON) powerOn();   // 아니면 꺼진 채(state = OFF)로 시작
}

void loop() {
  unsigned long now = millis();
  readCommands();
  updateColor();

  int pirRaw = digitalRead(PIN_PIR);
  bool warmedUp = (now > WARMUP_MS);
  bool motion = warmedUp && (pirRaw == HIGH);

  // PIR 값이 바뀔 때만 출력 (0이 될 때는 1이 유지된 시간도 함께 출력)
  if (pirRaw != lastPir) {
    if (pirRaw == HIGH) pirRiseTime = now;
    Serial.print("PIR: ");
    Serial.print(pirRaw);
    if (pirRaw == LOW && lastPir == HIGH) {
      Serial.print("  (HIGH for ");
      Serial.print((now - pirRiseTime) / 1000.0, 1);
      Serial.print(" s)");
    }
    if (!warmedUp) Serial.print("  (warmup - ignored)");
    Serial.println();
    lastPir = pirRaw;
  }

  // 워밍업이 끝나는 순간 한 번 출력
  if (warmedUp && !warmDoneShown) {
    warmDoneShown = true;
    Serial.println("warmup done");
  }

  const float motionSwing = BRIGHT_BOOST - BRIGHT_BASE;

  switch (state) {
    case OFF:                                   // 꺼짐: 움직임 무시
      break;

    case STARTING:                              // 켠 직후 기본 밝기까지 페이드
      if (fadeDone()) state = IDLE;
      break;

    case IDLE:
      if (motion) {
        state = ACTIVE;
        lastMotion = now;
        startFade(BRIGHT_BOOST, FADE_UP_MS, motionSwing);
      }
      break;

    case ACTIVE:
      if (motion) {
        lastMotion = now;                       // 움직이는 동안 유지 시간 재시작
      } else if (now - lastMotion >= HOLD_MS) {
        state = RETURNING;
        startFade(BRIGHT_BASE, FADE_DOWN_MS, motionSwing);
      }
      break;

    case RETURNING:
      if (motion) {                             // 복귀 중에 다시 움직이면 현재 밝기에서 다시 올라감
        state = ACTIVE;
        lastMotion = now;
        startFade(BRIGHT_BOOST, FADE_UP_MS, motionSwing);
      } else if (fadeDone()) {
        state = IDLE;
      }
      break;
  }

  updateLevel();

  // 상태가 바뀔 때만 출력
  if (state != lastPrinted) {
    lastPrinted = state;
    Serial.print("-> ");
    Serial.println(STATE_NAMES[state]);
  }

  // 일정 간격으로 현재 상태, PIR 값, 실제 밝기(0~255) 출력
  if (STATUS_MS > 0 && (now - lastStatus) >= STATUS_MS) {
    lastStatus = now;
    Serial.print("state=");
    Serial.print(STATE_NAMES[state]);
    Serial.print("  pir=");
    Serial.print(pirRaw);
    Serial.print("  level=");
    Serial.println((int)(level + 0.5));
  }

  delay(10);
}
