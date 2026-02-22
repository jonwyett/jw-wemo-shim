Here is a complete guide to implementing the **Sinric Pro** solution. This method leverages your existing Node.js logic and bypasses the networking issues typical of WSL/Docker setups.

You can save the content below as `WEMO_BRIDGE_GUIDE.md` or simply follow along.

***

# reviving-wemo-with-google-home.md

## Overview
Since Belkin shut down the Wemo cloud and local Matter bridges are struggling with WSL networking, the lowest-friction solution is to use a **WebSocket Relay**.

We will use **Sinric Pro** (a free developer platform) to handle the Google Home connection.
1. Google Home tells Sinric Pro to "Turn on the Light".
2. Sinric Pro sends a signal down an open WebSocket to your running Node.js script.
3. Your script triggers your existing local Wemo code.

**Why this works:**
*   **No Port Forwarding:** Uses an outbound connection.
*   **WSL Compatible:** Bypasses local mDNS/Discovery issues.
*   **Code Reuse:** You simply wrap your existing Wemo control function.

---

## Step 1: Setup Sinric Pro (The Cloud Part)

1.  **Create an Account**
    *   Go to [Sinric Pro](https://sinric.pro/) and sign up (Free for up to 3 devices).

2.  **Get Credentials**
    *   Log in and go to the **Credentials** menu.
    *   Copy your **App Key** and **App Secret**. Save these for later.

3.  **Create a Device**
    *   Go to **Devices** > **Add Device**.
    *   **Name:** Give it the name you want to say to Google (e.g., "Living Room Light").
    *   **Description:** "Wemo Switch".
    *   **Device Type:** `Switch`.
    *   Click **Next/Save**.
    *   Copy the **Device ID** generated for this specific switch.

---

## Step 2: Link Google Home

1.  Open the **Google Home** app on your mobile device.
2.  Tap **(+) > Set up device > Works with Google**.
3.  Search for **Sinric Pro**.
4.  Log in with your new account credentials.
5.  Your "Living Room Light" (or whatever you named it) will appear immediately in the app.

---

## Step 3: The Node.js Implementation

In your existing Node.js project folder, install the SDK:

```bash
npm install sinricpro
```

### The Bridge Script (`bridge.js`)

Create a new file (e.g., `bridge.js`). Copy the code below, but paste your **existing Wemo control logic** into the section marked `// --- YOUR EXISTING CODE ---`.

```javascript
const SinricPro = require('sinricpro');

// =========================================================
// CONFIGURATION
// =========================================================
const APP_KEY = 'YOUR_APP_KEY_HERE';
const APP_SECRET = 'YOUR_APP_SECRET_HERE';
const WEMO_DEVICE_ID = 'YOUR_DEVICE_ID_HERE'; // The ID from Sinric Dashboard

// =========================================================
// YOUR EXISTING WEMO LOGIC
// =========================================================
// Paste your specific Wemo node.js logic here, or import it.
// This function should handle the actual local network call.
async function triggerWemoDevice(state) {
    console.log(`[Local Wemo] Triggering device: ${state}`);

    // EXAMPLE LOGIC (Replace with your code):
    /*
    if (state === 'On') {
        wemoClient.turnOn(); 
    } else {
        wemoClient.turnOff();
    }
    */
    
    // Return true if successful, false if failed
    return true; 
}

// =========================================================
// SINRIC PRO HANDLER
// =========================================================

// 1. Define the callbacks (Actions Google Home will trigger)
const callbacks = {
    setPowerState: async (deviceId, data) => {
        // 'data' will be "On" or "Off"
        console.log(`[Google Home] Received command for device ${deviceId}: ${data}`);

        try {
            if (deviceId === WEMO_DEVICE_ID) {
                // Call your local function
                await triggerWemoDevice(data);
                return true; // Tell Google "Success"
            }
        } catch (error) {
            console.error("[Error] Failed to control Wemo:", error);
            return false; // Tell Google "Something went wrong"
        }
        return false;
    }
};

// 2. Initialize the connection
// The 'true' argument enables auto-reconnect
const sinricpro = new SinricPro(APP_KEY, [WEMO_DEVICE_ID], APP_SECRET, true);

// 3. Start listening
sinricpro.onCallbacks(callbacks);
sinricpro.handle();

console.log('--- Wemo Bridge Running ---');
console.log('Waiting for commands from Google Home...');
```

---

## Step 4: Run It

Run the script manually to test:

```bash
node bridge.js
```

1.  You should see `--- Wemo Bridge Running ---`.
2.  Ask Google: *"Hey Google, turn on the Living Room Light"*.
3.  You should see the console log: `[Google Home] Received command... On`.
4.  Your Wemo switch should click on.

## Step 5: Keep it Running (Optional)

To ensure this script runs in the background and restarts if your computer reboots, use **PM2**:

```bash
# Install PM2 globally
npm install -g pm2

# Start your script
pm2 start bridge.js --name "wemo-bridge"

# Save the list so it respawns on reboot
pm2 save
```