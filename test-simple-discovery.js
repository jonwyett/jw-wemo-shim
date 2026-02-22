// Exact replica of the backup/index.js discovery pattern
// This is known to have worked before

var Wemo = require('wemo-client');
var wemo = new Wemo();

console.log('╔════════════════════════════════════════════════════════════╗');
console.log('║         SIMPLE WEMO DISCOVERY TEST (Backup Pattern)       ║');
console.log('╚════════════════════════════════════════════════════════════╝');
console.log();
console.log('Using the exact pattern from backup/index.js...');
console.log('Listening for 30 seconds...\n');

var foundDevices = [];

function foundDevice(err, deviceInfo) {
  if (err) {
    console.log('Error in callback:', err);
    return;
  }

  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('✓ DEVICE FOUND!');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('Friendly Name:', deviceInfo.friendlyName || 'N/A');
  console.log('Device Type:', deviceInfo.deviceType || 'N/A');
  console.log('Host:', deviceInfo.host || 'N/A');
  console.log('Port:', deviceInfo.port || 'N/A');
  console.log('UDN:', deviceInfo.UDN || 'N/A');
  console.log();

  foundDevices.push(deviceInfo);

  // Try to create client and get state
  try {
    var client = wemo.client(deviceInfo);

    client.getBinaryState(function(err, state) {
      if (err) {
        console.log('  Error getting state:', err.message);
      } else {
        var stateStr = state == '1' ? 'ON' : 'OFF';
        console.log('  Current State:', stateStr);
      }
      console.log();
    });
  } catch (error) {
    console.log('  Error creating client:', error.message);
    console.log();
  }
}

// Start discovery - exact same way as backup code
console.log('Starting discovery with wemo.discover(callback)...\n');
wemo.discover(foundDevice);

// Summary after 30 seconds
setTimeout(function() {
  console.log('\n╔════════════════════════════════════════════════════════════╗');
  console.log('║                   DISCOVERY COMPLETE                       ║');
  console.log('╚════════════════════════════════════════════════════════════╝\n');

  if (foundDevices.length === 0) {
    console.log('✗ No devices discovered.\n');
    console.log('Troubleshooting:');
    console.log('  1. Is Node.js allowed through Windows Firewall?');
    console.log('  2. Try running as Administrator');
    console.log('  3. Check if your backup code works on this same machine');
    console.log('  4. Verify devices are on same network (192.168.23.x)');
    console.log();
    console.log('To check Windows Firewall:');
    console.log('  - Open Windows Defender Firewall');
    console.log('  - Click "Allow an app through firewall"');
    console.log('  - Look for Node.js and ensure Private network is checked');
    console.log();
  } else {
    console.log('✓ Found ' + foundDevices.length + ' device(s):\n');
    foundDevices.forEach(function(device, index) {
      console.log('  ' + (index + 1) + '. ' + device.friendlyName);
      console.log('     ' + device.host + ':' + device.port);
      console.log('     ' + device.UDN);
      console.log();
    });
  }

  console.log('Test complete. Press Ctrl+C to exit.\n');
}, 30000);

console.log('Waiting for devices...');
console.log('(This will run for 30 seconds)\n');

// Handle Ctrl+C
process.on('SIGINT', function() {
  console.log('\n\nInterrupted. Found ' + foundDevices.length + ' device(s) before exit.');
  process.exit(0);
});
