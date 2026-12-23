"use strict";

(function () {
  const SDK_URLS = [
    "https://cdn.jsdelivr.net/npm/livekit-client@2.26.3/dist/livekit-client.umd.min.js",
    "https://unpkg.com/livekit-client@2.26.3/dist/livekit-client.umd.min.js"
  ];
  let sdkPromise = null;
  let activeRoom = null;
  let openSequence = 0;

  function api(path, body) {
    if (typeof window.RIZORA_API_CALL !== "function") {
      return Promise.reject(new Error("RIZORA is still loading. Refresh and try again."));
    }
    return window.RIZORA_API_CALL(path, {
      method: "POST",
      body: JSON.stringify(body || {})
    });
  }

  function loadSdk() {
    if (window.LivekitClient && window.LivekitClient.Room) return Promise.resolve(window.LivekitClient);
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise(function (resolve, reject) {
      let index = 0;
      function tryNext() {
        if (window.LivekitClient && window.LivekitClient.Room) {
          resolve(window.LivekitClient);
          return;
        }
        if (index >= SDK_URLS.length) {
          sdkPromise = null;
          reject(new Error("The Live media engine could not be downloaded. Check your connection and retry."));
          return;
        }
        const script = document.createElement("script");
        script.src = SDK_URLS[index++];
        script.async = true;
        script.crossOrigin = "anonymous";
        script.onload = function () {
          if (window.LivekitClient && window.LivekitClient.Room) {
            resolve(window.LivekitClient);
            return;
          }
          script.remove();
          tryNext();
        };
        script.onerror = function () {
          script.remove();
          tryNext();
        };
        document.head.appendChild(script);
      }
      tryNext();
    });
    return sdkPromise;
  }

  function mediaProfile(sdk, quality) {
    const presets = sdk && sdk.VideoPresets ? sdk.VideoPresets : {};
    const isHd = quality === "720";
    const primary = (isHd ? presets.h720 : presets.h1080) || presets.h720;
    const h720 = presets.h720;
    const h540 = presets.h540;
    const h360 = presets.h360;
    if (!primary) throw new Error("This browser media engine does not expose a supported video profile.");
    const layers = isHd ? [h540, h360] : [h720, h360];
    return {
      capture: {
        resolution: primary.resolution,
        frameRate: 30,
        facingMode: "user"
      },
      publish: {
        simulcast: true,
        videoCodec: "h264",
        videoEncoding: primary.encoding,
        videoSimulcastLayers: layers.filter(Boolean)
      }
    };
  }

  function text(node, value) {
    if (node) node.textContent = String(value == null ? "" : value);
  }

  function createRoomUi(title, role) {
    const overlay = document.createElement("div");
    overlay.className = "rz-live-media-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "RIZORA Live Space");
    overlay.innerHTML =
      '<section class="rz-live-media-window">' +
        '<header class="rz-live-media-header">' +
          '<div class="rz-live-media-heading"><span class="rz-live-media-eyebrow">RIZORA LIVE</span><h2></h2><p class="rz-live-media-status" data-rz-live-status role="status" aria-live="polite">Preparing secure connection…</p></div>' +
          '<div class="rz-live-media-header-actions"><label class="rz-live-media-quality" data-rz-live-quality-wrap><span>VIDEO QUALITY</span><select data-rz-live-quality aria-label="Broadcast video quality"><option value="1080" selected>Full HD · 1080p</option><option value="auto">Auto · adaptive</option><option value="720">HD · 720p</option></select></label><span class="rz-live-media-role"></span><button type="button" class="rz-live-media-close" data-rz-live-action="close" aria-label="Leave Live Space">×</button></div>' +
        '</header>' +
        '<div class="rz-live-media-stage"><div class="rz-live-media-grid" data-rz-live-grid></div></div>' +
        '<section class="rz-live-media-social" aria-label="Live room reactions and chat">' +
          '<div class="rz-live-media-reactions" role="group" aria-label="Send a live reaction"><span class="rz-live-media-social-label">LIVE REACTIONS</span><button type="button" data-rz-live-reaction="💜" aria-label="Send purple heart">💜</button><button type="button" data-rz-live-reaction="🔥" aria-label="Send fire">🔥</button><button type="button" data-rz-live-reaction="👏" aria-label="Send applause">👏</button><button type="button" data-rz-live-reaction="✨" aria-label="Send sparkle">✨</button><button type="button" data-rz-live-reaction="🎉" aria-label="Send celebration">🎉</button></div>' +
          '<div class="rz-live-media-chat" data-rz-live-chat-list role="log" aria-live="polite" aria-label="Live room chat"><span class="rz-live-media-chat-empty">Room chat will appear here.</span></div>' +
          '<form class="rz-live-media-chat-form" data-rz-live-chat-form><label class="rz-sr-only" for="rzLiveRoomMessage">Message room</label><input id="rzLiveRoomMessage" data-rz-live-chat-input maxlength="300" autocomplete="off" placeholder="Say something to the room…"><button type="submit">Send</button></form>' +
        '</section>' +
        (role === "host" ? '<section class="rz-live-media-host-tools" aria-label="Host controls"><div><span class="rz-live-media-social-label">ROOM CONTROL</span><strong>Invite a creator</strong><small>Invite someone by their RIZORA username.</small></div><form data-rz-live-invite-form><input data-rz-live-invite-input maxlength="30" autocomplete="off" placeholder="@username" aria-label="Creator username to invite"><button type="submit">Send invite</button></form><p data-rz-live-invite-status role="status" aria-live="polite"></p></section>' : '') +
        '<footer class="rz-live-media-footer">' +
          '<div class="rz-live-media-device-controls" data-rz-live-publisher-controls>' +
            '<button type="button" class="rz-live-media-control" data-rz-live-action="mic" aria-pressed="true"><span aria-hidden="true">🎙</span><span data-rz-live-mic-label>Mute mic</span></button>' +
            '<button type="button" class="rz-live-media-control" data-rz-live-action="camera" aria-pressed="true"><span aria-hidden="true">▣</span><span data-rz-live-camera-label>Turn camera off</span></button>' +
            '<button type="button" class="rz-live-media-control" data-rz-live-action="screen" aria-pressed="false"><span aria-hidden="true">▤</span><span data-rz-live-screen-label>Share screen</span></button>' +
          '</div>' +
          '<div class="rz-live-media-room-controls">' +
            '<button type="button" class="rz-live-media-control" data-rz-live-action="audio">Enable audio</button>' +
            '<button type="button" class="rz-live-media-control rz-live-media-leave" data-rz-live-action="close">Leave</button>' +
            '<button type="button" class="rz-live-media-control rz-live-media-end" data-rz-live-action="end" hidden>End Live</button>' +
          '</div>' +
        '</footer>' +
        '<p class="rz-live-media-help" data-rz-live-help>Use a stable Wi-Fi or 4G/5G connection for smoother video.</p>' +
      '</section>';

    text(overlay.querySelector("h2"), title || "RIZORA Live Space");
    text(overlay.querySelector(".rz-live-media-role"), role === "host" ? "HOST" : role === "guest" ? "GUEST" : "VIEWER");
    if (role === "viewer") {
      overlay.querySelector("[data-rz-live-publisher-controls]").hidden = true;
      overlay.querySelector("[data-rz-live-quality-wrap]").hidden = true;
    }
    if (role === "host") overlay.querySelector("[data-rz-live-action='end']").hidden = false;
    overlay.addEventListener("click", function (event) {
      if (event.target === overlay) close();
    });
    document.body.appendChild(overlay);
    const closeButton = overlay.querySelector("[data-rz-live-action='close']");
    if (closeButton) closeButton.focus();
    return overlay;
  }

  function setStatus(session, message, kind) {
    if (!session || !session.overlay) return;
    const node = session.overlay.querySelector("[data-rz-live-status]");
    text(node, message);
    if (node) {
      node.classList.toggle("is-error", kind === "error");
      node.classList.toggle("is-good", kind === "good");
    }
  }

  function ensureTile(session, participant, local) {
    const grid = session.overlay.querySelector("[data-rz-live-grid]");
    const identity = String(participant.identity || (local ? "local" : "participant"));
    let tile = Array.from(grid.querySelectorAll("[data-rz-live-participant]")).find(function (item) {
      return item.getAttribute("data-rz-live-participant") === identity;
    });
    if (tile) return tile;

    tile = document.createElement("article");
    tile.className = "rz-live-media-tile" + (local ? " is-local" : "");
    tile.setAttribute("data-rz-live-participant", identity);

    const media = document.createElement("div");
    media.className = "rz-live-media-tile-screen";
    const placeholder = document.createElement("div");
    placeholder.className = "rz-live-media-avatar";
    placeholder.textContent = String(participant.name || participant.identity || "R").trim().slice(0, 1).toUpperCase() || "R";
    const label = document.createElement("span");
    label.className = "rz-live-media-camera-placeholder";
    label.textContent = local ? "Your camera is off" : "Camera is off";
    media.appendChild(placeholder);
    media.appendChild(label);

    const footer = document.createElement("div");
    footer.className = "rz-live-media-tile-footer";
    const name = document.createElement("strong");
    name.className = "rz-live-media-participant-name";
    text(name, participant.name || (local ? "You" : "Creator"));
    const role = document.createElement("span");
    role.className = "rz-live-media-participant-tag";
    text(role, local ? "YOU" : "LIVE");
    footer.appendChild(name);
    footer.appendChild(role);
    tile.appendChild(media);
    tile.appendChild(footer);
    grid.appendChild(tile);
    return tile;
  }

  function attachTrack(session, track, participant, local) {
    if (!track || !participant || !session || !session.overlay) return;
    const tile = ensureTile(session, participant, local);
    const media = tile.querySelector(".rz-live-media-tile-screen");
    const kind = String(track.kind || "").toLowerCase();
    const isVideo = kind === "video" || kind === String(session.sdk.Track.Kind.Video).toLowerCase();

    let element;
    try { element = track.attach(); } catch (_) { return; }
    if (!element) return;

    if (isVideo) {
      element.autoplay = true;
      element.playsInline = true;
      element.muted = !!local;
      element.className = "rz-live-media-video";
      const previous = media.querySelector("video");
      if (previous) previous.remove();
      const placeholder = media.querySelector(".rz-live-media-avatar");
      const cameraLabel = media.querySelector(".rz-live-media-camera-placeholder");
      if (placeholder) placeholder.hidden = true;
      if (cameraLabel) cameraLabel.hidden = true;
      media.insertBefore(element, media.firstChild);
      const play = element.play();
      if (play && typeof play.catch === "function") play.catch(function () {});
    } else {
      if (local) { element.remove(); return; }
      element.autoplay = true;
      element.playsInline = true;
      element.className = "rz-live-media-hidden-audio";
      session.overlay.appendChild(element);
      const play = element.play();
      if (play && typeof play.catch === "function") play.catch(function () {
        setStatus(session, "Tap Enable audio to hear the Live Space.", "good");
      });
    }
  }

  function detachTrack(track) {
    if (!track || typeof track.detach !== "function") return;
    track.detach().forEach(function (element) {
      if (element && element.parentNode) element.parentNode.removeChild(element);
    });
  }

  function attachExistingTracks(session) {
    const room = session.room;
    const local = room.localParticipant;
    if (local && local.trackPublications) {
      local.trackPublications.forEach(function (publication) {
        if (publication.track) attachTrack(session, publication.track, local, true);
      });
    }
    room.remoteParticipants.forEach(function (participant) {
      ensureTile(session, participant, false);
      participant.trackPublications.forEach(function (publication) {
        if (publication.track && publication.isSubscribed) attachTrack(session, publication.track, participant, false);
      });
    });
  }

  function updateControls(session) {
    if (!session || !session.room || !session.overlay) return;
    const participant = session.room.localParticipant;
    const mic = session.overlay.querySelector("[data-rz-live-action='mic']");
    const camera = session.overlay.querySelector("[data-rz-live-action='camera']");
    const screen = session.overlay.querySelector("[data-rz-live-action='screen']");
    const micOn = !!participant.isMicrophoneEnabled;
    const cameraOn = !!participant.isCameraEnabled;
    const screenOn = !!participant.isScreenShareEnabled;
    if (mic) {
      mic.setAttribute("aria-pressed", micOn ? "true" : "false");
      text(mic.querySelector("[data-rz-live-mic-label]"), micOn ? "Mute mic" : "Unmute mic");
      mic.classList.toggle("is-active", micOn);
    }
    if (camera) {
      camera.setAttribute("aria-pressed", cameraOn ? "true" : "false");
      text(camera.querySelector("[data-rz-live-camera-label]"), cameraOn ? "Turn camera off" : "Turn camera on");
      camera.classList.toggle("is-active", cameraOn);
    }
    if (screen) {
      screen.setAttribute("aria-pressed", screenOn ? "true" : "false");
      text(screen.querySelector("[data-rz-live-screen-label]"), screenOn ? "Stop sharing" : "Share screen");
      screen.classList.toggle("is-active", screenOn);
    }
  }

  async function loadExistingAudio(session) {
    const sdk = session.sdk;
    try {
      if (session.room && typeof session.room.startAudio === "function") await session.room.startAudio();
      setStatus(session, "Connected to the Live Space.", "good");
    } catch (_) {
      setStatus(session, "Connected. Tap Enable audio if you cannot hear other creators.", "good");
    }
  }

  function wireRoom(session) {
    const room = session.room;
    const events = session.sdk.RoomEvent;
    room.on(events.TrackSubscribed, function (track, publication, participant) {
      attachTrack(session, track, participant, false);
    });
    room.on(events.TrackUnsubscribed, function (track) {
      detachTrack(track);
    });
    room.on(events.LocalTrackPublished, function (publication, participant) {
      if (publication && publication.track) attachTrack(session, publication.track, participant || room.localParticipant, true);
      updateControls(session);
    });
    room.on(events.LocalTrackUnpublished, function (publication) {
      if (publication && publication.track) detachTrack(publication.track);
      const localTile = session.overlay.querySelector('[data-rz-live-participant="' + room.localParticipant.identity + '"]');
      if (localTile) {
        const placeholder = localTile.querySelector(".rz-live-media-avatar");
        const label = localTile.querySelector(".rz-live-media-camera-placeholder");
        if (placeholder) placeholder.hidden = false;
        if (label) label.hidden = false;
      }
      updateControls(session);
    });
    room.on(events.ParticipantConnected, function (participant) {
      ensureTile(session, participant, false);
    });
    room.on(events.ParticipantDisconnected, function (participant) {
      const tile = Array.from(session.overlay.querySelectorAll("[data-rz-live-participant]")).find(function (item) {
        return item.getAttribute("data-rz-live-participant") === participant.identity;
      });
      if (tile) tile.remove();
    });
    room.on(events.Disconnected, function () {
      if (activeRoom === session && !session.closing) {
        setStatus(session, "The Live connection ended.", "error");
        window.setTimeout(function () { if (session.overlay) session.overlay.remove(); }, 1400);
        activeRoom = null;
      }
    });
    if (events.DataReceived) {
      room.on(events.DataReceived, function (payload, participant, kind, topic) {
        if (topic && topic !== "rizora-room") return;
        let data;
        try { data = JSON.parse(new TextDecoder().decode(payload)); } catch (_) { return; }
        const sender = participant && (participant.name || participant.identity) || "Creator";
        if (data && data.type === "reaction" && roomReactionAllowlist.includes(data.emoji)) {
          showLiveReaction(session, data.emoji, sender, false);
        } else if (data && data.type === "chat") {
          const message = String(data.message || "").trim().slice(0, 300);
          if (message) appendLiveChat(session, sender, message);
        }
      });
    }
  }

  async function connect(liveId, requestedRole, sequence) {
    let session = activeRoom;
    if (!session || session.liveId !== liveId) {
      const fallbackTitle = session && session.title || "RIZORA Live Space";
      const overlay = createRoomUi(fallbackTitle, requestedRole);
      session = { liveId: liveId, title: fallbackTitle, role: requestedRole, overlay: overlay, room: null, sdk: null, closing: false };
      activeRoom = session;
      wireOverlay(session);
    }

    try {
      setStatus(session, "Preparing your secure Live connection…");
      const credentials = await api("/api/v2/live/token", { liveId: liveId, role: requestedRole });
      if (sequence !== openSequence || activeRoom !== session) return;
      session.role = credentials.role || requestedRole;
      text(session.overlay.querySelector("h2"), credentials.title || session.title || "RIZORA Live Space");
      text(session.overlay.querySelector(".rz-live-media-role"), session.role === "host" ? "HOST" : session.role === "guest" ? "GUEST" : "VIEWER");
      session.overlay.querySelector("[data-rz-live-publisher-controls]").hidden = session.role === "viewer";
      session.overlay.querySelector("[data-rz-live-action='end']").hidden = session.role !== "host";

      setStatus(session, "Loading the real-time media engine…");
      const sdk = await loadSdk();
      if (sequence !== openSequence || activeRoom !== session) return;
      session.sdk = sdk;
      const videoProfile = mediaProfile(sdk, session.quality || "1080");
      session.room = new sdk.Room({
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: videoProfile.capture,
        publishDefaults: videoProfile.publish,
        audioCaptureDefaults: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      wireRoom(session);
      setStatus(session, "Connecting to LiveKit…");
      session.room.prepareConnection(credentials.serverUrl, credentials.token);
      await session.room.connect(credentials.serverUrl, credentials.token);
      if (sequence !== openSequence || activeRoom !== session) {
        await session.room.disconnect();
        return;
      }

      ensureTile(session, session.room.localParticipant, true);
      attachExistingTracks(session);
      setStatus(session, session.role === "viewer" ? "You are watching live." : "Connected. Starting camera and microphone…", "good");

      if (session.role !== "viewer") {
        let cameraReady = false;
        let microphoneReady = false;
        try {
          const activeVideoProfile = mediaProfile(sdk, session.quality || "1080");
          await session.room.localParticipant.setCameraEnabled(true, activeVideoProfile.capture, activeVideoProfile.publish);
          cameraReady = true;
        } catch (cameraError) {
          setStatus(session, "Camera could not start. Check browser camera permission, then use the camera control to retry.", "error");
        }
        try {
          await session.room.localParticipant.setMicrophoneEnabled(true);
          microphoneReady = true;
        } catch (microphoneError) {
          setStatus(session, cameraReady ? "Camera is live. Microphone permission is unavailable." : "Camera and microphone are unavailable. Check browser permissions.", "error");
        }
        updateControls(session);
        if (cameraReady || microphoneReady) setStatus(session, "You are live. Your camera and microphone are connected.", "good");
        else setStatus(session, "Connected to the room, but no media is publishing. Enable your camera or microphone below.", "error");
      } else {
        updateControls(session);
        await loadExistingAudio(session);
      }
    } catch (error) {
      if (sequence === openSequence && activeRoom === session) {
        setStatus(session, error && error.message ? error.message : "RIZORA could not connect to this Live Space.", "error");
        const help = session.overlay.querySelector("[data-rz-live-help]");
        text(help, "Check the Live service configuration and your network, then close this panel and retry.");
      }
    }
  }

  async function closeSession(session, markLeave) {
    if (!session) return;
    session.closing = true;
    if (session.room) {
      try { await session.room.disconnect(); } catch (_) {}
    }
    if (markLeave && session.role !== "host") {
      try { await api("/api/v2/live/leave", { liveId: session.liveId }); } catch (_) {}
    }
    if (session.overlay) session.overlay.remove();
    if (activeRoom === session) activeRoom = null;
  }

  async function close() {
    openSequence += 1;
    await closeSession(activeRoom, true);
  }

  async function end(liveId) {
    const target = String(liveId || (activeRoom && activeRoom.liveId) || "");
    if (!target) return;
    if (activeRoom && activeRoom.liveId === target) {
      activeRoom.closing = true;
      if (activeRoom.room) {
        try { await activeRoom.room.disconnect(); } catch (_) {}
      }
      if (activeRoom.overlay) activeRoom.overlay.remove();
      activeRoom = null;
    }
    await api("/api/v2/live/end", {});
  }

  async function changeVideoQuality(session, quality) {
    if (!session || session.role === "viewer") return;
    session.quality = quality === "720" ? "720" : quality === "auto" ? "auto" : "1080";
    const participant = session.room && session.room.localParticipant;
    if (!participant || !participant.isCameraEnabled) {
      setStatus(session, "Video quality preference saved. It will apply when your camera is on.", "good");
      return;
    }
    try {
      await participant.setCameraEnabled(false);
      const profile = mediaProfile(session.sdk, session.quality);
      await participant.setCameraEnabled(true, profile.capture, profile.publish);
      updateControls(session);
      const label = session.quality === "720" ? "HD 720p" : session.quality === "auto" ? "Auto adaptive (up to 1080p)" : "Full HD 1080p";
      setStatus(session, "Broadcast quality changed to " + label + ".", "good");
    } catch (error) {
      setStatus(session, (error && error.message) || "Could not change video quality. Try HD 720p.", "error");
    }
  }

  async function handleAction(session, action) {
    if (!session) return;
    if (action === "close") return close();
    if (action === "end") {
      if (!window.confirm("End this Live Space and disconnect everyone?")) return;
      try {
        await end(session.liveId);
        if (window.RIZORA_API_CALL) {
          if (typeof window.RIZORA_GOTO === "function") window.RIZORA_GOTO("live");
        }
        if (typeof window.RIZORA_TOAST === "function") window.RIZORA_TOAST("Live Space ended.");
      } catch (error) {
        setStatus(session, error.message || "Could not end the Live Space.", "error");
      }
      return;
    }
    if (!session.room) return;
    const participant = session.room.localParticipant;
    try {
      if (action === "mic") await participant.setMicrophoneEnabled(!participant.isMicrophoneEnabled);
      else if (action === "camera") {
        if (participant.isCameraEnabled) {
          await participant.setCameraEnabled(false);
        } else {
          const profile = mediaProfile(session.sdk, session.quality || "1080");
          await participant.setCameraEnabled(true, profile.capture, profile.publish);
        }
      }
      else if (action === "screen") await participant.setScreenShareEnabled(!participant.isScreenShareEnabled);
      else if (action === "audio") {
        await session.room.startAudio();
        setStatus(session, "Audio playback is enabled.", "good");
      }
      updateControls(session);
    } catch (error) {
      setStatus(session, error.message || "That media control is unavailable in this browser.", "error");
    }
  }

  const roomReactionAllowlist = ["💜","🔥","👏","✨","🎉"];
  async function publishRoomData(session,data,reliable){
    if(!session||!session.room||session.room.state!=="connected")throw new Error("Join the Live Space before interacting.");
    const participant=session.room.localParticipant;
    if(!participant||typeof participant.publishData!=="function")throw new Error("Live room interaction is unavailable in this session.");
    const payload=new TextEncoder().encode(JSON.stringify(data));
    await participant.publishData(payload,{reliable:reliable===true,topic:"rizora-room"});
  }
  function appendLiveChat(session,sender,message){
    const list=session&&session.overlay&&session.overlay.querySelector("[data-rz-live-chat-list]");
    if(!list)return;
    const empty=list.querySelector(".rz-live-media-chat-empty");if(empty)empty.remove();
    const row=document.createElement("div");row.className="rz-live-media-chat-message";
    const name=document.createElement("strong");name.textContent=String(sender||"Creator").slice(0,48);
    const body=document.createElement("span");body.textContent=String(message||"").slice(0,300);
    row.appendChild(name);row.appendChild(body);list.appendChild(row);
    while(list.children.length>80)list.removeChild(list.firstChild);
    list.scrollTop=list.scrollHeight;
  }
  function showLiveReaction(session,emoji,sender,local){
    if(!roomReactionAllowlist.includes(emoji))return;
    const list=session&&session.overlay&&session.overlay.querySelector("[data-rz-live-chat-list]");
    if(list){
      const item=document.createElement("span");item.className="rz-live-media-reaction-event";
      item.textContent=emoji+"  "+String(sender||"Creator").slice(0,32)+(local?" · sent":"");
      list.appendChild(item);while(list.children.length>80)list.removeChild(list.firstChild);list.scrollTop=list.scrollHeight;
    }
    const stage=session&&session.overlay&&session.overlay.querySelector(".rz-live-media-stage");
    if(stage){
      const bubble=document.createElement("span");bubble.className="rz-live-media-floating-reaction";bubble.textContent=emoji;bubble.setAttribute("aria-hidden","true");
      stage.appendChild(bubble);window.setTimeout(function(){bubble.remove();},1800);
    }
  }

  function wireOverlay(session) {
    const reactionButtons = session.overlay.querySelectorAll("[data-rz-live-reaction]");
    reactionButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        const emoji = button.getAttribute("data-rz-live-reaction");
        publishRoomData(session, { type:"reaction", emoji:emoji }, false)
          .then(function () { showLiveReaction(session, emoji, "You", true); })
          .catch(function (error) { setStatus(session, error.message || "Reaction could not be sent.", "error"); });
      });
    });
    const chatForm = session.overlay.querySelector("[data-rz-live-chat-form]");
    const chatInput = session.overlay.querySelector("[data-rz-live-chat-input]");
    if (chatForm && chatInput) chatForm.addEventListener("submit", function (event) {
      event.preventDefault();
      const message = String(chatInput.value || "").trim().slice(0, 300);
      if (!message) return;
      const send = chatForm.querySelector("button[type=submit]");
      if (send) send.disabled = true;
      publishRoomData(session, { type:"chat", message:message }, true)
        .then(function () { appendLiveChat(session, "You", message); chatInput.value = ""; })
        .catch(function (error) { setStatus(session, error.message || "Room message could not be sent.", "error"); })
        .finally(function () { if (send) send.disabled = false; });
    });
    const inviteForm = session.overlay.querySelector("[data-rz-live-invite-form]");
    const inviteInput = session.overlay.querySelector("[data-rz-live-invite-input]");
    const inviteStatus = session.overlay.querySelector("[data-rz-live-invite-status]");
    if(inviteForm&&inviteInput&&session.role==="host")inviteForm.addEventListener("submit",function(event){
      event.preventDefault();
      const username=String(inviteInput.value||"").trim().replace(/^@/,"");
      if(!username)return;
      const send=inviteForm.querySelector("button[type=submit]");
      if(send){send.disabled=true;send.textContent="Sending…";}
      api("/api/v2/live/invite",{liveId:session.liveId,username:username})
        .then(function(){if(inviteStatus)inviteStatus.textContent="Invitation sent to @"+username+".";inviteInput.value="";})
        .catch(function(error){if(inviteStatus)inviteStatus.textContent=error.message||"The invitation could not be sent.";})
        .finally(function(){if(send){send.disabled=false;send.textContent="Send invite";}});
    });
    const qualitySelect = session.overlay.querySelector("[data-rz-live-quality]");
    if (qualitySelect) {
      qualitySelect.value = session.quality || "1080";
      qualitySelect.addEventListener("change", function () {
        qualitySelect.disabled = true;
        Promise.resolve(changeVideoQuality(session, qualitySelect.value)).finally(function () {
          if (qualitySelect.isConnected) qualitySelect.disabled = false;
        });
      });
    }
    session.overlay.addEventListener("click", function (event) {
      const button = event.target && event.target.closest ? event.target.closest("[data-rz-live-action]") : null;
      if (!button) return;
      const action = button.getAttribute("data-rz-live-action");
      button.disabled = true;
      Promise.resolve(handleAction(session, action)).finally(function () {
        if (button.isConnected) button.disabled = false;
      });
    });
    session.overlay.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    });
  }

  async function open(liveId, role, roomTitle) {
    const id = String(liveId || "").trim();
    if (!id) throw new Error("A Live Space ID is required.");
    const requestedRole = ["host", "guest", "viewer"].includes(String(role || "").toLowerCase()) ? String(role).toLowerCase() : "viewer";
    const title = String(roomTitle || "").trim().slice(0,100) || "RIZORA Live Space";
    const sequence = ++openSequence;
    if (activeRoom) await closeSession(activeRoom, activeRoom.role !== "host");
    const overlay = createRoomUi(title, requestedRole);
    const session = { liveId: id, title: title, role: requestedRole, quality: "1080", overlay: overlay, room: null, sdk: null, closing: false };
    activeRoom = session;
    wireOverlay(session);
    await connect(id, requestedRole, sequence);
    return session;
  }

  window.RIZORA_LIVE_MEDIA = {
    open: open,
    close: close,
    end: end,
    getActive: function () {
      return activeRoom ? { liveId: activeRoom.liveId, role: activeRoom.role, connected: !!(activeRoom.room && activeRoom.room.state === "connected") } : null;
    },
    react: function(emoji){
      if(!roomReactionAllowlist.includes(emoji))return Promise.reject(new Error("That reaction is not supported."));
      if(!activeRoom)return Promise.reject(new Error("Start a Live Space to send shared reactions."));
      return publishRoomData(activeRoom,{type:"reaction",emoji:emoji},false).then(function(){showLiveReaction(activeRoom,emoji,"You",true);});
    },
    sendMessage: function(message){
      const textValue=String(message||"").trim().slice(0,300);
      if(!textValue)return Promise.resolve(false);
      if(!activeRoom)return Promise.reject(new Error("Start a Live Space to send room messages."));
      return publishRoomData(activeRoom,{type:"chat",message:textValue},true).then(function(){appendLiveChat(activeRoom,"You",textValue);return true;});
    }
  };
})();
