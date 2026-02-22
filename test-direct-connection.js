const http = require('http');
const readline = require('readline');

console.log('╔════════════════════════════════════════════════════════════╗');
console.log('║         DIRECT WEMO DEVICE CONNECTION TEST                ║');
console.log('╚════════════════════════════════════════════════════════════╝');
console.log();
console.log('This test will try to connect directly to a Wemo device');
console.log('if you know its IP address from the Wemo app.\n');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

function question(query) {
  return new Promise((resolve) => {
    rl.question(query, resolve);
  });
}

async function testDevice(ip) {
  console.log(`\n[TEST] Connecting to ${ip}...\n`);

  // Test 1: Try to get setup.xml (standard for Wemo devices)
  console.log('[1/3] Fetching device description (setup.xml)...');

  return new Promise((resolve) => {
    const options = {
      hostname: ip,
      port: 49153, // Standard Wemo port (sometimes 49152 or 49154)
      path: '/setup.xml',
      method: 'GET',
      timeout: 5000
    };

    const req = http.request(options, (res) => {
      let data = '';

      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        console.log(`      ✓ Response received (${res.statusCode})`);

        if (data.toLowerCase().includes('belkin') || data.toLowerCase().includes('wemo')) {
          console.log('      ✓ Confirmed: This is a Wemo device!\n');
          console.log('Device Description:');
          console.log('─'.repeat(60));

          // Parse basic info
          const friendlyNameMatch = data.match(/<friendlyName>(.*?)<\/friendlyName>/);
          const modelNameMatch = data.match(/<modelName>(.*?)<\/modelName>/);
          const serialMatch = data.match(/<serialNumber>(.*?)<\/serialNumber>/);
          const udnMatch = data.match(/<UDN>(.*?)<\/UDN>/);

          if (friendlyNameMatch) console.log(`Friendly Name: ${friendlyNameMatch[1]}`);
          if (modelNameMatch) console.log(`Model:         ${modelNameMatch[1]}`);
          if (serialMatch) console.log(`Serial:        ${serialMatch[1]}`);
          if (udnMatch) console.log(`UDN:           ${udnMatch[1]}`);

          console.log('─'.repeat(60));
          console.log();

          // Test getting state
          testBinaryState(ip, options.port);
        } else {
          console.log('      ⚠ Device responded but may not be a Wemo device\n');
          console.log('Response preview:');
          console.log(data.substring(0, 200));
          resolve();
        }
      });
    });

    req.on('error', (err) => {
      console.log(`      ✗ Error: ${err.message}`);

      if (err.code === 'ECONNREFUSED') {
        console.log('      Port 49153 refused. Trying alternate ports...\n');
        tryAlternatePorts(ip);
      } else if (err.code === 'ETIMEDOUT' || err.code === 'EHOSTUNREACH') {
        console.log('      Device is not reachable at this IP address.\n');
        resolve();
      } else {
        console.log();
        resolve();
      }
    });

    req.on('timeout', () => {
      console.log('      ✗ Connection timeout\n');
      req.destroy();
      resolve();
    });

    req.end();
  });
}

function tryAlternatePorts(ip) {
  const ports = [49152, 49154, 49155];

  console.log(`[2/3] Trying alternate ports on ${ip}...`);

  ports.forEach((port, index) => {
    setTimeout(() => {
      console.log(`      Testing port ${port}...`);

      const options = {
        hostname: ip,
        port: port,
        path: '/setup.xml',
        method: 'GET',
        timeout: 3000
      };

      const req = http.request(options, (res) => {
        console.log(`      ✓ Port ${port} is open! (Status: ${res.statusCode})`);

        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          if (data.toLowerCase().includes('wemo')) {
            console.log(`      ✓ Found Wemo device on port ${port}!\n`);
            testBinaryState(ip, port);
          }
        });
      });

      req.on('error', (err) => {
        if (err.code !== 'ECONNREFUSED' && err.code !== 'ETIMEDOUT') {
          console.log(`      ✗ Port ${port}: ${err.message}`);
        }
      });

      req.on('timeout', () => {
        req.destroy();
      });

      req.end();
    }, index * 1000);
  });
}

function testBinaryState(ip, port) {
  console.log(`[3/3] Testing control commands (getting device state)...`);

  const soap = `<?xml version="1.0" encoding="utf-8"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">
  <s:Body>
    <u:GetBinaryState xmlns:u="urn:Belkin:service:basicevent:1"></u:GetBinaryState>
  </s:Body>
</s:Envelope>`;

  const options = {
    hostname: ip,
    port: port,
    path: '/upnp/control/basicevent1',
    method: 'POST',
    timeout: 5000,
    headers: {
      'Content-Type': 'text/xml; charset="utf-8"',
      'Content-Length': Buffer.byteLength(soap),
      'SOAPACTION': '"urn:Belkin:service:basicevent:1#GetBinaryState"'
    }
  };

  const req = http.request(options, (res) => {
    let data = '';

    res.on('data', (chunk) => {
      data += chunk;
    });

    res.on('end', () => {
      const stateMatch = data.match(/<BinaryState>(\d)<\/BinaryState>/);
      if (stateMatch) {
        const state = stateMatch[1] === '1' ? 'ON' : 'OFF';
        console.log(`      ✓ Device state: ${state}`);
        console.log(`      ✓ Control commands are working!\n`);

        console.log('═'.repeat(60));
        console.log('SUCCESS! Device is accessible and controllable.');
        console.log(`Device IP: ${ip}`);
        console.log(`Device Port: ${port}`);
        console.log('═'.repeat(60));
        console.log();
      } else {
        console.log(`      ⚠ Unexpected response format\n`);
      }

      askForAnother();
    });
  });

  req.on('error', (err) => {
    console.log(`      ✗ Error getting state: ${err.message}\n`);
    askForAnother();
  });

  req.on('timeout', () => {
    console.log('      ✗ Timeout getting state\n');
    req.destroy();
    askForAnother();
  });

  req.write(soap);
  req.end();
}

async function askForAnother() {
  const another = await question('\nTest another device? (y/n): ');
  if (another.toLowerCase() === 'y') {
    await main();
  } else {
    console.log('\nTest complete.\n');
    rl.close();
    process.exit(0);
  }
}

async function main() {
  console.log('Enter the IP address of your Wemo device.');
  console.log('(You can find this in the official Wemo app under device settings)\n');

  const ip = await question('Wemo device IP address: ');

  if (!ip.match(/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/)) {
    console.log('\n✗ Invalid IP address format. Please use format: 192.168.x.x\n');
    await main();
    return;
  }

  await testDevice(ip.trim());
}

main();
