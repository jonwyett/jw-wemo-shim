const fs = require('fs').promises;
const path = require('path');

class ConfigManager {
  constructor(configDir = './config') {
    this.configDir = configDir;
    this.settingsPath = path.join(configDir, 'settings.json');
    this.devicesPath = path.join(configDir, 'devices.json');

    this.defaultSettings = {
      pollingInterval: 300000 // 5 minutes
    };
  }

  async ensureConfigDir() {
    try {
      await fs.mkdir(this.configDir, { recursive: true });
    } catch (error) {
      if (error.code !== 'EEXIST') {
        throw error;
      }
    }
  }

  async loadSettings() {
    try {
      const data = await fs.readFile(this.settingsPath, 'utf8');
      return JSON.parse(data);
    } catch (error) {
      if (error.code === 'ENOENT') {
        // File doesn't exist, create it with defaults
        await this.saveSettings(this.defaultSettings);
        return this.defaultSettings;
      }
      throw error;
    }
  }

  async saveSettings(settings) {
    await this.ensureConfigDir();
    await fs.writeFile(this.settingsPath, JSON.stringify(settings, null, 2), 'utf8');
  }

  async loadDevices() {
    try {
      const data = await fs.readFile(this.devicesPath, 'utf8');
      return JSON.parse(data);
    } catch (error) {
      if (error.code === 'ENOENT') {
        // File doesn't exist, create it with empty array
        await this.saveDevices([]);
        return [];
      }
      throw error;
    }
  }

  async saveDevices(devices) {
    await this.ensureConfigDir();
    await fs.writeFile(this.devicesPath, JSON.stringify(devices, null, 2), 'utf8');
  }

  async addDevice(device) {
    const devices = await this.loadDevices();

    // Check if device already exists
    const existingIndex = devices.findIndex(d => d.udn === device.udn);
    if (existingIndex !== -1) {
      return null; // Device already exists
    }

    devices.push(device);
    await this.saveDevices(devices);
    return device;
  }

  async updateDeviceName(udn, newName) {
    const devices = await this.loadDevices();
    const device = devices.find(d => d.udn === udn);

    if (!device) {
      throw new Error(`Device with UDN ${udn} not found`);
    }

    const oldName = device.name;
    device.name = newName;
    await this.saveDevices(devices);
    return { oldName, newName };
  }

  async removeDevice(udn) {
    const devices = await this.loadDevices();
    const deviceIndex = devices.findIndex(d => d.udn === udn);

    if (deviceIndex === -1) {
      throw new Error(`Device with UDN ${udn} not found`);
    }

    const removedDevice = devices.splice(deviceIndex, 1)[0];
    await this.saveDevices(devices);
    return removedDevice;
  }
}

module.exports = ConfigManager;
