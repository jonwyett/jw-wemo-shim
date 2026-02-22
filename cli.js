#!/usr/bin/env node
const readline = require('readline');
const WemoShim = require('./index');

class WemoCLI {
  constructor() {
    this.wemo = new WemoShim('./config');
    this.rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });
    this.isReady = false;
  }

  async start() {
    console.clear();
    console.log('╔════════════════════════════════════════════════════════════╗');
    console.log('║           WEMO DEVICE CONTROL SYSTEM v1.0.0               ║');
    console.log('╚════════════════════════════════════════════════════════════╝');
    console.log('\nInitializing...\n');

    // Set up event listeners
    this.wemo.on('ready', () => {
      this.isReady = true;
      console.log('✓ System ready\n');
      this.showMainMenu();
    });

    this.wemo.on('stateChange', (data) => {
      console.log(`\n[EVENT] ${data.name}: ${data.oldState} → ${data.newState}`);
      this.prompt();
    });

    this.wemo.on('deviceLost', (name) => {
      console.log(`\n[EVENT] Device lost: ${name}`);
      this.prompt();
    });

    this.wemo.on('deviceFound', (name) => {
      console.log(`\n[EVENT] Device found: ${name}`);
      this.prompt();
    });

    this.wemo.on('deviceAdded', (device) => {
      console.log(`\n[EVENT] New device added: ${device.udn}`);
      this.prompt();
    });

    this.wemo.on('deviceRemoved', (device) => {
      console.log(`\n[EVENT] Device removed: ${device.name}`);
      this.prompt();
    });

    this.wemo.on('deviceRenamed', (data) => {
      console.log(`\n[EVENT] Device renamed: ${data.oldName} → ${data.newName}`);
      this.prompt();
    });

    // Start the WemoShim
    await this.wemo.start();
  }

  prompt() {
    process.stdout.write('\nPress Enter to continue...');
  }

  question(query) {
    return new Promise((resolve) => {
      this.rl.question(query, resolve);
    });
  }

  showMainMenu() {
    console.clear();
    console.log('╔════════════════════════════════════════════════════════════╗');
    console.log('║                      MAIN MENU                             ║');
    console.log('╚════════════════════════════════════════════════════════════╝');
    console.log();
    console.log('  1. View All Devices Status');
    console.log('  2. Control Devices');
    console.log('  3. Add Device by IP Address');
    console.log('  4. Discover New Devices (SSDP)');
    console.log('  5. Manage Devices (Rename/Remove)');
    console.log('  6. Reload Configuration');
    console.log('  7. Settings');
    console.log('  0. Exit');
    console.log();

    this.handleMainMenu();
  }

  async handleMainMenu() {
    const choice = await this.question('Enter your choice: ');

    switch (choice.trim()) {
      case '1':
        await this.showDeviceStatus();
        break;
      case '2':
        await this.showControlMenu();
        break;
      case '3':
        await this.addDeviceByIP();
        break;
      case '4':
        await this.discoverDevices();
        break;
      case '5':
        await this.showManageMenu();
        break;
      case '6':
        await this.reloadConfig();
        break;
      case '7':
        await this.showSettings();
        break;
      case '0':
        await this.exit();
        break;
      default:
        console.log('\n⚠ Invalid choice. Please try again.');
        await this.question('Press Enter to continue...');
        this.showMainMenu();
    }
  }

  async showDeviceStatus() {
    console.clear();
    console.log('╔════════════════════════════════════════════════════════════╗');
    console.log('║                   DEVICE STATUS                            ║');
    console.log('╚════════════════════════════════════════════════════════════╝');
    console.log();

    const state = this.wemo.getState();
    const devices = Object.keys(state);

    if (devices.length === 0) {
      console.log('  No devices configured.');
      console.log('  Use option 3 from the main menu to discover devices.');
    } else {
      console.log('┌────┬─────────────────────────┬──────────┬───────────┐');
      console.log('│ #  │ Device Name             │ State    │ Available │');
      console.log('├────┼─────────────────────────┼──────────┼───────────┤');

      devices.forEach((name, index) => {
        const device = state[name];
        const stateStr = device.state.toUpperCase().padEnd(8);
        const availStr = device.available ? '✓ Yes' : '✗ No';
        const numStr = String(index + 1).padStart(2);
        const nameStr = name.padEnd(23).substring(0, 23);

        console.log(`│ ${numStr} │ ${nameStr} │ ${stateStr} │ ${availStr.padEnd(9)} │`);
      });

      console.log('└────┴─────────────────────────┴──────────┴───────────┘');
    }

    console.log();
    await this.question('Press Enter to return to main menu...');
    this.showMainMenu();
  }

  async showControlMenu() {
    console.clear();
    console.log('╔════════════════════════════════════════════════════════════╗');
    console.log('║                   CONTROL DEVICES                          ║');
    console.log('╚════════════════════════════════════════════════════════════╝');
    console.log();

    const state = this.wemo.getState();
    const devices = Object.keys(state);

    if (devices.length === 0) {
      console.log('  No devices configured.');
      console.log();
      await this.question('Press Enter to return to main menu...');
      this.showMainMenu();
      return;
    }

    console.log('Select a device to control:\n');
    devices.forEach((name, index) => {
      const device = state[name];
      const stateIcon = device.state === 'on' ? '●' : '○';
      const availIcon = device.available ? '✓' : '✗';
      console.log(`  ${index + 1}. [${stateIcon}] ${name} ${!device.available ? '(OFFLINE)' : ''}`);
    });

    console.log(`  0. Back to Main Menu`);
    console.log();

    const choice = await this.question('Enter device number: ');
    const deviceIndex = parseInt(choice.trim()) - 1;

    if (choice.trim() === '0') {
      this.showMainMenu();
      return;
    }

    if (deviceIndex >= 0 && deviceIndex < devices.length) {
      await this.showDeviceControlMenu(devices[deviceIndex]);
    } else {
      console.log('\n⚠ Invalid choice.');
      await this.question('Press Enter to try again...');
      await this.showControlMenu();
    }
  }

  async showDeviceControlMenu(deviceName) {
    console.clear();
    console.log('╔════════════════════════════════════════════════════════════╗');
    console.log('║                  DEVICE CONTROL                            ║');
    console.log('╚════════════════════════════════════════════════════════════╝');
    console.log();

    const device = this.wemo.get(deviceName);

    if (!device) {
      console.log('⚠ Device not found.');
      await this.question('Press Enter to return...');
      await this.showControlMenu();
      return;
    }

    const stateIcon = device.state === 'on' ? '●' : '○';
    const statusColor = device.available ? '' : ' (OFFLINE)';

    console.log(`Device: ${deviceName}`);
    console.log(`State:  [${stateIcon}] ${device.state.toUpperCase()}${statusColor}`);
    console.log();

    if (!device.available) {
      console.log('⚠ This device is currently offline and cannot be controlled.');
      console.log();
      console.log('  0. Back');
      console.log();
      await this.question('Enter your choice: ');
      await this.showControlMenu();
      return;
    }

    console.log('  1. Turn ON');
    console.log('  2. Turn OFF');
    console.log('  3. Toggle');
    console.log('  0. Back');
    console.log();

    const choice = await this.question('Enter your choice: ');

    try {
      switch (choice.trim()) {
        case '1':
          console.log('\nTurning ON...');
          await this.wemo.set(deviceName, 'on');
          console.log('✓ Device turned ON');
          break;
        case '2':
          console.log('\nTurning OFF...');
          await this.wemo.set(deviceName, 'off');
          console.log('✓ Device turned OFF');
          break;
        case '3':
          console.log('\nToggling...');
          await this.wemo.toggle(deviceName);
          console.log('✓ Device toggled');
          break;
        case '0':
          await this.showControlMenu();
          return;
        default:
          console.log('\n⚠ Invalid choice.');
      }
    } catch (error) {
      console.log(`\n✗ Error: ${error.message}`);
    }

    await this.question('\nPress Enter to continue...');
    await this.showDeviceControlMenu(deviceName);
  }

  async addDeviceByIP() {
    console.clear();
    console.log('╔════════════════════════════════════════════════════════════╗');
    console.log('║              ADD DEVICE BY IP ADDRESS                      ║');
    console.log('╚════════════════════════════════════════════════════════════╝');
    console.log();
    console.log('This will connect directly to a Wemo device using its IP address.');
    console.log('You can find the IP in the official Wemo app or your router.\n');

    const ip = await this.question('Enter device IP address (or press Enter to cancel): ');

    if (!ip.trim()) {
      this.showMainMenu();
      return;
    }

    // Validate IP format
    if (!ip.match(/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/)) {
      console.log('\n✗ Invalid IP address format. Please use format: 192.168.x.x');
      await this.question('Press Enter to try again...');
      await this.addDeviceByIP();
      return;
    }

    const name = await this.question('Enter a name for this device: ');

    if (!name.trim()) {
      console.log('\n✗ Device name cannot be empty.');
      await this.question('Press Enter to try again...');
      await this.addDeviceByIP();
      return;
    }

    const portInput = await this.question('Enter port (press Enter for default 49153): ');
    const port = portInput.trim() ? parseInt(portInput.trim()) : 49153;

    if (isNaN(port) || port < 1 || port > 65535) {
      console.log('\n✗ Invalid port number.');
      await this.question('Press Enter to try again...');
      await this.addDeviceByIP();
      return;
    }

    console.log(`\nConnecting to ${ip}:${port}...`);

    try {
      const device = await this.wemo.addDeviceByIP(name.trim(), ip.trim(), port);
      console.log(`\n✓ Device added successfully!`);
      console.log(`   Name: ${device.name}`);
      console.log(`   IP: ${device.ip}`);
      console.log(`   UDN: ${device.udn}`);
    } catch (error) {
      console.log(`\n✗ Error: ${error.message}`);
    }

    console.log();
    await this.question('Press Enter to return to main menu...');
    this.showMainMenu();
  }

  async discoverDevices() {
    console.clear();
    console.log('╔════════════════════════════════════════════════════════════╗');
    console.log('║            DISCOVER NEW DEVICES (SSDP)                     ║');
    console.log('╚════════════════════════════════════════════════════════════╝');
    console.log();
    console.log('Scanning network for Wemo devices using SSDP...');
    console.log('This will take approximately 10 seconds...');
    console.log();
    console.log('NOTE: If SSDP discovery fails, use option 3 to add devices by IP.\n');

    try {
      const newDevices = await this.wemo.discoverNewDevices();

      console.log();
      if (newDevices.length === 0) {
        console.log('✓ Scan complete. No new devices found.');
        console.log('\nIf you know your device IPs, use option 3 from the main menu');
        console.log('to add devices directly by IP address.');
      } else {
        console.log(`✓ Found ${newDevices.length} new device(s):\n`);
        newDevices.forEach((device, index) => {
          console.log(`  ${index + 1}. ${device.udn}`);
          console.log(`     Name: ${device.name} (should be renamed)`);
          if (device.ip) {
            console.log(`     IP: ${device.ip}`);
          }
        });
        console.log('\n  Use "Manage Devices" menu to rename these devices.');
      }
    } catch (error) {
      console.log(`\n✗ Error during discovery: ${error.message}`);
    }

    console.log();
    await this.question('Press Enter to return to main menu...');
    this.showMainMenu();
  }

  async showManageMenu() {
    console.clear();
    console.log('╔════════════════════════════════════════════════════════════╗');
    console.log('║                   MANAGE DEVICES                           ║');
    console.log('╚════════════════════════════════════════════════════════════╝');
    console.log();

    const state = this.wemo.getState();
    const devices = Object.keys(state);

    if (devices.length === 0) {
      console.log('  No devices configured.');
      console.log();
      await this.question('Press Enter to return to main menu...');
      this.showMainMenu();
      return;
    }

    console.log('Select a device to manage:\n');
    devices.forEach((name, index) => {
      console.log(`  ${index + 1}. ${name}`);
    });

    console.log(`  0. Back to Main Menu`);
    console.log();

    const choice = await this.question('Enter device number: ');
    const deviceIndex = parseInt(choice.trim()) - 1;

    if (choice.trim() === '0') {
      this.showMainMenu();
      return;
    }

    if (deviceIndex >= 0 && deviceIndex < devices.length) {
      await this.showDeviceManageMenu(devices[deviceIndex]);
    } else {
      console.log('\n⚠ Invalid choice.');
      await this.question('Press Enter to try again...');
      await this.showManageMenu();
    }
  }

  async showDeviceManageMenu(deviceName) {
    console.clear();
    console.log('╔════════════════════════════════════════════════════════════╗');
    console.log('║                  MANAGE DEVICE                             ║');
    console.log('╚════════════════════════════════════════════════════════════╝');
    console.log();
    console.log(`Device: ${deviceName}`);
    console.log();
    console.log('  1. Rename Device');
    console.log('  2. Remove Device');
    console.log('  0. Back');
    console.log();

    const choice = await this.question('Enter your choice: ');

    switch (choice.trim()) {
      case '1':
        await this.renameDevice(deviceName);
        break;
      case '2':
        await this.removeDevice(deviceName);
        break;
      case '0':
        await this.showManageMenu();
        return;
      default:
        console.log('\n⚠ Invalid choice.');
        await this.question('Press Enter to try again...');
        await this.showDeviceManageMenu(deviceName);
    }
  }

  async renameDevice(deviceName) {
    console.log();
    console.log(`Current name: ${deviceName}`);
    const newName = await this.question('Enter new name (or press Enter to cancel): ');

    if (!newName.trim()) {
      await this.showDeviceManageMenu(deviceName);
      return;
    }

    try {
      // Get the UDN for this device
      const configManager = this.wemo.configManager;
      const devices = await configManager.loadDevices();
      const device = devices.find(d => d.name === deviceName);

      if (!device) {
        console.log('\n✗ Error: Device not found in configuration.');
        await this.question('Press Enter to continue...');
        await this.showManageMenu();
        return;
      }

      await this.wemo.editDeviceName(device.udn, newName.trim());
      console.log(`\n✓ Device renamed: ${deviceName} → ${newName.trim()}`);
    } catch (error) {
      console.log(`\n✗ Error: ${error.message}`);
    }

    await this.question('Press Enter to continue...');
    await this.showManageMenu();
  }

  async removeDevice(deviceName) {
    console.log();
    console.log(`⚠ WARNING: This will permanently remove "${deviceName}" from configuration.`);
    const confirm = await this.question('Are you sure? (yes/no): ');

    if (confirm.trim().toLowerCase() !== 'yes') {
      console.log('\nCancelled.');
      await this.question('Press Enter to continue...');
      await this.showDeviceManageMenu(deviceName);
      return;
    }

    try {
      // Get the UDN for this device
      const configManager = this.wemo.configManager;
      const devices = await configManager.loadDevices();
      const device = devices.find(d => d.name === deviceName);

      if (!device) {
        console.log('\n✗ Error: Device not found in configuration.');
        await this.question('Press Enter to continue...');
        await this.showManageMenu();
        return;
      }

      await this.wemo.deleteDevice(device.udn);
      console.log(`\n✓ Device removed: ${deviceName}`);
    } catch (error) {
      console.log(`\n✗ Error: ${error.message}`);
    }

    await this.question('Press Enter to continue...');
    await this.showManageMenu();
  }

  async reloadConfig() {
    console.clear();
    console.log('╔════════════════════════════════════════════════════════════╗');
    console.log('║                RELOAD CONFIGURATION                        ║');
    console.log('╚════════════════════════════════════════════════════════════╝');
    console.log();
    console.log('Reloading configuration from files...');
    console.log();

    try {
      await this.wemo.reloadConfig();
      console.log('✓ Configuration reloaded successfully.');
    } catch (error) {
      console.log(`✗ Error: ${error.message}`);
    }

    console.log();
    await this.question('Press Enter to return to main menu...');
    this.showMainMenu();
  }

  async showSettings() {
    console.clear();
    console.log('╔════════════════════════════════════════════════════════════╗');
    console.log('║                      SETTINGS                              ║');
    console.log('╚════════════════════════════════════════════════════════════╝');
    console.log();

    const settings = await this.wemo.configManager.loadSettings();

    console.log(`Current Settings:\n`);
    console.log(`  Polling Interval: ${settings.pollingInterval / 1000} seconds`);
    console.log();
    console.log('  1. Change Polling Interval');
    console.log('  0. Back to Main Menu');
    console.log();

    const choice = await this.question('Enter your choice: ');

    switch (choice.trim()) {
      case '1':
        await this.changePollingInterval();
        break;
      case '0':
        this.showMainMenu();
        return;
      default:
        console.log('\n⚠ Invalid choice.');
        await this.question('Press Enter to try again...');
        await this.showSettings();
    }
  }

  async changePollingInterval() {
    console.log();
    const settings = await this.wemo.configManager.loadSettings();
    console.log(`Current polling interval: ${settings.pollingInterval / 1000} seconds`);

    const input = await this.question('Enter new interval in seconds (or press Enter to cancel): ');

    if (!input.trim()) {
      await this.showSettings();
      return;
    }

    const seconds = parseInt(input.trim());

    if (isNaN(seconds) || seconds < 10) {
      console.log('\n⚠ Invalid input. Minimum is 10 seconds.');
      await this.question('Press Enter to try again...');
      await this.changePollingInterval();
      return;
    }

    try {
      settings.pollingInterval = seconds * 1000;
      await this.wemo.configManager.saveSettings(settings);
      console.log(`\n✓ Polling interval updated to ${seconds} seconds.`);
      console.log('  Changes will take effect after reloading configuration.');
    } catch (error) {
      console.log(`\n✗ Error: ${error.message}`);
    }

    await this.question('Press Enter to continue...');
    await this.showSettings();
  }

  async exit() {
    console.clear();
    console.log('\nShutting down Wemo Control System...');
    await this.wemo.stop();
    this.rl.close();
    console.log('Goodbye!\n');
    process.exit(0);
  }
}

// Handle Ctrl+C gracefully
process.on('SIGINT', async () => {
  console.log('\n\nReceived interrupt signal. Shutting down...');
  process.exit(0);
});

// Start the CLI
const cli = new WemoCLI();
cli.start().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
