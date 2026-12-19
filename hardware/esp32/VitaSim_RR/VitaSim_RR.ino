#include <BLEDevice.h>
#include <BLEUtils.h>
#include <BLEServer.h>
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ST7789.h>

// VitaSim device: independently flashable ESP32-C3 SuperMini + ST7789 240x135.
// TRAINING DEVICE ONLY. This device does not measure biological signals.
// Same SPI pinout as the proven POX build; adjust for other hardware.
#define DEVICE_NAME "VITASIM-RR01"
#define SERVICE_UUID "7e570001-7a6d-4e66-9c8a-564954415349"
#define CHARACTERISTIC_UUID "7e570002-7a6d-4e66-9c8a-564954415349"
#define TFT_CS 10
#define TFT_DC 4
#define TFT_RST 3
#define TFT_MOSI 7
#define TFT_SCLK 6
#define VITASIM_DEBUG 0

Adafruit_ST7789 tft(&SPI, TFT_CS, TFT_DC, TFT_RST);
portMUX_TYPE valueMux = portMUX_INITIALIZER_UNLOCKED;
volatile bool connected = false;
volatile bool pending = false;
volatile bool pendingClear = false;
volatile float incomingA = -1;
volatile float incomingB = -1;
float shownA = -999;
float shownB = -999;
bool drawnConnected = false;

bool parseField(String text,float &out){
  text.trim();
  if(text=="NA") {out=-1; return true;}
  if(text.length()==0) return false;
  for(int i=0;i<(int)text.length();i++){
    char c=text.charAt(i);
    if(!((c>='0'&&c<='9') || (c=='.'&&i>0))) return false;
  }
  out=text.toFloat();
  return out>=0 && out<=500;
}

class ReceiveCallbacks: public BLECharacteristicCallbacks {
 void onWrite(BLECharacteristic *characteristic) override {
   const String data=characteristic->getValue();
   const int p1=data.indexOf('|');
   const int p2=data.indexOf('|',p1+1);
   const int p3=data.indexOf('|',p2+1);
   if(p1<0||p2<0||p3<0) return;
   if(data.substring(0,p1)!="V1" || data.substring(p1+1,p2)!="RR") return;
   float a=-1,b=-1;
   const int p4=data.indexOf('|',p3+1);
   if(p4<0 || data.substring(p4+1,p4+4)!="SIM") return;
   if(!parseField(data.substring(p2+1,p3),a)) return;
   if(!parseField(data.substring(p3+1,p4),b)) return;
   portENTER_CRITICAL(&valueMux);
   incomingA=a; incomingB=b; pending=true;
   portEXIT_CRITICAL(&valueMux);
 }
};
class ConnectionCallbacks: public BLEServerCallbacks {
 void onConnect(BLEServer*) override {connected=true;}
 void onDisconnect(BLEServer*) override {
   connected=false;
   portENTER_CRITICAL(&valueMux);
   incomingA=-1;incomingB=-1;pending=true;
   portEXIT_CRITICAL(&valueMux);
   BLEDevice::startAdvertising();
 }
};

void label(){
  tft.fillScreen(ST77XX_BLACK);
  tft.setTextWrap(false);
  tft.setTextColor(0xD680,ST77XX_BLACK);
  tft.setTextSize(2);
  tft.setCursor(10,8); tft.print("RR");
  tft.drawFastHLine(8,32,224,0x4208);
}
void renderValues(float a,float b){
  tft.fillRect(7,40,226,72,ST77XX_BLACK);
  tft.setTextColor(0x4DFF,ST77XX_BLACK);
  tft.setTextSize(5);tft.setCursor(10,50);
  if(a<0||b<0)tft.print("--/--");
  else {tft.print((int)a);tft.print("/");tft.print((int)b);}
  tft.setTextSize(1);tft.setCursor(16,106);tft.print("mmHg");
}
void status(){
  tft.fillRect(7,119,226,16,ST77XX_BLACK);
  tft.setTextSize(1);tft.setCursor(9,124);
  tft.setTextColor(connected?ST77XX_GREEN:0xD680,ST77XX_BLACK);
  tft.print(connected?"VitaSim BLE verbunden":"Warte auf VitaSim...");
}
void setup(){
  Serial.begin(115200);
  SPI.begin(TFT_SCLK,-1,TFT_MOSI,TFT_CS);
  tft.init(135,240);tft.setRotation(1);
  label();renderValues(-1,-1);status();
  BLEDevice::init(DEVICE_NAME);
  BLEServer *server=BLEDevice::createServer();
  server->setCallbacks(new ConnectionCallbacks());
  BLEService *service=server->createService(SERVICE_UUID);
  BLECharacteristic *ch=service->createCharacteristic(
    CHARACTERISTIC_UUID,BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR);
  ch->setCallbacks(new ReceiveCallbacks());service->start();
  BLEAdvertising *advertising=BLEDevice::getAdvertising();
  advertising->addServiceUUID(SERVICE_UUID);advertising->setScanResponse(true);
  BLEDevice::startAdvertising();
  Serial.println("VITASIM-RR01 bereit");
}
void loop(){
  bool update=false;
  float a=-1,b=-1;
  portENTER_CRITICAL(&valueMux);
  if(pending){a=incomingA;b=incomingB;pending=false;update=true;}
  portEXIT_CRITICAL(&valueMux);
  if(update&&(a!=shownA||b!=shownB)){
    renderValues(a,b);shownA=a;shownB=b;
#if VITASIM_DEBUG
    Serial.printf("VitaSim RX %0.1f %0.1f\\n",a,b);
#endif
  }
  if(connected!=drawnConnected){status();drawnConnected=connected;}
  delay(1);
}
