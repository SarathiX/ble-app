import React, { useState } from 'react';
import './App.css';

// ESP32 BLE Service UUIDs
const ESP32_SERVICE_UUID = '43210001-0000-0000-0000-000000000000';
const ESP32_CHARACTERISTIC_UUID = '43210002-0000-0000-0000-000000000000';
const ESP32_DATA_AVAILABLE_CHARACTERISTIC_UUID = '43210003-0000-0000-0000-000000000000';

function App() {
  const [device, setDevice] = useState(null);
  const [server, setServer] = useState(null);
  const [characteristic, setCharacteristic] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState(null);
  const [wifiSSID, setWifiSSID] = useState('');
  const [wifiPassword, setWifiPassword] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendStatus, setSendStatus] = useState('');
  const [isFetchingWifi, setIsFetchingWifi] = useState(false);
  const [characteristicInfo, setCharacteristicInfo] = useState(null);
  const [importedData, setImportedData] = useState(null);
  const [importStatus, setImportStatus] = useState('');

  // Check if Web Bluetooth is available
  const isBluetoothAvailable = () => {
    return 'bluetooth' in navigator;
  };

  // Scan and connect to Bluetooth device
  const scanAndConnect = async () => {
    if (!isBluetoothAvailable()) {
      setError('Web Bluetooth API is not available in this browser. Please use Chrome or Edge.');
      return;
    }

    setIsScanning(true);
    setError(null);

    try {
      // Request device with ESP32 service UUID
      const device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true, // Accept all devices for scanning
        optionalServices: [ESP32_SERVICE_UUID],
      });

      setDevice(device);

      // Connect to GATT server
      const server = await device.gatt.connect();
      setServer(server);

      // Get the service
      const service = await server.getPrimaryService(ESP32_SERVICE_UUID);

      // List all characteristics for debugging
      const characteristics = await service.getCharacteristics();
      console.log('Available characteristics:');
      characteristics.forEach((char, index) => {
        console.log(`Characteristic ${index}:`, {
          uuid: char.uuid,
          properties: {
            read: char.properties.read,
            write: char.properties.write,
            writeWithoutResponse: char.properties.writeWithoutResponse,
            writeWithResponse: char.properties.writeWithResponse,
            notify: char.properties.notify,
            indicate: char.properties.indicate
          }
        });
      });

      // Find the WiFi credentials characteristic (must have write property)
      // This should be CHARACTERISTIC_UUID_WIFI_CREDENTIALS with PROPERTY_WRITE
      const writableChar = characteristics.find(c =>
        c.properties.write || c.properties.writeWithoutResponse || c.properties.writeWithResponse
      );

      if (!writableChar) {
        throw new Error('No writable characteristic found. Make sure ESP32 has a characteristic with PROPERTY_WRITE enabled.');
      }

      const char = writableChar;
      console.log('Using WiFi credentials characteristic:', char.uuid);

      // Store characteristic info for display
      setCharacteristicInfo({
        uuid: char.uuid,
        properties: {
          read: char.properties.read,
          write: char.properties.write,
          writeWithoutResponse: char.properties.writeWithoutResponse,
          writeWithResponse: char.properties.writeWithResponse,
          notify: char.properties.notify,
          indicate: char.properties.indicate
        }
      });

      setCharacteristic(char);

      // Setup Data Available Notifications
      try {
        const dataChar = await service.getCharacteristic(ESP32_DATA_AVAILABLE_CHARACTERISTIC_UUID);
        if (dataChar.properties.notify) {
          await dataChar.startNotifications();
          dataChar.addEventListener('characteristicvaluechanged', handleNotifications);
          console.log('Started notifications for data available characteristic');
        }
      } catch (notifyErr) {
        console.warn('Could not setup notifications for data available characteristic:', notifyErr);
      }

      setIsConnected(true);
      setError(null);

      // Listen for disconnection
      device.addEventListener('gattserverdisconnected', onDisconnected);
    } catch (err) {
      setError(`Connection failed: ${err.message}`);
      setIsConnected(false);
      setDevice(null);
      setServer(null);
      setCharacteristic(null);
    } finally {
      setIsScanning(false);
    }
  };

  const handleNotifications = async (event) => {
    const value = event.target.value;
    const decoder = new TextDecoder('utf-8');
    const message = decoder.decode(value);
    console.log('Notification received:', message);

    if (message.startsWith('IP:')) {
      const ipAddress = message.split(':')[1].trim();
      setImportStatus(`Data available at ${ipAddress}. Importing...`);
      await importDataFromEsp32(ipAddress);
    }
  };

  const importDataFromEsp32 = async (ipAddress) => {
    try {
      // Check if WiFi is connected
      if (!wifiSSID) { // Simple check, ideally verify robustly
        await getCurrentWiFi();
      }

      setImportStatus(`Fetching data from http://${ipAddress}/data...`);
      const response = await fetch(`http://${ipAddress}/data`);
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const data = await response.json();
      setImportedData(data);
      setImportStatus('Data imported successfully!');
    } catch (err) {
      console.error('Import error:', err);
      setImportStatus(`Failed to import data: ${err.message}. Ensure Laptop and ESP32 are on the same WiFi.`);
      // Prompt user to check WiFi if it fails
      if (!wifiSSID) {
        setError('Please ensure your WiFi is turned on and connected to the same network as the ESP32.');
      }
    }
  };

  // Handle disconnection
  const onDisconnected = () => {
    setIsConnected(false);
    setDevice(null);
    setServer(null);
    setCharacteristic(null);
    setError('Device disconnected');
  };

  // Disconnect from device
  const disconnect = () => {
    if (device && device.gatt.connected) {
      device.gatt.disconnect();
    }
    setIsConnected(false);
    setDevice(null);
    setServer(null);
    setCharacteristic(null);
    setError(null);
  };

  // Get current WiFi credentials from laptop
  const getCurrentWiFi = async () => {
    setIsFetchingWifi(true);
    setError(null);
    setSendStatus('');

    try {
      const response = await fetch('http://localhost:3001/api/wifi/credentials');
      const data = await response.json();

      if (data.error && !data.ssid) {
        setError(data.error);
        setIsFetchingWifi(false);
        return;
      }

      if (data.ssid) {
        setWifiSSID(data.ssid);
        if (data.password) {
          setWifiPassword(data.password);
          setSendStatus('WiFi credentials retrieved successfully!');
        } else {
          setWifiPassword('');
          if (data.note) {
            setSendStatus(data.note);
          } else {
            setSendStatus('WiFi SSID retrieved. Password not available - please enter manually.');
          }
        }
      } else {
        setError('Not connected to WiFi or could not retrieve credentials.');
      }
    } catch (err) {
      setError(
        'Could not connect to WiFi helper server. Make sure the server is running by executing "npm run server" in a separate terminal.'
      );
    } finally {
      setIsFetchingWifi(false);
    }
  };

  // Send WiFi credentials to ESP32
  const sendWiFiCredentials = async () => {
    if (!characteristic || !isConnected) {
      setError('Not connected to device');
      return;
    }

    if (!wifiSSID.trim()) {
      setError('Please enter WiFi SSID');
      return;
    }

    setIsSending(true);
    setSendStatus('');
    setError(null);

    try {
      // Format as JSON object as expected by ESP32
      const credentials = {
        ssid: wifiSSID.trim(),
        pass: wifiPassword.trim() || ''
      };

      // Convert JSON to string, then to ArrayBuffer
      const jsonString = JSON.stringify(credentials);
      console.log('Sending JSON:', jsonString);
      const encoder = new TextEncoder();
      const data = encoder.encode(jsonString);

      // Check characteristic properties and use appropriate write method
      const props = characteristic.properties;

      // PROPERTY_WRITE typically uses writeValue (which is writeWithResponse)
      if (props.write || props.writeWithResponse) {
        try {
          // Use writeValue for PROPERTY_WRITE
          await characteristic.writeValue(data);
          setSendStatus('WiFi credentials sent successfully!');
          setWifiSSID('');
          setWifiPassword('');
          return;
        } catch (writeErr) {
          console.error('Write error:', writeErr);
          throw writeErr;
        }
      }

      // Fallback to writeWithoutResponse if available
      if (props.writeWithoutResponse) {
        await characteristic.writeValueWithoutResponse(data);
        setSendStatus('WiFi credentials sent successfully!');
        setWifiSSID('');
        setWifiPassword('');
        return;
      }

      // If neither method is available, show error
      throw new Error('Characteristic does not support write operations. Please check ESP32 firmware configuration.');

    } catch (err) {
      console.error('Write error:', err);
      setError(`Failed to send credentials: ${err.message}. Make sure the characteristic supports write operations.`);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="App">
      <div className="container">
        <h1>ESP32 Bluetooth Scanner</h1>
        <p className="subtitle">Scan and connect to your ESP32 device</p>

        {!isBluetoothAvailable() && (
          <div className="warning">
            ⚠️ Web Bluetooth is not available. Please use Chrome, Edge, or Opera browser.
          </div>
        )}

        {error && (
          <div className="error-message">
            {error}
          </div>
        )}

        {sendStatus && (
          <div className="success-message">
            {sendStatus}
          </div>
        )}

        <div className="card">
          <h2>Device Connection</h2>
          <div className="status">
            <span className={`status-indicator ${isConnected ? 'connected' : 'disconnected'}`}>
              {isConnected ? '●' : '○'}
            </span>
            <span>
              {isConnected
                ? `Connected: ${device?.name || 'Unknown Device'}`
                : 'Not Connected'}
            </span>
          </div>

          {!isConnected ? (
            <button
              onClick={scanAndConnect}
              disabled={isScanning || !isBluetoothAvailable()}
              className="btn btn-primary"
            >
              {isScanning ? 'Scanning...' : 'Scan & Connect'}
            </button>
          ) : (
            <button onClick={disconnect} className="btn btn-secondary">
              Disconnect
            </button>
          )}
        </div>

        {isConnected && characteristicInfo && (
          <div className="card">
            <h2>Share WiFi Credentials</h2>
            <p className="info-text">
              Enter your WiFi network credentials to send them to the ESP32 device.
            </p>
            <div className="characteristic-info">
              <strong>Characteristic UUID:</strong> <code>{characteristicInfo.uuid}</code><br />
              <strong>Properties:</strong>
              {Object.entries(characteristicInfo.properties)
                .filter(([_, value]) => value)
                .map(([key, _]) => key)
                .join(', ') || 'None'}
            </div>

            <div className="wifi-actions">
              <button
                onClick={getCurrentWiFi}
                disabled={isFetchingWifi}
                className="btn btn-info"
              >
                {isFetchingWifi ? 'Fetching...' : '📡 Get Current WiFi'}
              </button>
            </div>

            <div className="form-group">
              <label htmlFor="ssid">WiFi SSID (Network Name)</label>
              <input
                id="ssid"
                type="text"
                value={wifiSSID}
                onChange={(e) => setWifiSSID(e.target.value)}
                placeholder="Enter WiFi network name"
                className="input"
              />
            </div>

            <div className="form-group">
              <label htmlFor="password">WiFi Password (Optional)</label>
              <input
                id="password"
                type="password"
                value={wifiPassword}
                onChange={(e) => setWifiPassword(e.target.value)}
                placeholder="Enter WiFi password"
                className="input"
              />
            </div>

            <button
              onClick={sendWiFiCredentials}
              disabled={isSending || !wifiSSID.trim()}
              className="btn btn-success"
            >
              {isSending ? 'Sending...' : 'Send WiFi Credentials'}
            </button>
          </div>
        )}

        {importedData && (
          <div className="card">
            <h2>Imported Data</h2>
            <div className="json-display">
              <pre>{JSON.stringify(importedData, null, 2)}</pre>
            </div>
            <p className="status-text">{importStatus}</p>
          </div>
        )}



        <div className="card info-card">
          <h3>Instructions</h3>
          <ol>
            <li>Make sure your ESP32 is powered on and advertising Bluetooth</li>
            <li>Click "Scan & Connect" to find and connect to your device</li>
            <li>Once connected, enter your WiFi credentials</li>
            <li>Click "Send WiFi Credentials" to transmit the data</li>
          </ol>
          <p className="note">
            <strong>Note:</strong> Make sure your ESP32 firmware is configured to:
            <ul>
              <li>Use service UUID: <code>{ESP32_SERVICE_UUID}</code></li>
              <li>WiFi credentials characteristic with <code>PROPERTY_WRITE</code> enabled</li>
              <li>Accept data in JSON format: <code>{'{"ssid":"...","pass":"..."}'}</code></li>
            </ul>
          </p>
        </div>
      </div>
    </div>
  );
}

export default App;

