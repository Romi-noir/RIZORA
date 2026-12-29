"use strict";

(function () {
  if (window.__RIZORA_CHAT_EXTENSIONS__) return;
  window.__RIZORA_CHAT_EXTENSIONS__ = true;

  const SDK_URLS = [
    "https://cdn.jsdelivr.net/npm/livekit-client@2.26.3/dist/livekit-client.umd.min.js",
    "https://unpkg.com/livekit-client@2.26.3/dist/livekit-client.umd.min.js"
  ];
  let sdkPromise = null;
  let groupListPromise = null;
  let lastGroupsLoadedAt = 0;
  let groupChatId = "";
  let groupPollTimer = null;
  let inboxRefreshTimer = null;
  let callPollTimer = null;
  let incomingCallOverlay = null;
  let activeCall = null;
  let lastIncomingCallId = "";

  function api(path, options) {
    if (typeof window.RIZORA_API_CALL !== "function") {
      return Promise.reject(new Error("RIZORA is still loading. Try again."));
    }
    return window.RIZORA_API_CALL(path, Object.assign({ method: "GET" }, options || {}));
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function currentUserId() {
    const state = window.state || {};
    const user = state.user || window.RIZORA_CURRENT_USER || {};
    return String(user.id || "");
  }

  function displayName(user) {
    return String(user && (user.displayName || user.username) || "Creator");
  }

  function groupToolbar(list) {
    if (!list || document.getElementById("rzGroupCreateToolbar")) return;
    const form = document.createElement("form");
    form.id = "rzGroupCreateToolbar";
    form.className = "rz-group-create-toolbar";
    form.innerHTML =
      '<div class="rz-group-create-heading"><span class="rz-mini">GROUP MESSAGES</span><strong>Bring your people together</strong></div>' +
      '<div class="rz-group-create-fields"><input class="rz-input" name="groupName" maxlength="80" placeholder="Group name" aria-label="Group name" required>' +
      '<input class="rz-input" name="groupMembers" maxlength="1200" placeholder="Creator usernames, separated by commas" aria-label="Creator usernames, separated by commas" required>' +
      '<button class="rz-btn primary" type="submit">Create group</button></div>' +
      '<p class="rz-group-create-status" role="status" aria-live="polite"></p>';
    list.parentNode.insertBefore(form, list);
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      const status = form.querySelector(".rz-group-create-status");
      const button = form.querySelector("button[type=submit]");
      const name = String(form.elements.groupName.value || "").trim();
      const members = String(form.elements.groupMembers.value || "")
        .split(/[,\n;]/).map(value => value.trim().replace(/^@/, "")).filter(Boolean);
      if (!members.length) {
        status.textContent = "Add at least one creator username.";
        return;
      }
      button.disabled = true;
      status.textContent = "Creating your group…";
      try {
        const result = await api("/api/v2/groups", {
          method: "POST",
          body: JSON.stringify({ name, members })
        });
        form.elements.groupName.value = "";
        form.elements.groupMembers.value = "";
        status.textContent = "Group created.";
        await refreshGroups(true);
        if (result && result.group && result.group.id) await openGroup(result.group.id);
      } catch (error) {
        status.textContent = error.message || "The group could not be created.";
      } finally {
        button.disabled = false;
      }
    });
  }

  function groupRow(group) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "rz-conversation-row rz-group-conversation-row";
    button.setAttribute("data-rz-group-id", group.id);
    const members = Array.isArray(group.members) ? group.members : [];
    const names = members.slice(0, 3).map(displayName).join(", ");
    const last = group.lastMessage;
    const preview = last ? (last.text || ({ voice: "Voice message", image: "Photo", video: "Video", file: "Attachment" }[last.messageType] || "Message")) : "Start the group conversation";
    button.innerHTML =
      '<span class="rz-group-avatar" aria-hidden="true"><img class="rz-group-logo" src="/rizora-mark.webp" alt=""></span>' +
      '<span class="rz-conversation-copy"><strong>' + escapeHtml(group.name) + '</strong>' +
      '<span class="rz-mini">' + escapeHtml(group.memberCount || members.length) + ' members' + (names ? " · " + escapeHtml(names) : "") + '</span>' +
      '<span class="rz-conversation-preview">' + escapeHtml(preview) + '</span></span>' +
      '<span class="rz-conversation-meta"><time>' + escapeHtml(group.lastMessage && formatTime(group.lastMessage.createdAt) || "") + '</time>' +
      (group.unread ? '<b class="rz-conversation-unread">' + (group.unread > 99 ? "99+" : group.unread) + '</b>' : "") + '</span>';
    button.addEventListener("click", function () { openGroup(group.id); });
    return button;
  }

  function formatTime(value) {
    const date = new Date(value || "");
    if (!Number.isFinite(date.getTime())) return "";
    try {
      const today = new Date();
      const same = date.toDateString() === today.toDateString();
      return same
        ? new Intl.DateTimeFormat([], { hour: "numeric", minute: "2-digit" }).format(date)
        : new Intl.DateTimeFormat([], { month: "short", day: "numeric" }).format(date);
    } catch (_) { return ""; }
  }

  async function refreshGroups(force) {
    const list = document.querySelector(".rz-conversation-list");
    if (!list || !currentUserId()) return;
    groupToolbar(list);
    if (groupListPromise) return groupListPromise;
    if (!force && Date.now() - lastGroupsLoadedAt < 4000) return;
    lastGroupsLoadedAt = Date.now();
    groupListPromise = api("/api/v2/groups").then(function (result) {
      const groups = Array.isArray(result.groups) ? result.groups : [];
      list.querySelectorAll("[data-rz-group-id]").forEach(node => node.remove());
      groups.slice().reverse().forEach(group => list.appendChild(groupRow(group)));
    }).catch(function (error) {
      const status = document.querySelector(".rz-group-create-status");
      if (status && error.status !== 401) status.textContent = error.message || "Groups could not be loaded.";
    }).finally(function () { groupListPromise = null; });
    return groupListPromise;
  }

  function renderGroupMessage(message, group) {
    const own = String(message.fromUserId || message.from || "") === currentUserId();
    const mediaType = String(message.messageType || "text");
    let media = "";
    if (message.mediaUrl) {
      const url = escapeHtml(message.mediaUrl);
      if (mediaType === "voice" || mediaType === "audio") media = '<audio controls preload="metadata" src="' + url + '"></audio>';
      else if (mediaType === "image") media = '<img class="rz-group-message-media" src="' + url + '" alt="Shared image" loading="lazy">';
      else if (mediaType === "video") media = '<video class="rz-group-message-media" controls playsinline preload="metadata" src="' + url + '"></video>';
      else media = '<a class="rz-btn" href="' + url + '" target="_blank" rel="noopener">Open attachment</a>';
    }
    const sender = (group.members || []).find(member => member.id === (message.fromUserId || message.from));
    const senderName = own ? "You" : displayName(sender);
    const body = message.text ? '<div class="rz-message-text">' + escapeHtml(message.text) + '</div>' : "";
    return '<article class="rz-message-bubble ' + (own ? "rz-message-own" : "rz-message-theirs") + '" data-rz-group-message="' + escapeHtml(message.id) + '">' +
      (!own ? '<span class="rz-group-message-sender">' + escapeHtml(senderName) + '</span>' : "") +
      body + media + '<div class="rz-message-meta"><time>' + escapeHtml(formatTime(message.createdAt)) + '</time></div></article>';
  }

  async function loadGroupThread(groupId, preserveScroll) {
    const box = document.getElementById("chatBox");
    if (!box || groupChatId !== groupId) return;
    const result = await api("/api/v2/groups/" + encodeURIComponent(groupId) + "/messages");
    if (groupChatId !== groupId) return;
    const group = result.group || {};
    const messages = Array.isArray(result.messages) ? result.messages : [];
    let history = box.querySelector(".rz-chat-history");
    if (!history) return;
    const nearBottom = history.scrollHeight - history.scrollTop - history.clientHeight < 90;
    history.innerHTML = messages.map(message => renderGroupMessage(message, group)).join("") ||
      '<div class="rz-chat-empty">This group is ready. Send the first message.</div>';
    if (!preserveScroll || nearBottom) history.scrollTop = history.scrollHeight;
  }

  async function openGroup(groupId) {
    const box = document.getElementById("chatBox");
    if (!box) return;
    if (window.RizoraPresence && typeof window.RizoraPresence.stopChatSync === "function") window.RizoraPresence.stopChatSync();
    if (groupPollTimer) window.clearInterval(groupPollTimer);
    groupPollTimer = null;
    groupChatId = String(groupId || "");
    try {
      const result = await api("/api/v2/groups/" + encodeURIComponent(groupChatId) + "/messages");
      const group = result.group || {};
      const messages = Array.isArray(result.messages) ? result.messages : [];
      box.innerHTML =
        '<section class="rz-card rz-chat-thread rz-group-chat-thread" data-rz-group-chat="' + escapeHtml(groupChatId) + '">' +
          '<header class="rz-chat-title"><span class="rz-group-avatar rz-group-avatar-large" aria-hidden="true"><img class="rz-group-logo" src="/rizora-mark.webp" alt=""></span>' +
            '<div class="rz-chat-person"><h3>' + escapeHtml(group.name || "Group") + '</h3><div class="rz-mini">' + escapeHtml(group.memberCount || (group.members || []).length) + ' members</div></div>' +
            '<button type="button" class="rz-btn" data-rz-group-leave>Leave</button></header>' +
          '<div class="rz-chat-history" role="log" aria-live="polite" aria-relevant="additions text">' +
            (messages.map(message => renderGroupMessage(message, group)).join("") || '<div class="rz-chat-empty">This group is ready. Send the first message.</div>') +
          '</div><form class="rz-chat-composer rz-group-chat-composer"><div class="rz-chat-attachment-row"><label class="rz-chat-attach" for="rzGroupChatAttachment"><input id="rzGroupChatAttachment" type="file" accept="image/*,video/mp4,video/webm,audio/*,application/pdf" aria-label="Attach a file from this device"><span aria-hidden="true">＋</span><strong>Attach</strong></label><small class="rz-chat-attachment-status" role="status" aria-live="polite">Photos, videos, audio or files</small></div><textarea class="rz-input" rows="1" maxlength="2000" placeholder="Message the group" aria-label="Message the group"></textarea>' +
          '<button type="submit" class="rz-btn primary">Send</button></form></section>';
      const form = box.querySelector(".rz-group-chat-composer");
      form.addEventListener("submit", async function (event) {
        event.preventDefault();
        const field = form.querySelector("textarea");
        const text = String(field.value || "").trim();
        const fileInput = form.querySelector("#rzGroupChatAttachment");
        const file = fileInput && fileInput.files && fileInput.files[0];
        const status = form.querySelector(".rz-chat-attachment-status");
        if (!text && !file) return;
        const button = form.querySelector("button[type=submit]");
        button.disabled = true;
        try {
          let media = null;
          if (file) {
            if (typeof window.RIZORA_UPLOAD_FILE !== "function") throw new Error("RIZORA device uploads are not ready. Refresh and try again.");
            if (status) status.textContent = "Uploading attachment securely…";
            media = await window.RIZORA_UPLOAD_FILE(file, status, { purpose: "private" });
          }
          const payload = { text };
          if (media) payload.mediaId = media.id;
          await api("/api/v2/groups/" + encodeURIComponent(groupChatId) + "/messages", {
            method: "POST",
            body: JSON.stringify(payload)
          });
          field.value = "";
          if (fileInput) fileInput.value = "";
          await loadGroupThread(groupChatId, false);
          await refreshGroups(true);
        } catch (error) {
          if (window.RIZORA_TOAST) window.RIZORA_TOAST(error.message || "Message could not be sent.");
        } finally {
          button.disabled = false;
          field.focus();
        }
      });
      const leave = box.querySelector("[data-rz-group-leave]");
      leave.addEventListener("click", async function () {
        if (!window.confirm("Leave this group? You will no longer receive its messages.")) return;
        leave.disabled = true;
        try {
          await api("/api/v2/groups/" + encodeURIComponent(groupChatId) + "/leave", { method: "POST", body: "{}" });
          groupChatId = "";
          if (groupPollTimer) window.clearInterval(groupPollTimer);
          groupPollTimer = null;
          box.innerHTML = "";
          await refreshGroups(true);
        } catch (error) {
          if (window.RIZORA_TOAST) window.RIZORA_TOAST(error.message || "You could not leave this group.");
          leave.disabled = false;
        }
      });
      const history = box.querySelector(".rz-chat-history");
      history.scrollTop = history.scrollHeight;
      groupPollTimer = window.setInterval(function () {
        loadGroupThread(groupChatId, true).catch(function () {});
        refreshGroups().catch(function () {});
      }, 3000);
    } catch (error) {
      if (window.RIZORA_TOAST) window.RIZORA_TOAST(error.message || "This group could not be opened.");
    }
  }

  function loadSdk() {
    if (window.LivekitClient && window.LivekitClient.Room) return Promise.resolve(window.LivekitClient);
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise(function (resolve, reject) {
      let index = 0;
      function next() {
        if (window.LivekitClient && window.LivekitClient.Room) { resolve(window.LivekitClient); return; }
        if (index >= SDK_URLS.length) {
          sdkPromise = null;
          reject(new Error("The call service could not load. Check your connection and retry."));
          return;
        }
        const script = document.createElement("script");
        script.src = SDK_URLS[index++];
        script.async = true;
        script.crossOrigin = "anonymous";
        script.onload = function () {
          if (window.LivekitClient && window.LivekitClient.Room) resolve(window.LivekitClient);
          else { script.remove(); next(); }
        };
        script.onerror = function () { script.remove(); next(); };
        document.head.appendChild(script);
      }
      next();
    });
    return sdkPromise;
  }

  function callOverlay(call, incoming) {
    const overlay = document.createElement("div");
    overlay.className = incoming ? "rz-call-incoming-overlay" : "rz-call-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", incoming ? "Incoming RIZORA call" : "RIZORA call");
    if (incoming) {
      const caller = call.caller || {};
      overlay.innerHTML =
        '<section class="rz-call-incoming-card"><span class="rz-mini">INCOMING ' + escapeHtml(String(call.callType || "audio").toUpperCase()) + ' CALL</span>' +
          '<div class="rz-call-incoming-avatar"><img class="rz-call-incoming-logo" src="/rizora-mark.webp" alt="RIZORA"></div><h2>' + escapeHtml(displayName(caller)) + '</h2>' +
          '<p>' + escapeHtml(caller.publicUsername || caller.username || "") + ' is calling you.</p>' +
          '<div class="rz-call-incoming-actions"><button type="button" class="rz-btn primary" data-rz-call-accept>Answer</button>' +
          '<button type="button" class="rz-btn" data-rz-call-reject>Decline</button></div>' +
          '<p class="rz-call-status" role="status" aria-live="polite"></p></section>';
    } else {
      const peer = incoming ? call.caller : call.recipient;
      overlay.innerHTML =
        '<section class="rz-call-window"><header class="rz-call-header"><div><span class="rz-mini">RIZORA ' + escapeHtml(String(call.callType || "audio").toUpperCase()) + ' CALL</span>' +
          '<h2>' + escapeHtml(displayName(peer)) + '</h2></div><span class="rz-call-status" data-rz-call-status role="status" aria-live="polite">Connecting…</span></header>' +
          '<div class="rz-call-stage" data-rz-call-stage><div class="rz-call-placeholder">Connecting your call…</div></div>' +
          '<div class="rz-call-controls"><button type="button" class="rz-btn" data-rz-call-mic aria-pressed="true">Mute mic</button>' +
          '<button type="button" class="rz-btn" data-rz-call-camera ' + (call.callType === "audio" ? "hidden" : "") + ' aria-pressed="true">Camera off</button>' +
          '<button type="button" class="rz-btn danger" data-rz-call-end>End call</button></div></section>';
    }
    overlay.setAttribute("data-rz-call-id", String(call.id || ""));
    document.body.appendChild(overlay);
    return overlay;
  }

  function setCallStatus(session, value, isError) {
    const node = session && session.overlay && session.overlay.querySelector("[data-rz-call-status]");
    if (node) {
      node.textContent = String(value || "");
      node.classList.toggle("is-error", !!isError);
    }
  }

  function attachCallTrack(session, track, participant, isLocal) {
    if (!session || !session.overlay || !track || typeof track.attach !== "function") return;
    const stage = session.overlay.querySelector("[data-rz-call-stage]");
    if (!stage) return;
    const identity = String(participant && participant.identity || (isLocal ? "local" : "remote"));
    let tile = Array.from(stage.querySelectorAll("[data-rz-call-participant]"))
      .find(node => node.getAttribute("data-rz-call-participant") === identity);
    if (!tile) {
      tile = document.createElement("div");
      tile.className = "rz-call-tile" + (isLocal ? " is-local" : "");
      tile.setAttribute("data-rz-call-participant", identity);
      const name = document.createElement("span");
      name.className = "rz-call-tile-name";
      name.textContent = isLocal ? "You" : String(participant && (participant.name || participant.identity) || "Creator");
      tile.appendChild(name);
      stage.querySelector(".rz-call-placeholder")?.remove();
      stage.appendChild(tile);
    }
    try {
      const element = track.attach();
      if (element) {
        element.classList.add(track.kind === "video" ? "rz-call-video" : "rz-call-audio");
        if (track.kind === "video") { element.autoplay = true; element.playsInline = true; element.muted = isLocal; }
        tile.appendChild(element);
        if (element.play) element.play().catch(function () {});
      }
    } catch (_) {}
  }

  function wireCallRoom(session) {
    const room = session.room;
    const events = session.sdk.RoomEvent;
    room.on(events.TrackSubscribed, function (track, publication, participant) {
      attachCallTrack(session, track, participant, false);
      if (track.kind === "audio" && typeof room.startAudio === "function") room.startAudio().catch(function () {});
    });
    room.on(events.TrackUnsubscribed, function (track) {
      try { track.detach().forEach(node => node.remove()); } catch (_) {}
    });
    room.on(events.LocalTrackPublished, function (publication, participant) {
      if (publication && publication.track) attachCallTrack(session, publication.track, participant || room.localParticipant, true);
    });
    room.on(events.ParticipantConnected, function (participant) {
      const stage = session.overlay.querySelector("[data-rz-call-stage]");
      if (stage && !Array.from(stage.querySelectorAll("[data-rz-call-participant]")).some(node => node.getAttribute("data-rz-call-participant") === String(participant.identity))) {
        const tile = document.createElement("div");
        tile.className = "rz-call-tile";
        tile.setAttribute("data-rz-call-participant", participant.identity);
        const label = document.createElement("span");
        label.className = "rz-call-tile-name";
        label.textContent = participant.name || "Creator";
        tile.appendChild(label);
        stage.querySelector(".rz-call-placeholder")?.remove();
        stage.appendChild(tile);
      }
      setCallStatus(session, "Connected. " + (participant.name || "Creator") + " joined.");
    });
    room.on(events.ParticipantDisconnected, function (participant) {
      const stage = session.overlay.querySelector("[data-rz-call-stage]");
      const tile = stage && Array.from(stage.querySelectorAll("[data-rz-call-participant]"))
        .find(node => node.getAttribute("data-rz-call-participant") === participant.identity);
      if (tile) tile.remove();
      setCallStatus(session, "The other creator left the call.");
    });
    room.on(events.Disconnected, function () {
      if (activeCall === session && !session.closing) {
        activeCall = null;
        if (session.overlay) session.overlay.remove();
      }
    });
  }

  async function connectCall(call, credentials, incoming) {
    const overlay = callOverlay(call, false);
    const session = {
      id: call.id,
      type: call.callType || "audio",
      peer: incoming ? call.caller : call.recipient,
      overlay,
      room: null,
      sdk: null,
      closing: false,
      micOn: false,
      cameraOn: false
    };
    if (activeCall && activeCall !== session) await closeCall(activeCall, false);
    activeCall = session;
    try {
      const sdk = await loadSdk();
      if (activeCall !== session) return;
      session.sdk = sdk;
      session.room = new sdk.Room({
        adaptiveStream: true,
        dynacast: true,
        audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
      wireCallRoom(session);
      setCallStatus(session, "Securing your call…");
      await session.room.connect(credentials.serverUrl, credentials.token);
      if (activeCall !== session) { await session.room.disconnect(); return; }
      const stage = overlay.querySelector("[data-rz-call-stage]");
      if (session.type === "video" && sdk.VideoPresets && sdk.VideoPresets.h720) {
        try {
          await session.room.localParticipant.setCameraEnabled(true, {
            resolution: sdk.VideoPresets.h720.resolution,
            frameRate: 24,
            facingMode: "user"
          });
          session.cameraOn = true;
        } catch (_) {
          setCallStatus(session, "Connected. Camera permission is unavailable; you can retry it below.", true);
        }
      }
      try {
        await session.room.localParticipant.setMicrophoneEnabled(true);
        session.micOn = true;
      } catch (_) {
        setCallStatus(session, "Connected, but microphone permission is unavailable.", true);
      }
      if (stage && !stage.children.length) {
        const placeholder = document.createElement("div");
        placeholder.className = "rz-call-placeholder";
        placeholder.textContent = session.type === "audio" ? "Audio call connected" : "Waiting for camera…";
        stage.appendChild(placeholder);
      }
      setCallStatus(session, "Call connected.");
      const mic = overlay.querySelector("[data-rz-call-mic]");
      const camera = overlay.querySelector("[data-rz-call-camera]");
      mic.setAttribute("aria-pressed", session.micOn ? "true" : "false");
      mic.textContent = session.micOn ? "Mute mic" : "Unmute mic";
      camera.setAttribute("aria-pressed", session.cameraOn ? "true" : "false");
      camera.textContent = session.cameraOn ? "Camera off" : "Camera on";
      mic.addEventListener("click", async function () {
        mic.disabled = true;
        try {
          session.micOn = !session.micOn;
          await session.room.localParticipant.setMicrophoneEnabled(session.micOn);
          mic.textContent = session.micOn ? "Mute mic" : "Unmute mic";
          mic.setAttribute("aria-pressed", session.micOn ? "true" : "false");
        } catch (error) {
          session.micOn = !session.micOn;
          setCallStatus(session, error.message || "Microphone could not be changed.", true);
        } finally { mic.disabled = false; }
      });
      camera.addEventListener("click", async function () {
        camera.disabled = true;
        try {
          session.cameraOn = !session.cameraOn;
          await session.room.localParticipant.setCameraEnabled(session.cameraOn);
          camera.textContent = session.cameraOn ? "Camera off" : "Camera on";
          camera.setAttribute("aria-pressed", session.cameraOn ? "true" : "false");
        } catch (error) {
          session.cameraOn = !session.cameraOn;
          setCallStatus(session, error.message || "Camera could not be changed.", true);
        } finally { camera.disabled = false; }
      });
      overlay.querySelector("[data-rz-call-end]").addEventListener("click", function () { closeCall(session, true); });
      overlay.addEventListener("keydown", function (event) {
        if (event.key === "Escape") { event.preventDefault(); closeCall(session, true); }
      });
    } catch (error) {
      setCallStatus(session, error.message || "RIZORA could not connect this call.", true);
      const end = overlay.querySelector("[data-rz-call-end]");
      if (end) end.addEventListener("click", function () { closeCall(session, true); });
    }
  }

  async function closeCall(session, notifyServer) {
    if (!session || session.closing) return;
    session.closing = true;
    if (notifyServer) {
      try { await api("/api/v2/calls/" + encodeURIComponent(session.id) + "/end", { method: "POST", body: "{}" }); } catch (_) {}
    }
    if (session.room) {
      try { await session.room.disconnect(); } catch (_) {}
    }
    if (session.overlay) session.overlay.remove();
    if (activeCall === session) activeCall = null;
  }

  async function startCall(target, type, name) {
    if (activeCall) {
      if (window.RIZORA_TOAST) window.RIZORA_TOAST("End your current call before starting another.");
      return;
    }
    const button = document.querySelector(".rz-chat-title [data-rz-call-type='" + type + "']");
    if (button) button.disabled = true;
    try {
      const result = await api("/api/v2/calls", {
        method: "POST",
        body: JSON.stringify({ recipient: target, type: type })
      });
      if (window.RIZORA_TOAST) window.RIZORA_TOAST(type === "video" ? "Calling " + name + "…" : "Starting your audio call…");
      await connectCall(result.call, result.credentials, false);
    } catch (error) {
      if (window.RIZORA_TOAST) window.RIZORA_TOAST(error.message || "The call could not be started.");
    } finally {
      if (button && button.isConnected) button.disabled = false;
    }
  }

  function injectCallButtons() {
    const thread = document.querySelector(".rz-chat-thread");
    const form = thread && thread.querySelector("#messageForm[data-chat-target]");
    const header = thread && thread.querySelector(".rz-chat-title");
    if (!form || !header || thread.classList.contains("rz-group-chat-thread") || header.querySelector(".rz-chat-call-actions")) return;
    const target = String(form.getAttribute("data-chat-target") || "");
    const name = String(header.querySelector("h3") && header.querySelector("h3").textContent || "Creator");
    const actions = document.createElement("div");
    actions.className = "rz-chat-call-actions";
    actions.innerHTML =
      '<button type="button" class="rz-btn rz-call-action" data-rz-call-type="audio" aria-label="Start audio call" title="Audio call"><span aria-hidden="true">☎</span><span>Audio</span></button>' +
      '<button type="button" class="rz-btn rz-call-action" data-rz-call-type="video" aria-label="Start video call" title="Video call"><span aria-hidden="true">▣</span><span>Video</span></button>';
    header.appendChild(actions);
    actions.querySelectorAll("[data-rz-call-type]").forEach(button => {
      button.addEventListener("click", function () { startCall(target, button.getAttribute("data-rz-call-type"), name); });
    });
  }

  function showIncomingCall(call) {
    if (incomingCallOverlay || activeCall || call.id === lastIncomingCallId) return;
    lastIncomingCallId = call.id;
    const overlay = callOverlay(call, true);
    incomingCallOverlay = overlay;
    const status = overlay.querySelector(".rz-call-status");
    const accept = overlay.querySelector("[data-rz-call-accept]");
    const reject = overlay.querySelector("[data-rz-call-reject]");
    accept.addEventListener("click", async function () {
      accept.disabled = true; reject.disabled = true;
      status.textContent = "Answering…";
      try {
        const result = await api("/api/v2/calls/" + encodeURIComponent(call.id) + "/accept", { method: "POST", body: "{}" });
        incomingCallOverlay = null;
        overlay.remove();
        await connectCall(result.call || call, result.credentials, true);
      } catch (error) {
        status.textContent = error.message || "This call could not be answered.";
        accept.disabled = false; reject.disabled = false;
        window.setTimeout(function () { if (overlay.isConnected) overlay.remove(); if (incomingCallOverlay === overlay) incomingCallOverlay = null; }, 2200);
      }
    });
    reject.addEventListener("click", async function () {
      accept.disabled = true; reject.disabled = true;
      try { await api("/api/v2/calls/" + encodeURIComponent(call.id) + "/reject", { method: "POST", body: "{}" }); } catch (_) {}
      overlay.remove();
      incomingCallOverlay = null;
    });
  }

  async function pollCalls() {
    if (!currentUserId() || document.hidden) return;
    try {
      const result = await api("/api/v2/calls");
      const calls = Array.isArray(result.calls) ? result.calls : [];
      const me = currentUserId();
      const incoming = calls.find(call => call.recipientId === me && call.status === "ringing");
      if (incoming) showIncomingCall(incoming);
      if (incomingCallOverlay) {
        const pending = calls.find(call => call.id === incomingCallOverlay.getAttribute("data-rz-call-id"));
        if (!pending || pending.status !== "ringing") { incomingCallOverlay.remove(); incomingCallOverlay = null; }
      }
      if (activeCall) {
        const current = calls.find(call => call.id === activeCall.id);
        if (current && ["rejected", "missed", "ended"].includes(current.status)) {
          setCallStatus(activeCall, current.status === "missed" ? "No answer." : current.status === "rejected" ? "Call declined." : "Call ended.");
          const session = activeCall;
          window.setTimeout(function () { closeCall(session, false); }, 900);
        } else if (current && current.status === "active") {
          setCallStatus(activeCall, "Call connected.");
        }
      }
    } catch (_) {}
  }

  function scan() {
    const groupThread = document.querySelector("[data-rz-group-chat]");
    const directThreadForm = document.querySelector("#messageForm[data-chat-target]");
    if (!groupThread && (directThreadForm || !document.getElementById("chatBox")) && groupChatId) {
      if (groupPollTimer) window.clearInterval(groupPollTimer);
      groupPollTimer = null;
      groupChatId = "";
    }
    const list = document.querySelector(".rz-conversation-list");
    if (list && currentUserId()) {
      groupToolbar(list);
      refreshGroups();
    }
    injectCallButtons();
    if (!currentUserId()) {
      if (groupPollTimer) window.clearInterval(groupPollTimer);
      groupPollTimer = null;
      groupChatId = "";
      if (callPollTimer) window.clearInterval(callPollTimer);
      callPollTimer = null;
      if (activeCall) closeCall(activeCall, false);
    } else if (!callPollTimer) {
      pollCalls();
      callPollTimer = window.setInterval(pollCalls, 3500);
    }
  }

  const observer = new MutationObserver(scan);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan);
  else scan();
  window.addEventListener("focus", pollCalls);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) pollCalls(); });

  window.RIZORA_CHAT_EXTENSIONS = {
    refreshGroups,
    openGroup,
    pollCalls,
    getActiveCall: function () { return activeCall ? { id: activeCall.id, type: activeCall.type } : null; }
  };
})();