const dgram = require('dgram');
const os = require('os');

console.log('╔════════════════════════════════════════════════════════════╗');
console.log('║      DETAILED SSDP DISCOVERY TEST (HTTP Responses)        ║');
console.log('╚════════════════════════════════════════════════════════════╝');
console.log();

const SSDP_MULTICAST_ADDR = '239.255.255.250';
const SSDP_PORT = 1900;

// Show network info
console.log('[INFO] Network Interfaces:\n');
const networkInterfaces = os.networkInterfaces();
Object.keys(networkInterfaces).forEach((ifaceName) => {
  const iface = networkInterfaces[ifaceName];
  iface.forEach((details) => {
    if (details.family === 'IPv4' && !details.internal) {
      console.log(`  ${ifaceName}: ${details.address}`);
    }
  });
});
console.log();

// Create socket that will receive unicast responses
const searchSocket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
const responses = [];

searchSocket.on('error', (err) => {
  console.log(`✗ Socket Error: ${err.message}\n`);
});

searchSocket.on('listening', () => {
  const address = searchSocket.address();
  console.log(`✓ Search socket listening on ${address.address}:${address.port}\n`);

  // Now send the M-SEARCH
  sendMSearch();
});

searchSocket.on('message', (msg, rinfo) => {
  const message = msg.toString();

  // Filter out our own M-SEARCH queries (they start with "M-SEARCH")
  if (message.startsWith('M-SEARCH')) {
    return; // Ignore our own queries
  }

  // This should be an HTTP response
  if (message.startsWith('HTTP')) {
    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('★ SSDP RESPONSE RECEIVED!');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`From: ${rinfo.address}:${rinfo.port}`);
    console.log(`Size: ${rinfo.size} bytes\n`);

    // Parse response
    const lines = message.split('\r\n');
    const headers = {};

    console.log('Response Headers:');
    lines.forEach(line => {
      const colonIndex = line.indexOf(':');
      if (colonIndex > 0) {
        const key = line.substring(0, colonIndex).trim();
        const value = line.substring(colonIndex + 1).trim();
        headers[key.toUpperCase()] = value;
        console.log(`  ${key}: ${value}`);
      }
    });
    console.log();

    // Check if it's a Wemo device
    const location = headers['LOCATION'] || '';
    const server = headers['SERVER'] || '';
    const st = headers['ST'] || '';

    const isWemo = location.toLowerCase().includes('setup.xml') ||
                   server.toLowerCase().includes('belkin') ||
                   st.toLowerCase().includes('belkin');

    if (isWemo) {
      console.log('🎯 THIS IS A WEMO DEVICE!');

      if (location) {
        console.log(`\nDevice setup URL: ${location}`);
        console.log('You can visit this URL in a browser to see device details.');
      }
    } else {
      console.log('ℹ This is not a Wemo device (different UPnP device on network)');
    }
    console.log();

    responses.push({
      from: rinfo.address,
      headers: headers,
      isWemo: isWemo,
      raw: message
    });
  }
});

function sendMSearch() {
  console.log('[ACTION] Sending M-SEARCH queries...\n');

  // Try multiple search targets
  const searchTargets = [
    'urn:Belkin:device:**',           // Belkin devices
    'upnp:rootdevice',                // All UPnP root devices
    'ssdp:all'                        // All SSDP devices
  ];

  searchTargets.forEach((st, index) => {
    setTimeout(() => {
      const msearch = [
        'M-SEARCH * HTTP/1.1',
        `HOST: ${SSDP_MULTICAST_ADDR}:${SSDP_PORT}`,
        'MAN: "ssdp:discover"',
        'MX: 3',
        `ST: ${st}`,
        '',
        ''
      ].join('\r\n');

      console.log(`[${index + 1}/${searchTargets.length}] Sending M-SEARCH for: ${st}`);

      searchSocket.send(
        msearch,
        0,
        msearch.length,
        SSDP_PORT,
        SSDP_MULTICAST_ADDR,
        (err) => {
          if (err) {
            console.log(`    ✗ Error: ${err.message}`);
          } else {
            console.log(`    ✓ Sent successfully`);
          }
        }
      );
    }, index * 1000); // Stagger by 1 second each
  });

  console.log('\nWaiting for responses...\n');
}

// Bind to random port (OS will assign)
searchSocket.bind();

// Summary after timeout
setTimeout(() => {
  console.log('\n\n╔════════════════════════════════════════════════════════════╗');
  console.log('║                   DISCOVERY SUMMARY                        ║');
  console.log('╚════════════════════════════════════════════════════════════╝\n');

  const wemoDevices = responses.filter(r => r.isWemo);
  const otherDevices = responses.filter(r => !r.isWemo);

  console.log(`Total SSDP Responses: ${responses.length}`);
  console.log(`Wemo Devices Found:   ${wemoDevices.length}`);
  console.log(`Other UPnP Devices:   ${otherDevices.length}\n`);

  if (wemoDevices.length > 0) {
    console.log('✓ SUCCESS! Wemo devices found:\n');
    wemoDevices.forEach((device, index) => {
      console.log(`  Device ${index + 1}:`);
      console.log(`    IP: ${device.from}`);
      if (device.headers['LOCATION']) {
        console.log(`    Setup URL: ${device.headers['LOCATION']}`);
      }
      if (device.headers['SERVER']) {
        console.log(`    Server: ${device.headers['SERVER']}`);
      }
      console.log();
    });

    console.log('Next steps:');
    console.log('  - The wemo-client library should be able to discover these devices');
    console.log('  - The issue may be in how wemo-client is configured or a bug in the library\n');
  } else if (otherDevices.length > 0) {
    console.log('⚠ Found other UPnP devices but NO Wemo devices.\n');
    console.log('Other devices found:');
    otherDevices.forEach((device, index) => {
      console.log(`  ${index + 1}. ${device.from} - ${device.headers['SERVER'] || 'Unknown'}`);
    });
    console.log();
    console.log('Possible issues:');
    console.log('  1. Wemo devices are on a different subnet');
    console.log('  2. Wemo devices are powered off or malfunctioning');
    console.log('  3. Network router is filtering multicast between devices');
    console.log('  4. Wemo devices may need to be reset/reconfigured\n');
    console.log('Try:');
    console.log('  - Restart your Wemo devices (unplug for 10 seconds)');
    console.log('  - Check the official Wemo app to see what IP they have');
    console.log('  - Verify they are on 192.168.23.x network (same as your PC)\n');
  } else {
    console.log('✗ No SSDP/UPnP devices responded at all.\n');
    console.log('This suggests:');
    console.log('  - Router may be blocking multicast traffic');
    console.log('  - No UPnP devices are active on the network');
    console.log('  - Network isolation is enabled (AP isolation)\n');
  }

  searchSocket.close();
  console.log('Test complete.\n');
  process.exit(0);
}, 15000); // Run for 15 seconds

// Handle graceful exit
process.on('SIGINT', () => {
  console.log('\n\nStopping test...');
  searchSocket.close();
  process.exit(0);
});
