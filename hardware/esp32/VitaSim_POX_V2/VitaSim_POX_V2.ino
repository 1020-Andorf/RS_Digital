#include <BLEDevice.h>
#include <BLEUtils.h>
#include <BLEServer.h>
#if defined(CONFIG_BLUEDROID_ENABLED) && CONFIG_BLUEDROID_ENABLED
#include <BLE2902.h>
#endif
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ST7789.h>
#include <math.h>
#define VITASIM_DEBUG 0

// Experimentelle V2-Firmware: V1 bleibt kompatibel; V2 quittiert nach Zeichnen.
// Gleiches BLE-Protokoll und Displaylayout wie im vorhandenen Sketch.
#define DEVICE_NAME "VITASIM-POX01"
#define SERVICE_UUID        "7e570001-7a6d-4e66-9c8a-564954415349"
#define CHARACTERISTIC_UUID "7e570002-7a6d-4e66-9c8a-564954415349"
#define ACK_UUID "7e570003-7a6d-4e66-9c8a-564954415349"
BLECharacteristic *ackCharacteristic = nullptr;

#define TFT_CS 10
#define TFT_DC 4
#define TFT_RST 3
#define TFT_MOSI 7
#define TFT_SCLK 6
Adafruit_ST7789 tft = Adafruit_ST7789(&SPI, TFT_CS, TFT_DC, TFT_RST);

#define COL_BG ST77XX_BLACK
#define COL_LABEL 0xD680
#define COL_VALUE 0x4DFF
#define COL_WAVE 0x4DFF
#define COL_GREEN 0x07E0
#define COL_DIM 0x4208

// Eine einzige BLE-Nachricht wird atomar als zusammengehöriges Wertepaar übergeben.
portMUX_TYPE dataMux = portMUX_INITIALIZER_UNLOCKED;
volatile bool bleConnected = false;
volatile bool pendingData = false;
volatile int pendingSpo2 = -1;
volatile int pendingPulse = -1;
volatile uint32_t pendingReceivedUs = 0;
volatile uint32_t receivedCount = 0;
volatile uint32_t invalidCount = 0;
volatile bool pendingV2 = false;
volatile uint32_t pendingSequence = 0;
volatile uint32_t connectionEpoch = 0;
volatile uint32_t pendingEpoch = 0;

int currentSpo2 = -1;
int currentPulse = -1;
int lastSpo2 = -999;
int lastPulse = -999;
bool lastConnection = false;

const int WAVE_X = 6;
const int WAVE_Y = 83;
const int WAVE_W = 228;
const int WAVE_H = 35;
int waveX = 0;
int lastWaveY = WAVE_Y + WAVE_H - 4;
unsigned long lastWaveMs = 0;
unsigned long beatStartMs = 0;

int parseValue(const String &s) {
  if (s == "NA") return -1;
  int v = s.toInt();
  return v > 0 ? v : -1;
}

float plethShape(float p) {
  float mainPeak = exp(-pow((p - 0.16f) / 0.060f, 2.0f));
  float shoulder = 0.36f * exp(-pow((p - 0.42f) / 0.100f, 2.0f));
  float tail = 0.12f * exp(-pow((p - 0.67f) / 0.160f, 2.0f));
  float v = mainPeak + shoulder + tail;
  if (v > 1.0f) v = 1.0f;
  if (v < 0.0f) v = 0.0f;
  return v;
}

void drawStaticLayout() {
  tft.fillScreen(COL_BG);
  tft.setTextWrap(false);
  tft.setTextColor(COL_LABEL, COL_BG);
  tft.setTextSize(2);
  tft.setCursor(12, 5);
  tft.print("SpO2");
  tft.setTextSize(1);
  tft.print("%");
  tft.setTextSize(2);
  tft.setCursor(145, 5);
  tft.print("PR");
  tft.setTextSize(1);
  tft.print("bpm");
  tft.drawFastHLine(WAVE_X, WAVE_Y + WAVE_H - 3, WAVE_W, COL_DIM);
}

void drawSpo2(int v) {
  tft.fillRect(6, 24, 112, 53, COL_BG);
  tft.setTextColor(COL_VALUE, COL_BG);
  tft.setTextSize(6);
  tft.setCursor(8, 25);
  if (v < 0) tft.print("--"); else tft.print(v);
}

void drawPulse(int v) {
  tft.fillRect(132, 25, 105, 52, COL_BG);
  tft.setTextColor(COL_VALUE, COL_BG);
  tft.setTextSize(5);
  tft.setCursor(v >= 100 ? 132 : 148, 31);
  if (v < 0) tft.print("--"); else tft.print(v);
}

void drawStatus() {
  tft.fillRect(6, 120, 228, 14, COL_BG);
  tft.setTextSize(1);
  tft.setCursor(8, 124);
  if (bleConnected) {
    tft.setTextColor(COL_GREEN, COL_BG);
    tft.print("VitaSim  BLE");
  } else {
    tft.setTextColor(COL_LABEL, COL_BG);
    tft.print("Warte auf VitaSim...");
  }
}

void resetWave() {
  tft.fillRect(WAVE_X, WAVE_Y, WAVE_W, WAVE_H, COL_BG);
  tft.drawFastHLine(WAVE_X, WAVE_Y + WAVE_H - 3, WAVE_W, COL_DIM);
  waveX = 0;
  lastWaveY = WAVE_Y + WAVE_H - 4;
  beatStartMs = millis();
}

void drawPlethStep() {
  unsigned long now = millis();
  if (now - lastWaveMs < 18) return;
  lastWaveMs = now;
  int x = WAVE_X + waveX;
  int eraseX = x + 2;
  if (eraseX >= WAVE_X + WAVE_W) eraseX -= WAVE_W;
  tft.drawFastVLine(eraseX, WAVE_Y, WAVE_H, COL_BG);
  int eraseX2 = eraseX + 1;
  if (eraseX2 >= WAVE_X + WAVE_W) eraseX2 -= WAVE_W;
  tft.drawFastVLine(eraseX2, WAVE_Y, WAVE_H, COL_BG);
  int y = WAVE_Y + WAVE_H - 4;
  if (bleConnected && currentPulse > 0) {
    float beatMs = 60000.0f / (float)currentPulse;
    float phase = fmod((float)(now - beatStartMs), beatMs) / beatMs;
    float amp = plethShape(phase);
    y = (WAVE_Y + WAVE_H - 4) - (int)(amp * (WAVE_H - 8));
  }
  if (waveX == 0) lastWaveY = y;
  else tft.drawLine(x - 1, lastWaveY, x, y, COL_WAVE);
  lastWaveY = y;
  if (++waveX >= WAVE_W) waveX = 0;
}

bool hexField(const String &value, int offset, int width, uint32_t &out) {
  out = 0;
  for (int i = 0; i < width; ++i) {
    char c = value[offset + i];
    unsigned digit;
    if (c >= '0' && c <= '9') digit = c - '0';
    else if (c >= 'A' && c <= 'F') digit = c - 'A' + 10;
    else return false;
    out = (out << 4) | digit;
  }
  return true;
}

class VitaSimCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *characteristic) override {
    // Keine seriellen Ausgaben oder Displaybefehle im BLE-Callback.
    String value = characteristic->getValue();
    if (value.length() == 0) return;
    // 16 ASCII bytes: V2 + 8 hex sequence + 2 hex SpO2 + 4 hex pulse.
    // FFFF / FF encode NA; legacy text frames continue to work unchanged.
    if (value.startsWith("V2")) {
      uint32_t seq, s, p;
      if (value.length() != 16 || !hexField(value, 2, 8, seq) ||
          !hexField(value, 10, 2, s) || !hexField(value, 12, 4, p)) {
        portENTER_CRITICAL(&dataMux);
        invalidCount++;
        portEXIT_CRITICAL(&dataMux);
        return;
      }
      uint32_t receivedUs = micros();
      portENTER_CRITICAL(&dataMux);
      pendingSpo2 = s == 255 || s == 0 ? -1 : (int)s;
      pendingPulse = p == 65535 || p == 0 ? -1 : (int)p;
      pendingSequence = seq;
      pendingV2 = true;
      pendingEpoch = connectionEpoch;
      pendingReceivedUs = receivedUs;
      pendingData = true;
      receivedCount++;
      portEXIT_CRITICAL(&dataMux);
      return;
    }
    int p1 = value.indexOf('|');
    int p2 = value.indexOf('|', p1 + 1);
    int p3 = value.indexOf('|', p2 + 1);
    int p4 = value.indexOf('|', p3 + 1);
    if (p1 < 0 || p2 < 0 || p3 < 0 || p4 < 0 ||
        value.substring(0, p1) != "V1" ||
        value.substring(p1 + 1, p2) != "POX") {
      portENTER_CRITICAL(&dataMux);
      invalidCount++;
      portEXIT_CRITICAL(&dataMux);
      return;
    }
    int s = parseValue(value.substring(p2 + 1, p3));
    int p = parseValue(value.substring(p3 + 1, p4));
    uint32_t receivedUs = micros();
    portENTER_CRITICAL(&dataMux);
    pendingSpo2 = s;
    pendingPulse = p;
    pendingV2 = false;
    pendingReceivedUs = receivedUs;
    pendingData = true;
    receivedCount++;
    portEXIT_CRITICAL(&dataMux);
  }
};

class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer *server) override {
    portENTER_CRITICAL(&dataMux);
    connectionEpoch++;
    bleConnected = true;
    portEXIT_CRITICAL(&dataMux);
    // Diagnoseausgabe erfolgt bewusst nicht im Callback.
  }
  void onDisconnect(BLEServer *server) override {
    portENTER_CRITICAL(&dataMux);
    bleConnected = false;
    connectionEpoch++;
    pendingV2 = false;
    pendingSpo2 = -1;
    pendingPulse = -1;
    pendingReceivedUs = micros();
    pendingData = true;
    portEXIT_CRITICAL(&dataMux);
    BLEDevice::startAdvertising();
  }
};

void setup() {
  Serial.begin(115200);
  delay(500);
  SPI.begin(TFT_SCLK, -1, TFT_MOSI, TFT_CS);
  tft.init(135, 240);
  tft.setRotation(1);
  drawStaticLayout();
  drawSpo2(-1);
  drawPulse(-1);
  drawStatus();
  resetWave();
  BLEDevice::init(DEVICE_NAME);
  BLEServer *server = BLEDevice::createServer();
  server->setCallbacks(new ServerCallbacks());
  BLEService *service = server->createService(SERVICE_UUID);
  BLECharacteristic *characteristic = service->createCharacteristic(
    CHARACTERISTIC_UUID,
    BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR
  );
  characteristic->setCallbacks(new VitaSimCallbacks());
  ackCharacteristic = service->createCharacteristic(ACK_UUID, BLECharacteristic::PROPERTY_NOTIFY);
#if defined(CONFIG_BLUEDROID_ENABLED) && CONFIG_BLUEDROID_ENABLED
  ackCharacteristic->addDescriptor(new BLE2902());
#endif
  service->start();
  BLEAdvertising *advertising = BLEDevice::getAdvertising();
  advertising->addServiceUUID(SERVICE_UUID);
  advertising->setScanResponse(true);
  BLEDevice::startAdvertising();
  Serial.println("VitaSim POX V2 bereit (V1 + Anzeige-ACK)");
  // Empfangsdiagnose per optionalem VITASIM_DEBUG aktivierbar.
}

void loop() {
  bool hasData = false, acknowledge = false;
  uint32_t seq = 0, epoch = 0;
  int s = -1, p = -1;
  uint32_t rxUs = 0, count = 0, invalid = 0;
  portENTER_CRITICAL(&dataMux);
  if (pendingData) {
    hasData = true;
    s = pendingSpo2;
    p = pendingPulse;
    rxUs = pendingReceivedUs;
    count = receivedCount;
    invalid = invalidCount;
    acknowledge = pendingV2;
    seq = pendingSequence;
    epoch = pendingEpoch;
    pendingData = false;
  }
  portEXIT_CRITICAL(&dataMux);
  if (hasData) {
    currentSpo2 = s;
    currentPulse = p;
  }
  if (currentSpo2 != lastSpo2) {
    drawSpo2(currentSpo2);
    lastSpo2 = currentSpo2;
  }
  if (currentPulse != lastPulse) {
    drawPulse(currentPulse);
    lastPulse = currentPulse;
    beatStartMs = millis();
  }
  if (hasData && acknowledge && bleConnected && epoch == connectionEpoch && ackCharacteristic) {
    // Reply from the rendering task, never from the BLE receive callback.
    // The connector will not send another V2 packet until this exact seq arrives.
    char response[11];
    snprintf(response, sizeof(response), "A2%08lX", (unsigned long)seq);
    ackCharacteristic->setValue((uint8_t*)response, 10);
    ackCharacteristic->notify();
  }
  if (hasData) {
    uint32_t displayLatencyUs = (uint32_t)(micros() - rxUs);
#if VITASIM_DEBUG
    Serial.printf("POX_RX count=%lu spo2=%d pulse=%d receive_to_display_ms=%lu invalid=%lu\n",
      (unsigned long)count, s, p, (unsigned long)(displayLatencyUs / 1000U), (unsigned long)invalid);
#endif
  }
  if (bleConnected != lastConnection) {
    drawStatus();
    lastConnection = bleConnected;
#if VITASIM_DEBUG
    Serial.printf("BLE_STATUS %s\n", bleConnected ? "connected" : "disconnected");
#endif
  }
  drawPlethStep();
  delay(1);
}
