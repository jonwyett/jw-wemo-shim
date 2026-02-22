# Project Plan: Wemo-Shim

## 1. Project Overview

This document outlines the plan for creating a Node.js library, codenamed "wemo-shim," to provide a stable, local-network-only control layer for Belkin Wemo smart plugs and switches.

The project is initiated by the discontinuation of the official Belkin cloud service. The goal of the wemo-shim is to act as a robust and dynamic abstraction layer, interfacing directly with the low-level `wemo-client` library to offer a simple, reliable, and high-level API for custom applications and real-time device management.

## 2. Goals & Scope

### Primary Goal
To create a self-contained Node.js module that can reliably discover, monitor, control, and manage a dynamic set of Wemo devices on a local network, abstracting away the complexities of the underlying Wemo protocol.

### Key Objectives
- Provide a simple API to get the state of, turn on, and turn off Wemo devices.
- Maintain an accurate in-memory state representation of all known devices.
- Automatically detect and reflect manual state changes (i.e., a physical button press) through periodic polling.
- Gracefully handle devices becoming temporarily unresponsive (e.g., being unplugged).
- Provide methods to dynamically discover new devices on the network.
- Provide methods to edit (e.g., rename) and permanently delete device configurations.
- Externalize all configuration to JSON files that can be modified and reloaded without a server restart.

### Out of Scope
- **Advanced Device Features:** We will not support any functionality beyond on/off control. This includes energy usage monitoring from the Wemo Insight plugs or dimming capabilities.
- **Web Interface or UI:** This project is solely for the creation of the backend library (the shim). It will not include any user interface.

## 3. Justification

The primary driver for this project is necessity. With Belkin's termination of cloud support, the hardware will become non-functional through standard means. This project ensures the continued use and value of the existing hardware.

By creating a "shim," we gain several key benefits:
- **Longevity:** It provides a future-proof, local-first solution that is immune to external service shutdowns.
- **Flexibility:** The dynamic nature of the shim allows for managing a changing set of hardware over time.
- **Stability:** It contains and manages the "fidgety" nature of the Wemo protocol, presenting a clean and predictable interface.
- **Customization:** It enables deep integration into a custom home automation setup.

## 4. Core Architecture & API

The shim will be a class-based Node.js `EventEmitter`, allowing for both command-based interaction and reactive, event-driven logic.

### Dynamic Configuration Files
The configuration will be externalized into two user-modifiable JSON files.

1. **`settings.json`**: Holds global operational settings.
   - **Example:** `{"pollingInterval": 300000}`
2. **`devices.json`**: Acts as the single source of truth for all Wemo devices the system is aware of. This file will be read from and written to by the shim.
   - **Example:**
     ```json
     [
       {
         "name": "livingRoomLamp",
         "udn": "uuid:Socket-1_0-SERIALNUMBER1"
       },
       {
         "name": "UNKNOWN",
         "udn": "uuid:Lightswitch-1_0-SERIALNUMBER3"
       }
     ]
     ```

### Initial Setup
On first run, if `settings.json` or `devices.json` are not found, the shim will create them with default values:
- `settings.json` will be created with a default `pollingInterval`.
- `devices.json` will be created as an empty array (`[]`).

### API Specification

**Initialization:**
- `const wemo = new WemoShim()`
- `async wemo.start()`: Initializes the shim. It will read the config files, create them if they don't exist, and begin discovery and polling for all devices listed in `devices.json`.

**State and Control Methods:**
- `wemo.get(name)`: (Synchronous) Returns the state object for the named device from memory.
- `wemo.getState()`: (Synchronous) Returns the entire master object containing the states of all known devices.
- `async wemo.set(name, state)`: Asynchronously sets a device's state to 'on' or 'off'.
- `async wemo.toggle(name)`: Asynchronously toggles a device's state.

**Device Management Methods:**
- `async wemo.discoverNewDevices()`: Scans the network and appends any new, unconfigured devices to `devices.json` with the name `"UNKNOWN"`.
- `async wemo.editDeviceName(udn, newName)`: Updates a device's name in `devices.json`.
- `async wemo.deleteDevice(udn)`: Removes a device from `devices.json`.

**Configuration Management:**
- `async wemo.reloadConfig()`: Manually forces the shim to re-read `settings.json` and `devices.json` to apply out-of-band changes.

### Events
- `ready`: Emitted after the initial discovery is complete and the shim is ready.
- `stateChange`: Emitted when a device's state has changed.
- `deviceLost`: Emitted when a configured device fails to respond to a poll.
- `deviceFound`: Emitted when a previously lost device becomes responsive again.
- `deviceAdded`: Emitted when a new device is added to `devices.json`.
- `deviceRemoved`: Emitted when a device is removed from `devices.json`.
- `deviceRenamed`: Emitted when a device is renamed in `devices.json`.

## 5. Device Lifecycle Workflow

1. **First Run**: The shim starts, creating empty/default `settings.json` and `devices.json`.
2. **Discovery**: User calls `discoverNewDevices()`. The shim populates `devices.json` with any found devices, marked as `"UNKNOWN"`.
3. **Identification**: User interacts with `"UNKNOWN"` devices (e.g., via `toggle`) to physically identify them.
4. **Configuration**: User calls `editDeviceName('some-uuid', 'kitchenCounterPlug')` to assign a meaningful name.
5. **Decommission**: If a plug is removed, user calls `deleteDevice('some-uuid')` to permanently remove it.

## 6. Potential Challenges & Mitigation Strategies

1. **Challenge: Network Unreliability**
   - **Description:** Wi-Fi devices can drop from the network or change IP addresses.
   - **Mitigation:** The core polling mechanism doubles as a health check. If a device fails to respond, it is marked as 'unknown' and a `deviceLost` event is fired. The underlying `wemo-client` library uses UPnP discovery, which will automatically find devices even if their IP address changes.

2. **Challenge: Device State Desynchronization**
   - **Description:** The hardware does not broadcast its state changes (e.g., a manual button press).
   - **Mitigation:** This is a known hardware limitation. The polling mechanism is the explicit strategy to reconcile the state. The `pollingInterval` in `settings.json` can be adjusted to balance responsiveness with network traffic.

3. **Challenge: Initial Device Discovery Delays**
   - **Description:** UPnP discovery can take a few moments to find all devices on startup.
   - **Mitigation:** The `ready` event is crucial. Application logic should wait for this event before attempting to control any devices. The shim's startup process will include clear logging to indicate its status.