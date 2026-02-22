const EventEmitter = require('events');
const Wemo = require('wemo-client');
const http = require('http');
const os = require('os');
const fs = require('fs');
const xml2js = require('xml2js');
const ConfigManager = require('./config-manager');

// Simple file logger
const logFile = './wemo-shim.log';
function log(message, consoleOutput = true) {
  const timestamp = new Date().toISOString();
  const logMessage = `[${timestamp}] ${message}\n`;
  fs.appendFileSync(logFile, logMessage);
  if (consoleOutput) {
    console.log(message);
  }
}

class WemoShim extends EventEmitter {
  constructor(configDir = './config') {
    super();

    this.configManager = new ConfigManager(configDir);
    this.wemoClient = new Wemo();

    // Device state management
    this.devices = new Map(); // Map of name -> device info
    this.clients = new Map(); // Map of udn -> wemo client instance
    this.state = {}; // Master state object

    // Polling
    this.pollingInterval = null;
    this.pollTimer = null;

    // Track lost devices
    this.lostDevices = new Set();

    this.isStarted = false;
  }

  async start() {
    if (this.isStarted) {
      throw new Error('WemoShim is already started');
    }

    // Load configuration
    const settings = await this.configManager.loadSettings();
    this.pollingInterval = settings.pollingInterval;

    const deviceConfigs = await this.configManager.loadDevices();

    log(`WemoShim starting with ${deviceConfigs.length} configured devices...`, false);

    // Initialize device tracking
    for (const config of deviceConfigs) {
      this.devices.set(config.name, {
        name: config.name,
        udn: config.udn,
        ip: config.ip, // May be undefined for discovery-based devices
        port: config.port || 49153,
        client: null
      });

      // Initialize state as unknown
      this.state[config.name] = {
        state: 'unknown',
        available: false
      };
    }

    // Connect to devices (IP-based and discovery-based)
    await this._connectToDevices();

    // Start polling
    this._startPolling();

    this.isStarted = true;
    this.emit('ready');

    log('WemoShim ready', false);
  }

  async _connectToDevices() {
    const deviceList = [...this.devices.values()];
    const ipBasedDevices = deviceList.filter(d => d.ip);
    const discoveryDevices = deviceList.filter(d => !d.ip);

    // Connect to IP-based devices first
    if (ipBasedDevices.length > 0) {
      log(`Connecting to ${ipBasedDevices.length} IP-based device(s)...`, false);
      await Promise.all(ipBasedDevices.map(d => this._connectDeviceByIP(d)));
    }

    // Then try discovery for devices without IPs
    if (discoveryDevices.length > 0) {
      log(`Discovering ${discoveryDevices.length} device(s) via SSDP...`, false);
      await this._discoverConfiguredDevices(discoveryDevices);
    }
  }

  async _connectDeviceByIP(deviceEntry) {
    const { name, ip, port, udn } = deviceEntry;

    try {
      log(`Connecting to ${name} at ${ip}:${port}...`, false);

      // Fetch setup.xml to get device info
      const deviceInfo = await this._fetchDeviceInfo(ip, port);

      if (!deviceInfo) {
        log(`✗ Failed to fetch device info for ${name}`, false);
        return;
      }

      log(`  Fetched device info: ${deviceInfo.friendlyName} (${deviceInfo.UDN})`, false);

      // Create client
      const client = this.wemoClient.client(deviceInfo);

      // Add error handler to prevent crashes
      client.on('error', (err) => {
        log(`Client error for ${name}: ${err.message}`, false);
      });

      this.clients.set(udn, client);
      deviceEntry.client = client;

      log(`✓ Connected to ${name} (${deviceInfo.friendlyName})`, false);

      // Get initial state
      log(`  Getting initial state for ${name}...`, false);
      await this._updateDeviceState(name);
      log(`  State update complete for ${name}: ${this.state[name]?.state}`, false);

    } catch (error) {
      log(`✗ Error connecting to ${name}: ${error.message}`, false);
      log(error.stack, false);
    }
  }

  async _fetchDeviceInfo(ip, port) {
    return new Promise((resolve) => {
      const options = {
        hostname: ip,
        port: port,
        path: '/setup.xml',
        method: 'GET',
        timeout: 5000
      };

      const req = http.request(options, (res) => {
        let data = '';

        res.on('data', (chunk) => {
          data += chunk;
        });

        res.on('end', async () => {
          try {
            // Parse XML properly to get all device info including serviceList
            const parser = new xml2js.Parser({ explicitArray: false });
            const result = await parser.parseStringPromise(data);

            const device = result.root.device;

            if (!device || !device.UDN) {
              resolve(null);
              return;
            }

            // Build device info object in format wemo-client expects
            const deviceInfo = {
              host: ip,
              port: port,
              deviceType: device.deviceType || '',
              friendlyName: device.friendlyName || 'Unknown',
              manufacturer: device.manufacturer || '',
              manufacturerURL: device.manufacturerURL || '',
              modelDescription: device.modelDescription || '',
              modelName: device.modelName || '',
              modelNumber: device.modelNumber || '',
              modelURL: device.modelURL || '',
              serialNumber: device.serialNumber || '',
              UDN: device.UDN,
              UPC: device.UPC || '',
              macAddress: device.macAddress || '',
              firmwareVersion: device.firmwareVersion || '',
              iconVersion: device.iconVersion || '',
              binaryState: device.binaryState || '0',
              serviceList: device.serviceList || { service: [] }
            };

            resolve(deviceInfo);
          } catch (error) {
            log(`Error parsing device info XML: ${error.message}`);
            resolve(null);
          }
        });
      });

      req.on('error', (err) => {
        resolve(null);
      });

      req.on('timeout', () => {
        req.destroy();
        resolve(null);
      });

      req.end();
    });
  }

  async _discoverConfiguredDevices(deviceList) {
    if (deviceList.length === 0) {
      return;
    }

    return new Promise((resolve) => {
      const discoveredUdns = new Set();
      const targetUdns = new Set(deviceList.map(d => d.udn));

      const discoveryTimeout = setTimeout(() => {
        console.log(`Discovery complete. Found ${discoveredUdns.size}/${targetUdns.size} configured devices`);
        resolve();
      }, 10000); // 10 second discovery window

      const deviceHandler = (deviceInfo) => {
        if (targetUdns.has(deviceInfo.UDN)) {
          this._connectDevice(deviceInfo);
          discoveredUdns.add(deviceInfo.UDN);

          // If we found all devices, end discovery early
          if (discoveredUdns.size === targetUdns.size) {
            clearTimeout(discoveryTimeout);
            console.log(`All configured devices discovered`);
            resolve();
          }
        }
      };

      this.wemoClient.discover(deviceHandler);
    });
  }

  _connectDevice(deviceInfo) {
    const deviceEntry = [...this.devices.values()].find(d => d.udn === deviceInfo.UDN);

    if (!deviceEntry) {
      return;
    }

    console.log(`Connecting to device: ${deviceEntry.name} (${deviceInfo.friendlyName})`);

    const client = this.wemoClient.client(deviceInfo);
    this.clients.set(deviceInfo.UDN, client);
    deviceEntry.client = client;

    // Get initial state
    this._updateDeviceState(deviceEntry.name);

    // Mark as found if it was lost
    if (this.lostDevices.has(deviceEntry.name)) {
      this.lostDevices.delete(deviceEntry.name);
      this.emit('deviceFound', deviceEntry.name);
    }
  }

  async _updateDeviceState(name) {
    const device = this.devices.get(name);

    if (!device || !device.client) {
      return;
    }

    try {
      const state = await new Promise((resolve, reject) => {
        device.client.getBinaryState((err, state) => {
          if (err) reject(err);
          else resolve(state);
        });
      });

      const binaryState = parseInt(state) === 1 ? 'on' : 'off';
      const previousState = this.state[name]?.state;
      const wasAvailable = this.state[name]?.available;

      this.state[name] = {
        state: binaryState,
        available: true
      };

      // Emit state change if state actually changed
      if (previousState !== binaryState && previousState !== 'unknown') {
        this.emit('stateChange', {
          name,
          oldState: previousState,
          newState: binaryState
        });
      }

      // Emit device found if it was previously unavailable
      if (!wasAvailable && this.lostDevices.has(name)) {
        this.lostDevices.delete(name);
        this.emit('deviceFound', name);
      }

    } catch (error) {
      // Device is unreachable
      if (this.state[name]?.available !== false) {
        this.state[name] = {
          state: 'unknown',
          available: false
        };

        if (!this.lostDevices.has(name)) {
          this.lostDevices.add(name);
          this.emit('deviceLost', name);
          console.log(`Device lost: ${name}`);
        }
      }
    }
  }

  _startPolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
    }

    this.pollTimer = setInterval(() => {
      this._pollAllDevices();
    }, this.pollingInterval);

    // Don't do immediate poll - devices were just updated during connection
    // First poll will happen after pollingInterval
  }

  async _pollAllDevices() {
    const promises = [...this.devices.keys()].map(name => this._updateDeviceState(name));
    await Promise.allSettled(promises);
  }

  // Public API Methods

  get(name) {
    return this.state[name] || null;
  }

  getState() {
    return { ...this.state };
  }

  async set(name, state) {
    const device = this.devices.get(name);

    if (!device) {
      throw new Error(`Device '${name}' not found`);
    }

    if (!device.client) {
      throw new Error(`Device '${name}' is not connected`);
    }

    const binaryState = state === 'on' ? 1 : 0;

    return new Promise((resolve, reject) => {
      device.client.setBinaryState(binaryState, (err) => {
        if (err) {
          reject(err);
        } else {
          // Update local state immediately
          const previousState = this.state[name]?.state;
          this.state[name].state = state;

          this.emit('stateChange', {
            name,
            oldState: previousState,
            newState: state
          });

          resolve();
        }
      });
    });
  }

  async toggle(name) {
    const currentState = this.state[name];

    if (!currentState) {
      throw new Error(`Device '${name}' not found`);
    }

    const newState = currentState.state === 'on' ? 'off' : 'on';
    await this.set(name, newState);
  }

  async addDeviceByIP(name, ip, port = 49153) {
    console.log(`Adding device by IP: ${name} at ${ip}:${port}`);

    // Fetch device info
    const deviceInfo = await this._fetchDeviceInfo(ip, port);

    if (!deviceInfo) {
      throw new Error(`Could not connect to device at ${ip}:${port}`);
    }

    const newDevice = {
      name: name,
      udn: deviceInfo.UDN,
      ip: ip,
      port: port
    };

    const added = await this.configManager.addDevice(newDevice);

    if (!added) {
      throw new Error('Device already exists in configuration');
    }

    // Add to local tracking
    this.devices.set(name, {
      name: name,
      udn: deviceInfo.UDN,
      ip: ip,
      port: port,
      client: null
    });

    this.state[name] = {
      state: 'unknown',
      available: false
    };

    // Connect to the device
    await this._connectDeviceByIP(this.devices.get(name));

    this.emit('deviceAdded', newDevice);
    console.log(`Device added: ${name}`);

    return newDevice;
  }

  async discoverNewDevices() {
    console.log('Scanning local network for Wemo devices...');

    const knownUdns = new Set([...this.devices.values()].map(d => d.udn));
    const newDevices = [];

    // Get local subnet
    const subnet = this._getLocalSubnet();
    if (!subnet) {
      throw new Error('Could not determine local subnet');
    }

    console.log(`Scanning subnet: ${subnet}.1-254`);

    const wemoPorts = [49153, 49152, 49154];
    const foundDevices = [];

    // Scan subnet
    const promises = [];
    for (let i = 1; i <= 254; i++) {
      const ip = `${subnet}.${i}`;
      for (const port of wemoPorts) {
        promises.push(this._testDeviceAtIP(ip, port).then(deviceInfo => {
          if (deviceInfo) {
            foundDevices.push(deviceInfo);
          }
        }));
      }
    }

    await Promise.all(promises);

    console.log(`Found ${foundDevices.length} device(s) on network`);

    // Add new devices
    for (const deviceInfo of foundDevices) {
      if (!knownUdns.has(deviceInfo.udn)) {
        const newDevice = {
          name: deviceInfo.name,
          udn: deviceInfo.udn,
          ip: deviceInfo.ip,
          port: deviceInfo.port
        };

        const added = await this.configManager.addDevice(newDevice);

        if (added) {
          newDevices.push(newDevice);

          // Add to local tracking
          this.devices.set(newDevice.name, {
            name: newDevice.name,
            udn: newDevice.udn,
            ip: newDevice.ip,
            port: newDevice.port,
            client: null
          });

          this.state[newDevice.name] = {
            state: 'unknown',
            available: false
          };

          // Connect to the device
          const device = this.devices.get(newDevice.name);
          await this._connectDeviceByIP(device);

          this.emit('deviceAdded', newDevice);
          console.log(`New device added: ${newDevice.name} (${newDevice.udn})`);
        }
      }
    }

    console.log(`Added ${newDevices.length} new device(s)`);
    return newDevices;
  }

  _getLocalSubnet() {
    const interfaces = os.networkInterfaces();
    for (const name in interfaces) {
      for (const iface of interfaces[name]) {
        if (iface.family === 'IPv4' && !iface.internal) {
          const parts = iface.address.split('.');
          return `${parts[0]}.${parts[1]}.${parts[2]}`;
        }
      }
    }
    return null;
  }

  async _testDeviceAtIP(ip, port) {
    return new Promise((resolve) => {
      const options = {
        hostname: ip,
        port: port,
        path: '/setup.xml',
        method: 'GET',
        timeout: 1000
      };

      const req = http.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          if (data.toLowerCase().includes('belkin') || data.toLowerCase().includes('wemo')) {
            const friendlyNameMatch = data.match(/<friendlyName>(.*?)<\/friendlyName>/);
            const udnMatch = data.match(/<UDN>(.*?)<\/UDN>/);

            if (udnMatch) {
              resolve({
                ip: ip,
                port: port,
                name: friendlyNameMatch ? friendlyNameMatch[1] : 'UNKNOWN',
                udn: udnMatch[1]
              });
              return;
            }
          }
          resolve(null);
        });
      });

      req.on('error', () => { resolve(null); });
      req.on('timeout', () => { req.destroy(); resolve(null); });
      req.end();
    });
  }

  async editDeviceName(udn, newName) {
    const result = await this.configManager.updateDeviceName(udn, newName);
    const oldName = result.oldName;

    // Update local tracking
    const device = this.devices.get(oldName);
    if (device) {
      this.devices.delete(oldName);
      device.name = newName;
      this.devices.set(newName, device);

      // Update state
      this.state[newName] = this.state[oldName];
      delete this.state[oldName];

      this.emit('deviceRenamed', {
        udn,
        oldName,
        newName
      });

      console.log(`Device renamed: ${oldName} -> ${newName}`);
    }
  }

  async deleteDevice(udn) {
    const removedDevice = await this.configManager.removeDevice(udn);

    // Remove from local tracking
    const device = this.devices.get(removedDevice.name);
    if (device) {
      this.devices.delete(removedDevice.name);
      this.clients.delete(udn);
      delete this.state[removedDevice.name];

      this.emit('deviceRemoved', removedDevice);
      console.log(`Device removed: ${removedDevice.name}`);
    }
  }

  async reloadConfig() {
    console.log('Reloading configuration...');

    // Stop polling
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }

    // Load fresh config
    const settings = await this.configManager.loadSettings();
    this.pollingInterval = settings.pollingInterval;

    const deviceConfigs = await this.configManager.loadDevices();

    // Clear existing tracking
    this.devices.clear();
    this.clients.clear();
    this.state = {};
    this.lostDevices.clear();

    // Reinitialize
    for (const config of deviceConfigs) {
      this.devices.set(config.name, {
        name: config.name,
        udn: config.udn,
        ip: config.ip,
        port: config.port || 49153,
        client: null
      });

      this.state[config.name] = {
        state: 'unknown',
        available: false
      };
    }

    // Reconnect
    await this._connectToDevices();

    // Restart polling
    this._startPolling();

    console.log('Configuration reloaded');
  }

  async stop() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }

    this.isStarted = false;
    console.log('WemoShim stopped');
  }
}

module.exports = WemoShim;
