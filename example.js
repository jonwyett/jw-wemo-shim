const WemoShim = require('./index');

// Example usage of the WemoShim library

async function main() {
  // Create a new instance of the shim
  const wemo = new WemoShim('./config');

  // Set up event listeners
  wemo.on('ready', () => {
    console.log('Wemo shim is ready!');
    console.log('Current state:', wemo.getState());
  });

  wemo.on('stateChange', (data) => {
    console.log(`State changed for ${data.name}: ${data.oldState} -> ${data.newState}`);
  });

  wemo.on('deviceLost', (name) => {
    console.log(`Device lost: ${name}`);
  });

  wemo.on('deviceFound', (name) => {
    console.log(`Device found: ${name}`);
  });

  wemo.on('deviceAdded', (device) => {
    console.log(`New device added: ${device.udn}`);
  });

  wemo.on('deviceRemoved', (device) => {
    console.log(`Device removed: ${device.name}`);
  });

  wemo.on('deviceRenamed', (data) => {
    console.log(`Device renamed: ${data.oldName} -> ${data.newName}`);
  });

  // Start the shim
  await wemo.start();

  // Wait a bit for devices to be discovered
  await new Promise(resolve => setTimeout(resolve, 2000));

  // Example 1: Get state of a specific device
  // const livingRoomLamp = wemo.get('livingRoomLamp');
  // if (livingRoomLamp) {
  //   console.log('Living room lamp state:', livingRoomLamp);
  // }

  // Example 2: Turn a device on
  // try {
  //   await wemo.set('livingRoomLamp', 'on');
  //   console.log('Turned on living room lamp');
  // } catch (error) {
  //   console.error('Error controlling device:', error.message);
  // }

  // Example 3: Toggle a device
  // try {
  //   await wemo.toggle('livingRoomLamp');
  //   console.log('Toggled living room lamp');
  // } catch (error) {
  //   console.error('Error toggling device:', error.message);
  // }

  // Example 4: Discover new devices on the network
  // const newDevices = await wemo.discoverNewDevices();
  // console.log(`Found ${newDevices.length} new device(s)`);

  // Example 5: Rename a device (requires the UDN)
  // try {
  //   await wemo.editDeviceName('uuid:Socket-1_0-SERIALNUMBER1', 'bedroomLamp');
  //   console.log('Device renamed');
  // } catch (error) {
  //   console.error('Error renaming device:', error.message);
  // }

  // Example 6: Delete a device (requires the UDN)
  // try {
  //   await wemo.deleteDevice('uuid:Socket-1_0-SERIALNUMBER1');
  //   console.log('Device deleted');
  // } catch (error) {
  //   console.error('Error deleting device:', error.message);
  // }

  // Example 7: Reload configuration from files
  // await wemo.reloadConfig();
  // console.log('Configuration reloaded');

  // Keep the script running to observe events
  console.log('Monitoring devices... Press Ctrl+C to exit');
}

// Handle graceful shutdown
process.on('SIGINT', () => {
  console.log('\nShutting down...');
  process.exit(0);
});

main().catch(console.error);
