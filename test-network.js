const dgram = require('dgram');
const os = require('os');

console.log('╔════════════════════════════════════════════════════════════╗');
console.log('║         WEMO NETWORK & SSDP DIAGNOSTIC TOOL               ║');
console.log('╚════════════════════════════════════════════════════════════╝');
console.log();

// Step 1: Check network interfaces
console.log('[STEP 1] Checking Network Interfaces...\n');

const networkInterfaces = os.networkInterfaces();
const activeInterfaces = [];

Object.keys(networkInterfaces).forEach((ifaceName) => {
  const iface = networkInterfaces[ifaceName];
  iface.forEach((details) => {
    if (details.family === 'IPv4' && !details.internal) {
      activeInterfaces.push({
        name: ifaceName,
        address: details.address,
        netmask: details.netmask,
        mac: details.mac
      });
      console.log(`✓ Found network interface: ${ifaceName}`);
      console.log(`  IPv4 Address: ${details.address}`);
      console.log(`  Netmask:      ${details.netmask}`);
      console.log(`  MAC Address:  ${details.mac}`);
      console.log();
    }
  });
});

if (activeInterfaces.length === 0) {
  console.log('✗ No active IPv4 network interfaces found!');
  console.log('  Your computer may not be connected to a network.\n');
  process.exit(1);
}

// Step 2: Test SSDP multicast listening
console.log('[STEP 2] Testing SSDP Multicast Reception (UDP 1900)...\n');
console.log('Setting up SSDP listener on 239.255.255.250:1900...');

const SSDP_MULTICAST_ADDR = '239.255.255.250';
const SSDP_PORT = 1900;

const ssdpListener = dgram.createSocket({ type: 'udp4', reuseAddr: true });
let ssdpMessagesReceived = 0;
const uniqueDevices = new Set();

ssdpListener.on('error', (err) => {
  console.log(`\n✗ SSDP Listener Error: ${err.message}`);
  console.log('  This likely means:');
  console.log('  - Port 1900 is already in use by another application');
  console.log('  - Firewall is blocking UDP port 1900');
  console.log('  - Insufficient permissions to bind to port 1900');
  console.log();
});

ssdpListener.on('listening', () => {
  const address = ssdpListener.address();
  console.log(`✓ SSDP listener started on ${address.address}:${address.port}`);

  try {
    ssdpListener.addMembership(SSDP_MULTICAST_ADDR);
    console.log(`✓ Joined multicast group ${SSDP_MULTICAST_ADDR}`);
    console.log('  Now listening for SSDP announcements...\n');
  } catch (err) {
    console.log(`✗ Error joining multicast group: ${err.message}\n`);
  }
});

ssdpListener.on('message', (msg, rinfo) => {
  ssdpMessagesReceived++;
  const message = msg.toString();

  // Check if it's a Wemo device
  const isWemo = message.toLowerCase().includes('wemo') ||
                 message.toLowerCase().includes('belkin');

  if (isWemo) {
    uniqueDevices.add(rinfo.address);
    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('★ WEMO DEVICE DETECTED!');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`From: ${rinfo.address}:${rinfo.port}`);
    console.log(`Size: ${rinfo.size} bytes`);
    console.log('\nMessage:');
    console.log(message);
    console.log();
  } else if (ssdpMessagesReceived <= 5) {
    // Show first few non-Wemo messages to confirm SSDP is working
    console.log(`\n[SSDP Message #${ssdpMessagesReceived} - Non-Wemo device]`);
    console.log(`From: ${rinfo.address}:${rinfo.port}`);
    console.log(`Preview: ${message.split('\n')[0]}`);
  }
});

try {
  ssdpListener.bind(SSDP_PORT);
} catch (err) {
  console.log(`✗ Failed to bind to port ${SSDP_PORT}: ${err.message}\n`);
}

// Step 3: Send SSDP M-SEARCH query
console.log('[STEP 3] Sending SSDP M-SEARCH Query...\n');

setTimeout(() => {
  const msearchSocket = dgram.createSocket('udp4');

  // M-SEARCH message for Belkin devices
  const msearch = [
    'M-SEARCH * HTTP/1.1',
    'HOST: 239.255.255.250:1900',
    'MAN: "ssdp:discover"',
    'MX: 3',
    'ST: urn:Belkin:device:**',
    '',
    ''
  ].join('\r\n');

  console.log('Sending M-SEARCH for Belkin/Wemo devices...');
  console.log('Query content:');
  console.log(msearch);
  console.log();

  msearchSocket.send(
    msearch,
    0,
    msearch.length,
    SSDP_PORT,
    SSDP_MULTICAST_ADDR,
    (err) => {
      if (err) {
        console.log(`✗ Error sending M-SEARCH: ${err.message}`);
      } else {
        console.log('✓ M-SEARCH query sent successfully');
        console.log('  Waiting for device responses...\n');
      }
      msearchSocket.close();
    }
  );
}, 2000);

// Summary after timeout
setTimeout(() => {
  console.log('\n\n╔════════════════════════════════════════════════════════════╗');
  console.log('║                   DIAGNOSTIC SUMMARY                       ║');
  console.log('╚════════════════════════════════════════════════════════════╝\n');

  console.log(`Network Interfaces Found: ${activeInterfaces.length}`);
  console.log(`SSDP Messages Received:   ${ssdpMessagesReceived}`);
  console.log(`Wemo Devices Detected:    ${uniqueDevices.size}\n`);

  if (uniqueDevices.size > 0) {
    console.log('✓ SUCCESS: Wemo devices found on network!\n');
    console.log('Wemo device IPs:');
    uniqueDevices.forEach(ip => console.log(`  - ${ip}`));
    console.log('\nThe network is working correctly. The issue may be with');
    console.log('the wemo-client library or how we\'re using it.\n');
  } else if (ssdpMessagesReceived > 0) {
    console.log('⚠ PARTIAL SUCCESS: SSDP is working, but no Wemo devices detected.\n');
    console.log('This means:');
    console.log('  ✓ Firewall is allowing SSDP traffic');
    console.log('  ✓ Multicast is working on your network');
    console.log('  ✗ No Wemo devices responded to discovery\n');
    console.log('Possible causes:');
    console.log('  1. Wemo devices are on a different network/VLAN');
    console.log('  2. Wemo devices are powered off or in setup mode');
    console.log('  3. Router is blocking multicast between devices');
    console.log('  4. Devices need to be reset\n');
  } else {
    console.log('✗ FAILURE: No SSDP traffic detected at all.\n');
    console.log('This likely means:');
    console.log('  ✗ Firewall is blocking UDP port 1900');
    console.log('  ✗ Multicast is disabled on your network');
    console.log('  ✗ Windows Firewall or antivirus is blocking SSDP\n');
    console.log('To fix on Windows:');
    console.log('  1. Open Windows Defender Firewall');
    console.log('  2. Click "Allow an app through firewall"');
    console.log('  3. Ensure Node.js has both Private and Public network access');
    console.log('  4. Or temporarily disable firewall to test\n');
    console.log('To test manually:');
    console.log('  netsh advfirewall firewall add rule name="SSDP" dir=in action=allow protocol=UDP localport=1900');
    console.log();
  }

  console.log('Diagnostic complete. Press Ctrl+C to exit.\n');

  ssdpListener.close();
}, 20000);

// Handle graceful exit
process.on('SIGINT', () => {
  console.log('\n\nStopping diagnostics...');
  ssdpListener.close();
  process.exit(0);
});

console.log('Running diagnostics for 20 seconds...');
console.log('Press Ctrl+C to stop early.\n');
