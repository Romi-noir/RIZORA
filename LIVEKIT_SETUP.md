# RIZORA Live broadcasting setup

RIZORA Live uses LiveKit as its real-time WebRTC SFU. The browser SDK is loaded only when a creator opens a Live Space; LiveKit API credentials stay on the backend.

## 1. Create a LiveKit Cloud project

1. Create a project in [LiveKit Cloud](https://cloud.livekit.io/).
2. Open the project's API keys page and create an API key/secret pair.
3. Copy the project's WebSocket URL, API key and API secret.

The URL should look like `wss://your-project.livekit.cloud`. Do not put API keys or secrets in the URL.

## 2. Add the server environment variables in Render

Open the **RIZORA** web service in the Render Dashboard, then add these environment variables:

| Key | Value |
|---|---|
| `LIVEKIT_URL` | Your LiveKit project's `wss://...` WebSocket URL |
| `LIVEKIT_API_KEY` | The LiveKit API key |
| `LIVEKIT_API_SECRET` | The matching LiveKit API secret |

Save the variables and let Render deploy the updated service. Keep `LIVEKIT_API_SECRET` private: do not add it to Vercel, HTML, JavaScript, or any public repository file.

The Vercel frontend does not need the API secret. It obtains a short-lived, room-scoped participant token from the RIZORA backend.

## 3. Test the complete broadcast flow

1. Sign in to RIZORA with a host account and open Live.
2. Start a Live Space. Allow camera and microphone access when the browser asks.
3. Open RIZORA in a second browser or on another device, sign in as another creator and join the Live Space.
4. From the host account, invite another creator. That creator can accept the invitation and publish as a guest.
5. Test microphone mute, camera off/on, screen sharing, viewer audio, leaving and ending the room.

The room is only marked active after LiveKit has created it successfully. If LiveKit configuration is absent or the room API fails, the backend returns an error instead of creating a database-only room.

## 4. Operational notes

- Participant tokens are short-lived and scoped to one room.
- Hosts and accepted guests can publish camera, microphone and screen-share tracks. Viewers can subscribe but cannot publish.
- Ending a Live Space calls LiveKit's room service to delete the room and disconnect its participants.
- Live video quality adapts to available device and network capacity. The client starts with a 720p camera capture target and enables adaptive streaming and dynacast.
- The browser must be served over HTTPS for camera/microphone capture in production.
- LiveKit Cloud usage, concurrent participant limits and billing are controlled by the LiveKit project plan.

## Local checks

Run `npm test` to execute the LiveKit token, permissions, room lifecycle and existing RIZORA regression suites. No real provider account is required for those mocked tests; a real LiveKit project is required for an end-to-end broadcast.

## Broadcast quality

The host camera defaults to Full HD 1080p at up to 30 fps, using the LiveKit SDK's recommended 1080p encoding profile (approximately 3 Mbps). It publishes adaptive 720p and 360p simulcast layers so viewers on smaller screens or weaker connections can receive an appropriate layer. Creators can switch to 720p in the Live panel; Auto keeps the Full HD source with adaptive delivery.

Actual resolution still depends on the camera sensor, browser, device load, upstream bandwidth, and the viewer's connection. For a stable Full HD broadcast, use a 5 GHz Wi-Fi or strong 4G/5G upstream connection, keep the camera lens clean, and avoid running heavy background apps. The viewer layout requests a layer appropriate to the displayed video size.
