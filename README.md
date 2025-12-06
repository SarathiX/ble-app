# ESP32 Bluetooth Scanner

A React application for scanning and connecting to ESP32 devices via Bluetooth, with the ability to share WiFi credentials.

## Features

- 🔍 Scan and connect to Bluetooth devices (ESP32)
- 📡 Share WiFi credentials to connected ESP32 device
- 🎨 Modern, responsive UI
- ⚡ Built with React and Webpack (no Vite)

## Prerequisites

- Node.js (v14 or higher)
- Chrome, Edge, or Opera browser (Web Bluetooth API support)
- ESP32 device with BLE enabled

## Installation

1. Install dependencies:
```bash
npm install
```

## Running the Application

1. **Start the WiFi helper server** (in a separate terminal):
```bash
npm run server
```

2. **Start the React development server**:
```bash
npm start
```

The application will open in your browser at `http://localhost:3000`

**Note**: The WiFi helper server (running on port 3000) is required for the "Get Current WiFi" feature to work. Keep it running in a separate terminal while using the app.

## Building for Production

Build the production bundle:
```bash
npm run build
```

The built files will be in the `dist` directory.

## ESP32 Configuration

Your ESP32 firmware should be configured to:

1. **Service UUID**: `43210001-0000-0000-0000-000000000000`
2. **WiFi Credentials Characteristic**: Must have `PROPERTY_WRITE` enabled
3. **Data Format**: Accepts WiFi credentials in JSON format:
   ```json
   {"ssid":"YourWiFiName","pass":"YourPassword"}
   ```
   Or without password:
   ```json
   {"ssid":"YourWiFiName","pass":""}
   ```

### Example ESP32 Arduino Code

```cpp
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <ArduinoJson.h>  // For JSON parsing

#define SERVICE_UUID                "43210001-0000-0000-0000-000000000000"
#define CHARACTERISTIC_UUID_WIFI_CREDENTIALS "43210003-0000-0000-0000-000000000000"  // Your write characteristic UUID

BLEServer *pServer = NULL;
BLECharacteristic *pCredsCharacteristic = NULL;

class MyServerCallbacks: public BLEServerCallbacks {
    void onConnect(BLEServer* pServer) {
      Serial.println("Device connected");
    }
    void onDisconnect(BLEServer* pServer) {
      Serial.println("Device disconnected");
      BLEDevice::startAdvertising();
    }
};

class WiFiCredsCharacteristicCallbacks: public BLECharacteristicCallbacks {
    void onWrite(BLECharacteristic *pCharacteristic) {
      std::string value = pCharacteristic->getValue();
      if (value.length() > 0) {
        Serial.println("Received: " + String(value.c_str()));
        
        // Parse JSON
        StaticJsonDocument<200> doc;
        DeserializationError error = deserializeJson(doc, value.c_str());
        
        if (error) {
          Serial.println("JSON parsing failed!");
          return;
        }
        
        const char* ssid = doc["ssid"];
        const char* pass = doc["pass"];
        
        Serial.print("SSID: ");
        Serial.println(ssid);
        Serial.print("Password: ");
        Serial.println(pass);
        
        // Connect to WiFi using these credentials
        // WiFi.begin(ssid, pass);
      }
    }
};

void setup() {
  Serial.begin(115200);
  
  BLEDevice::init("ESP32-BLE");
  pServer = BLEDevice::createServer();
  pServer->setCallbacks(new MyServerCallbacks());
  
  BLEService *pService = pServer->createService(SERVICE_UUID);
  
  // Create WiFi credentials characteristic with PROPERTY_WRITE
  pCredsCharacteristic = pService->createCharacteristic(
    CHARACTERISTIC_UUID_WIFI_CREDENTIALS,
    BLECharacteristic::PROPERTY_WRITE
  );
  pCredsCharacteristic->setCallbacks(new WiFiCredsCharacteristicCallbacks());
  
  pService->start();
  
  BLEAdvertising *pAdvertising = BLEDevice::getAdvertising();
  pAdvertising->addServiceUUID(SERVICE_UUID);
  pAdvertising->setScanResponse(false);
  pAdvertising->setMinPreferred(0x0);
  BLEDevice::startAdvertising();
  
  Serial.println("Waiting for a client connection...");
}

void loop() {
  delay(2000);
}
```

**Note**: The app will automatically find the characteristic with `PROPERTY_WRITE` enabled, so you can use any UUID for your WiFi credentials characteristic. Make sure to install the ArduinoJson library if you use the example code above.

## Browser Compatibility

Web Bluetooth API is currently supported in:
- Chrome (desktop and Android)
- Edge
- Opera

**Note**: Safari and Firefox do not support Web Bluetooth API.

## License

MIT

