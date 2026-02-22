const Wemo = require('wemo-client');

console.log('╔════════════════════════════════════════════════════════════╗');
console.log('║           WEMO DEVICE DISCOVERY DIAGNOSTIC                ║');
console.log('╚════════════════════════════════════════════════════════════╝');
console.log();
console.log('Testing Wemo device discovery on local network...');
console.log('This will run for 30 seconds to capture all devices.\n');

const wemo = new Wemo();
const discoveredDevices = [];
let deviceCount = 0;

// Method 1: Using discover with callback
console.log('[METHOD 1] Using wemo.discover(callback)...\n');

const discoveryCallback = (deviceInfo) => {
  deviceCount++;
  console.log(`\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  console.log(`Device #${deviceCount} discovered:`);
  console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  console.log(`Friendly Name: ${deviceInfo.friendlyName || 'N/A'}`);
  console.log(`Device Type:   ${deviceInfo.deviceType || 'N/A'}`);
  console.log(`UDN:           ${deviceInfo.UDN || 'N/A'}`);
  console.log(`Host:          ${deviceInfo.host || 'N/A'}`);
  console.log(`Port:          ${deviceInfo.port || 'N/A'}`);
  console.log(`MAC Address:   ${deviceInfo.macAddress || 'N/A'}`);
  console.log(`Serial:        ${deviceInfo.serialNumber || 'N/A'}`);
  console.log();
  console.log('Full device info object:');
  console.log(JSON.stringify(deviceInfo, null, 2));
  console.log();

  discoveredDevices.push(deviceInfo);

  // Try to get the client and check its state
  try {
    const client = wemo.client(deviceInfo);
    console.log('Attempting to get device state...');

    client.getBinaryState((err, state) => {
      if (err) {
        console.log(`✗ Error getting state: ${err.message}`);
      } else {
        const stateStr = parseInt(state) === 1 ? 'ON' : 'OFF';
        console.log(`✓ Current state: ${stateStr} (raw value: ${state})`);
      }
    });
  } catch (error) {
    console.log(`✗ Error creating client: ${error.message}`);
  }
};

// Start discovery
try {
  wemo.discover(discoveryCallback);
  console.log('✓ Discovery started successfully.\n');
} catch (error) {
  console.log(`✗ Error starting discovery: ${error.message}`);
  console.log(error);
}

// Summary after timeout
setTimeout(() => {
  console.log('\n\n╔════════════════════════════════════════════════════════════╗');
  console.log('║                   DISCOVERY SUMMARY                        ║');
  console.log('╚════════════════════════════════════════════════════════════╝\n');

  if (discoveredDevices.length === 0) {
    console.log('✗ No devices discovered.\n');
    console.log('Troubleshooting steps:');
    console.log('  1. Verify devices are powered on');
    console.log('  2. Verify devices are on the same network');
    console.log('  3. Check if firewall is blocking SSDP (UDP port 1900)');
    console.log('  4. Try restarting your Wemo devices');
    console.log('  5. Check network interface - Wemo uses SSDP multicast');
    console.log();
    console.log('Network Information:');
    const os = require('os');
    const networkInterfaces = os.networkInterfaces();
    console.log(JSON.stringify(networkInterfaces, null, 2));
  } else {
    console.log(`✓ Successfully discovered ${discoveredDevices.length} device(s):\n`);
    discoveredDevices.forEach((device, index) => {
      console.log(`  ${index + 1}. ${device.friendlyName || 'Unknown'}`);
      console.log(`     UDN: ${device.UDN}`);
      console.log(`     Host: ${device.host}:${device.port}`);
      console.log();
    });
  }

  console.log('Discovery test complete.');
  console.log('Press Ctrl+C to exit.\n');
}, 30000);

// Keep the process alive
console.log('Listening for devices... (will run for 30 seconds)');
console.log('Press Ctrl+C to stop early.\n');

// Handle graceful exit
process.on('SIGINT', () => {
  console.log('\n\nStopping discovery...');
  console.log(`Discovered ${discoveredDevices.length} device(s) before exit.`);
  process.exit(0);
});
