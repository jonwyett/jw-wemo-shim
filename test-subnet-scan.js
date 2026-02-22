const http = require('http');
const os = require('os');

console.log('╔════════════════════════════════════════════════════════════╗');
console.log('║         SUBNET SCAN FOR WEMO DEVICES                      ║');
console.log('╚════════════════════════════════════════════════════════════╝');
console.log();
console.log('This will scan your local subnet for Wemo devices directly,');
console.log('bypassing SSDP multicast discovery.\n');

// Get local network info
const interfaces = os.networkInterfaces();
let localIP = null;
let subnet = null;

for (const name in interfaces) {
  for (const iface of interfaces[name]) {
    if (iface.family === 'IPv4' && !iface.internal) {
      // Prefer 192.168.23.x network
      if (iface.address.startsWith('192.168.23.')) {
        localIP = iface.address;
        const parts = localIP.split('.');
        subnet = `${parts[0]}.${parts[1]}.${parts[2]}`;
        break;
      }
    }
  }
  if (subnet) break;
}

if (!subnet) {
  console.log('✗ Could not determine local subnet.');
  process.exit(1);
}

console.log(`Local IP: ${localIP}`);
console.log(`Scanning subnet: ${subnet}.1-254\n`);
console.log('Testing known Wemo ports: 49153, 49152, 49154\n');

const wemoPorts = [49153, 49152, 49154];
const foundDevices = [];
let scanned = 0;
const totalScans = 254 * wemoPorts.length;

function testDevice(ip, port) {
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

          foundDevices.push({
            ip: ip,
            port: port,
            name: friendlyNameMatch ? friendlyNameMatch[1] : 'Unknown',
            udn: udnMatch ? udnMatch[1] : 'Unknown'
          });

          console.log(`\n✓ FOUND: ${friendlyNameMatch ? friendlyNameMatch[1] : 'Unknown'}`);
          console.log(`   IP: ${ip}:${port}`);
          console.log(`   UDN: ${udnMatch ? udnMatch[1] : 'Unknown'}`);
        }
        resolve();
      });
    });

    req.on('error', () => { resolve(); });
    req.on('timeout', () => { req.destroy(); resolve(); });
    req.end();
  });
}

async function scanSubnet() {
  console.log('Scanning... (this may take 1-2 minutes)\n');

  const promises = [];

  for (let i = 1; i <= 254; i++) {
    const ip = `${subnet}.${i}`;

    for (const port of wemoPorts) {
      const promise = testDevice(ip, port).then(() => {
        scanned++;
        if (scanned % 100 === 0) {
          process.stdout.write(`\rProgress: ${scanned}/${totalScans} (${Math.round(scanned/totalScans*100)}%)`);
        }
      });

      promises.push(promise);

      // Limit concurrent requests to avoid overwhelming the network
      if (promises.length >= 50) {
        await Promise.race(promises);
        promises.splice(promises.findIndex(p => p), 1);
      }
    }
  }

  await Promise.all(promises);

  console.log(`\n\n╔════════════════════════════════════════════════════════════╗`);
  console.log('║                   SCAN COMPLETE                            ║');
  console.log('╚════════════════════════════════════════════════════════════╝\n');

  if (foundDevices.length === 0) {
    console.log('✗ No Wemo devices found on subnet.\n');
    console.log('Possible reasons:');
    console.log('  - Devices are on a different subnet/VLAN');
    console.log('  - Devices are powered off');
    console.log('  - Firewall blocking outbound connections');
    console.log('  - Devices using non-standard ports\n');
  } else {
    console.log(`✓ Found ${foundDevices.length} Wemo device(s):\n`);
    foundDevices.forEach((device, index) => {
      console.log(`  ${index + 1}. ${device.name}`);
      console.log(`     IP: ${device.ip}:${device.port}`);
      console.log(`     UDN: ${device.udn}`);
      console.log();
    });

    console.log('You can add these devices using option 3 in the CLI!\n');
  }

  process.exit(0);
}

scanSubnet().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
