const express = require('express');
const { exec } = require('child_process');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = 3001;

app.use(cors());
app.use(express.json());

// Get current WiFi SSID (works on macOS, Linux, and Windows)
app.get('/api/wifi/ssid', (req, res) => {
  const platform = process.platform;
  let command;

  if (platform === 'darwin') {
    // macOS
    command = "networksetup -getairportnetwork en0 | cut -c 24-";
  } else if (platform === 'linux') {
    // Linux
    command = "iwgetid -r";
  } else if (platform === 'win32') {
    // Windows
    command = 'netsh wlan show interfaces | findstr /i "ssid"';
  } else {
    return res.status(400).json({ error: 'Unsupported platform' });
  }

  exec(command, (error, stdout, stderr) => {
    if (error) {
      // Try alternative method for macOS
      if (platform === 'darwin') {
        exec('/System/Library/PrivateFrameworks/Apple80211.framework/Resources/airport -I | awk \'/ SSID/ {print substr($0, index($0, $2))}\'', (error2, stdout2) => {
          if (error2) {
            return res.status(500).json({ error: 'Could not get WiFi SSID. Please enter manually.' });
          }
          const ssid = stdout2.trim();
          res.json({ ssid: ssid || null });
        });
      } else {
        res.status(500).json({ error: 'Could not get WiFi SSID. Please enter manually.' });
      }
      return;
    }

    let ssid = stdout.trim();
    
    // For Windows, parse the output
    if (platform === 'win32' && ssid) {
      ssid = ssid.split(':')[1]?.trim() || '';
    }

    res.json({ ssid: ssid || null });
  });
});

// Get WiFi password (requires admin/sudo on macOS)
app.get('/api/wifi/password', (req, res) => {
  const platform = process.platform;
  const ssid = req.query.ssid;

  if (!ssid) {
    return res.status(400).json({ error: 'SSID is required' });
  }

  let command;

  if (platform === 'darwin') {
    // macOS - requires keychain access
    command = `security find-generic-password -wa "${ssid}" 2>/dev/null`;
  } else if (platform === 'linux') {
    // Linux - requires root access
    command = `sudo cat /etc/NetworkManager/system-connections/${ssid} | grep psk= | cut -d= -f2`;
  } else if (platform === 'win32') {
    // Windows - requires admin
    command = `netsh wlan show profile name="${ssid}" key=clear | findstr /i "Key Content"`;
  } else {
    return res.status(400).json({ error: 'Unsupported platform' });
  }

  exec(command, (error, stdout, stderr) => {
    if (error) {
      return res.status(500).json({ 
        error: 'Could not retrieve password. It may require admin privileges or the password is not stored.',
        password: null 
      });
    }

    let password = stdout.trim();
    
    // For Windows, parse the output
    if (platform === 'win32' && password) {
      password = password.split(':')[1]?.trim() || '';
    }

    res.json({ password: password || null });
  });
});

// Get both SSID and password
app.get('/api/wifi/credentials', async (req, res) => {
  try {
    // First get SSID
    const ssidResponse = await new Promise((resolve, reject) => {
      const platform = process.platform;
      let command;

      if (platform === 'darwin') {
        command = "networksetup -getairportnetwork en0 | cut -c 24-";
      } else if (platform === 'linux') {
        command = "iwgetid -r";
      } else if (platform === 'win32') {
        command = 'netsh wlan show interfaces | findstr /i "ssid"';
      } else {
        return reject(new Error('Unsupported platform'));
      }

      exec(command, (error, stdout, stderr) => {
        if (error) {
          if (platform === 'darwin') {
            exec('/System/Library/PrivateFrameworks/Apple80211.framework/Resources/airport -I | awk \'/ SSID/ {print substr($0, index($0, $2))}\'', (error2, stdout2) => {
              if (error2) {
                return reject(error2);
              }
              resolve(stdout2.trim());
            });
          } else {
            reject(error);
          }
          return;
        }
        let ssid = stdout.trim();
        if (platform === 'win32' && ssid) {
          ssid = ssid.split(':')[1]?.trim() || '';
        }
        resolve(ssid);
      });
    });

    if (!ssidResponse) {
      return res.json({ ssid: null, password: null, error: 'Not connected to WiFi' });
    }

    // Then try to get password
    const passwordResponse = await new Promise((resolve) => {
      const platform = process.platform;
      let command;

      if (platform === 'darwin') {
        command = `security find-generic-password -wa "${ssidResponse}" 2>/dev/null`;
      } else if (platform === 'linux') {
        command = `sudo cat /etc/NetworkManager/system-connections/${ssidResponse} | grep psk= | cut -d= -f2`;
      } else if (platform === 'win32') {
        command = `netsh wlan show profile name="${ssidResponse}" key=clear | findstr /i "Key Content"`;
      } else {
        return resolve(null);
      }

      exec(command, (error, stdout) => {
        if (error) {
          resolve(null);
          return;
        }
        let password = stdout.trim();
        if (platform === 'win32' && password) {
          password = password.split(':')[1]?.trim() || '';
        }
        resolve(password || null);
      });
    });

    res.json({
      ssid: ssidResponse,
      password: passwordResponse,
      note: passwordResponse ? null : 'Password could not be retrieved automatically. You may need to enter it manually.'
    });
  } catch (error) {
    res.status(500).json({ error: error.message, ssid: null, password: null });
  }
});

app.listen(PORT, () => {
  console.log(`WiFi helper server running on http://localhost:${PORT}`);
  console.log('Make sure to keep this server running while using the app.');
});

