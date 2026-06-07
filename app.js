import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getDatabase,
  ref,
  set,
  get,
  update,
  push,
  onValue,
  off,
  serverTimestamp,
  onDisconnect,
  query,
  orderByChild
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

/* ============================================
   INIT
   ============================================ */
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

/* ============================================
   HELPERS
   ============================================ */
function usernameToEmail(username) {
  return `${username.toLowerCase().replace(/[^a-z0-9]/g, "")}@chatplus.internal`;
}

function formatTime(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  return d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
}

function formatLastSeen(ts) {
  if (!ts) return "Son görülme: bilinmiyor";
  const d = new Date(ts);
  const now = new Date();
  const diff = now - d;
  if (diff < 60000) return "Az önce görüldü";
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `Son görülme: ${mins} dk önce`;
  if (d.toDateString() === now.toDateString())
    return `Son görülme: bugün ${formatTime(ts)}`;
  return `Son görülme: ${d.toLocaleDateString("tr-TR")} ${formatTime(ts)}`;
}

function formatDateLabel(ts) {
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return "Bugün";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return "Dün";
  return d.toLocaleDateString("tr-TR");
}

function chatId(uid1, uid2) {
  return [uid1, uid2].sort().join("_");
}

function avatarUrl(name) {
  const initials = encodeURIComponent((name || "U").slice(0, 2).toUpperCase());
  return `https://ui-avatars.com/api/?name=${initials}&background=6366f1&color=fff&size=128`;
}

function setLoading(btn, loading) {
  const text = btn.querySelector(".btn-text");
  const spinner = btn.querySelector(".btn-spinner");
  btn.disabled = loading;
  if (text)    text.classList.toggle("hidden", loading);
  if (spinner) spinner.classList.toggle("hidden", !loading);
}

function autoResize(el) {
  el.style.height = "auto";
  el.style.height = Math.min(el.scrollHeight, 120) + "px";
}

/* ============================================
   THEME
   ============================================ */
const themeToggle  = document.getElementById("theme-toggle");
const themeIcon    = document.getElementById("theme-icon");

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  themeIcon.className = theme === "dark" ? "fa-solid fa-moon" : "fa-solid fa-sun";
  localStorage.setItem("chatplus-theme", theme);
}

(function initTheme() {
  const saved = localStorage.getItem("chatplus-theme") || "dark";
  applyTheme(saved);
})();

themeToggle.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme");
  applyTheme(current === "dark" ? "light" : "dark");
});

/* ============================================
   AUTH FORMS
   ============================================ */
const authScreen   = document.getElementById("auth-screen");
const chatScreen   = document.getElementById("chat-screen");

const loginForm    = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");
const loginError   = document.getElementById("login-error");
const registerError= document.getElementById("register-error");
const registerSucc = document.getElementById("register-success");

document.getElementById("go-register").addEventListener("click", (e) => {
  e.preventDefault();
  loginForm.classList.remove("active");
  registerForm.classList.add("active");
  loginError.textContent = "";
});

document.getElementById("go-login").addEventListener("click", (e) => {
  e.preventDefault();
  registerForm.classList.remove("active");
  loginForm.classList.add("active");
  registerError.textContent = "";
  registerSucc.classList.add("hidden");
});

/* REGISTER */
registerForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  registerError.textContent = "";
  registerSucc.classList.add("hidden");

  const username = document.getElementById("reg-username").value.trim();
  const pass1    = document.getElementById("reg-password").value;
  const pass2    = document.getElementById("reg-password2").value;
  const btn      = registerForm.querySelector(".btn-primary");

  if (!username || username.length < 3) {
    registerError.textContent = "Kullanıcı adı en az 3 karakter olmalı."; return;
  }
  if (!/^[a-zA-Z0-9_]+$/.test(username)) {
    registerError.textContent = "Kullanıcı adı yalnızca harf, rakam ve _ içerebilir."; return;
  }
  if (pass1.length < 6) {
    registerError.textContent = "Şifre en az 6 karakter olmalı."; return;
  }
  if (pass1 !== pass2) {
    registerError.textContent = "Şifreler eşleşmiyor."; return;
  }

  setLoading(btn, true);

  try {
    // Check username uniqueness
    const snap = await get(ref(db, `usernames/${username.toLowerCase()}`));
    if (snap.exists()) {
      registerError.textContent = "Bu kullanıcı adı zaten alınmış.";
      setLoading(btn, false); return;
    }

    const email = usernameToEmail(username);
    const cred  = await createUserWithEmailAndPassword(auth, email, pass1);
    const uid   = cred.user.uid;

    await set(ref(db, `users/${uid}`), {
      username,
      bio: "",
      photoURL: avatarUrl(username),
      online: false,
      lastSeen: Date.now(),
      createdAt: Date.now()
    });

    await set(ref(db, `usernames/${username.toLowerCase()}`), uid);

    // Sign out immediately — user must log in
    await signOut(auth);

    registerForm.reset();
    registerSucc.textContent = "Kayıt başarılı! Şimdi giriş yapabilirsin.";
    registerSucc.classList.remove("hidden");
    setTimeout(() => {
      registerForm.classList.remove("active");
      loginForm.classList.add("active");
      registerSucc.classList.add("hidden");
    }, 2000);

  } catch (err) {
    registerError.textContent = firebaseErrorMsg(err.code);
  } finally {
    setLoading(btn, false);
  }
});

/* LOGIN */
loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginError.textContent = "";

  const username = document.getElementById("login-username").value.trim();
  const password = document.getElementById("login-password").value;
  const btn      = loginForm.querySelector(".btn-primary");

  if (!username || !password) {
    loginError.textContent = "Tüm alanları doldurun."; return;
  }

  setLoading(btn, true);

  try {
    const snap = await get(ref(db, `usernames/${username.toLowerCase()}`));
    if (!snap.exists()) {
      loginError.textContent = "Kullanıcı bulunamadı.";
      setLoading(btn, false); return;
    }
    const email = usernameToEmail(username);
    await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    loginError.textContent = firebaseErrorMsg(err.code);
    setLoading(btn, false);
  }
});

function firebaseErrorMsg(code) {
  const map = {
    "auth/invalid-email":          "Geçersiz e-posta.",
    "auth/user-not-found":         "Kullanıcı bulunamadı.",
    "auth/wrong-password":         "Yanlış şifre.",
    "auth/invalid-credential":     "Kullanıcı adı veya şifre hatalı.",
    "auth/email-already-in-use":   "Bu kullanıcı adı zaten kayıtlı.",
    "auth/weak-password":          "Şifre en az 6 karakter olmalı.",
    "auth/too-many-requests":      "Çok fazla deneme. Lütfen bekle.",
    "auth/network-request-failed": "Ağ bağlantısı hatası."
  };
  return map[code] || "Bir hata oluştu. Lütfen tekrar dene.";
}

/* ============================================
   AUTH STATE
   ============================================ */
let currentUser = null;
let currentUserData = null;
let presenceRef = null;
let presenceInterval = null;

onAuthStateChanged(auth, async (user) => {
  if (user) {
    currentUser = user;
    const snap = await get(ref(db, `users/${user.uid}`));
    if (!snap.exists()) { await signOut(auth); return; }
    currentUserData = snap.val();

    setupPresence(user.uid);
    showChatScreen();
  } else {
    currentUser = null;
    currentUserData = null;
    if (presenceInterval) clearInterval(presenceInterval);
    showAuthScreen();
  }
});

function showChatScreen() {
  authScreen.classList.add("hidden");
  chatScreen.classList.remove("hidden");
  initChatScreen();
}

function showAuthScreen() {
  chatScreen.classList.add("hidden");
  authScreen.classList.remove("hidden");
  loginForm.classList.add("active");
  registerForm.classList.remove("active");
  teardownChat();
}

/* ============================================
   PRESENCE
   ============================================ */
function setupPresence(uid) {
  presenceRef = ref(db, `users/${uid}`);
  const connRef = ref(db, ".info/connected");

  onValue(connRef, (snap) => {
    if (snap.val() === true) {
      update(presenceRef, { online: true, lastSeen: Date.now() });
      onDisconnect(presenceRef).update({ online: false, lastSeen: serverTimestamp() });
    }
  });

  // Heartbeat every 30s
  presenceInterval = setInterval(() => {
    if (currentUser) {
      update(presenceRef, { online: true, lastSeen: Date.now() });
    }
  }, 30000);

  window.addEventListener("beforeunload", () => {
    update(presenceRef, { online: false, lastSeen: Date.now() });
  });
}

/* ============================================
   LOGOUT
   ============================================ */
document.getElementById("logout-btn").addEventListener("click", async () => {
  if (currentUser) {
    await update(ref(db, `users/${currentUser.uid}`), { online: false, lastSeen: Date.now() });
  }
  await signOut(auth);
});

/* ============================================
   CHAT SCREEN
   ============================================ */
let usersListener  = null;
let chatListener   = null;
let typingListener = null;
let typingTimeout  = null;
let activePeerId   = null;
let allUsers       = {};

function initChatScreen() {
  // Update sidebar user info
  refreshSidebarUser();

  // Load user list
  listenUsers();
}

function teardownChat() {
  if (usersListener)  { off(ref(db, "users")); usersListener = null; }
  teardownChatListeners();
  activePeerId = null;
  allUsers = {};
}

function teardownChatListeners() {
  if (activePeerId && currentUser) {
    const cid = chatId(currentUser.uid, activePeerId);
    if (chatListener)   { off(ref(db, `chats/${cid}/messages`)); chatListener = null; }
    if (typingListener) { off(ref(db, `typing/${cid}/${activePeerId}`)); typingListener = null; }
    // Clear own typing
    update(ref(db, `typing/${cid}/${currentUser.uid}`), { typing: false });
  }
}

function refreshSidebarUser() {
  if (!currentUserData) return;
  document.getElementById("sidebar-username").textContent = currentUserData.username || "";
  document.getElementById("sidebar-status-text").textContent = currentUserData.bio || "Çevrimiçi";
  const av = document.getElementById("sidebar-avatar");
  av.src = currentUserData.photoURL || avatarUrl(currentUserData.username);
}

/* ============================================
   USER LIST
   ============================================ */
function listenUsers() {
  const usersDbRef = ref(db, "users");
  usersListener = onValue(usersDbRef, (snap) => {
    allUsers = {};
    snap.forEach((child) => {
      allUsers[child.key] = { uid: child.key, ...child.val() };
    });
    renderUserList(document.getElementById("user-search").value.trim().toLowerCase());
  });
}

function renderUserList(filter = "") {
  const list = document.getElementById("user-list");
  const entries = Object.values(allUsers).filter(u => u.uid !== currentUser.uid);

  const filtered = filter
    ? entries.filter(u => u.username.toLowerCase().includes(filter))
    : entries;

  if (!filtered.length) {
    list.innerHTML = `<div class="empty-list"><i class="fa-solid fa-users-slash"></i><p>Kullanıcı bulunamadı</p></div>`;
    return;
  }

  // Sort: online first, then by username
  filtered.sort((a, b) => {
    if (a.online && !b.online) return -1;
    if (!a.online && b.online) return 1;
    return a.username.localeCompare(b.username);
  });

  list.innerHTML = "";
  filtered.forEach(u => {
    const item = document.createElement("div");
    item.className = "user-item" + (u.uid === activePeerId ? " active" : "");
    item.dataset.uid = u.uid;

    const statusDot  = u.online ? "online" : "offline";
    const statusText = u.online ? "Çevrimiçi" : formatLastSeen(u.lastSeen);

    item.innerHTML = `
      <div class="avatar-wrapper">
        <img src="${u.photoURL || avatarUrl(u.username)}" alt="${u.username}" class="avatar avatar-sm" />
        <span class="status-dot ${statusDot}"></span>
      </div>
      <div class="user-item-info">
        <span class="username">${u.username}</span>
        <span class="user-item-status">${u.bio || statusText}</span>
      </div>
    `;

    item.addEventListener("click", () => openChat(u.uid));
    list.appendChild(item);
  });
}

document.getElementById("user-search").addEventListener("input", (e) => {
  renderUserList(e.target.value.trim().toLowerCase());
});

/* ============================================
   MOBILE SIDEBAR
   ============================================ */
const sidebar         = document.getElementById("sidebar");
const sidebarOverlay  = document.getElementById("sidebar-overlay");
const hamburgerBtn    = document.getElementById("hamburger-btn");
const openSidebarBtn  = document.getElementById("open-sidebar-btn");
const backBtn         = document.getElementById("back-btn");

function openSidebar() {
  sidebar.classList.add("open");
  sidebarOverlay.classList.add("show");
}

function closeSidebar() {
  sidebar.classList.remove("open");
  sidebarOverlay.classList.remove("show");
}

hamburgerBtn?.addEventListener("click", openSidebar);
openSidebarBtn?.addEventListener("click", openSidebar);
sidebarOverlay.addEventListener("click", closeSidebar);
backBtn?.addEventListener("click", () => {
  openSidebar();
});

/* ============================================
   OPEN CHAT
   ============================================ */
function openChat(peerUid) {
  if (peerUid === activePeerId) { closeSidebar(); return; }

  teardownChatListeners();
  activePeerId = peerUid;

  // Highlight active user
  document.querySelectorAll(".user-item").forEach(el => {
    el.classList.toggle("active", el.dataset.uid === peerUid);
  });

  closeSidebar();

  const peer = allUsers[peerUid];
  if (!peer) return;

  // Update chat header
  const chatPeerAvatar = document.getElementById("chat-peer-avatar");
  chatPeerAvatar.src = peer.photoURL || avatarUrl(peer.username);
  document.getElementById("chat-peer-name").textContent = peer.username;
  updatePeerStatus(peer);

  document.getElementById("no-chat").classList.add("hidden");
  document.getElementById("active-chat").classList.remove("hidden");

  // Messages
  const cid = chatId(currentUser.uid, peerUid);
  const messagesRef = ref(db, `chats/${cid}/messages`);
  const messagesList = document.getElementById("messages-list");
  messagesList.innerHTML = "";

  chatListener = onValue(query(messagesRef, orderByChild("ts")), (snap) => {
    renderMessages(snap, peer);
  });

  // Typing
  const peerTypingRef = ref(db, `typing/${cid}/${peerUid}`);
  typingListener = onValue(peerTypingRef, (snap) => {
    const data = snap.val();
    const indicator = document.getElementById("typing-indicator");
    const typingText = document.getElementById("typing-text");
    if (data && data.typing) {
      typingText.textContent = `${peer.username} yazıyor`;
      indicator.classList.remove("hidden");
      scrollToBottom();
    } else {
      indicator.classList.add("hidden");
    }
  });

  // Listen for peer status changes
  onValue(ref(db, `users/${peerUid}`), (snap) => {
    if (!snap.exists()) return;
    const data = snap.val();
    allUsers[peerUid] = { uid: peerUid, ...data };
    updatePeerStatus(data);
  });

  // Mark messages as read
  markMessagesRead(cid, peerUid);
}

function updatePeerStatus(peer) {
  const statusEl = document.getElementById("chat-peer-status");
  if (peer.online) {
    statusEl.textContent = "Çevrimiçi";
    statusEl.className = "peer-status";
  } else {
    statusEl.textContent = formatLastSeen(peer.lastSeen);
    statusEl.className = "peer-status offline";
  }
}

/* ============================================
   RENDER MESSAGES
   ============================================ */
let lastDateLabel = "";

function renderMessages(snap, peer) {
  const list = document.getElementById("messages-list");
  list.innerHTML = "";
  lastDateLabel = "";

  snap.forEach((child) => {
    const msg = { id: child.key, ...child.val() };
    appendMessage(msg, peer);
  });

  scrollToBottom();

  // Mark as read
  if (activePeerId && currentUser) {
    const cid = chatId(currentUser.uid, activePeerId);
    markMessagesRead(cid, activePeerId);
  }
}

function appendMessage(msg, peer) {
  const list = document.getElementById("messages-list");
  const isOut = msg.senderId === currentUser.uid;

  // Date separator
  const dateLabel = formatDateLabel(msg.ts || Date.now());
  if (dateLabel !== lastDateLabel) {
    lastDateLabel = dateLabel;
    const sep = document.createElement("div");
    sep.className = "date-separator";
    sep.innerHTML = `<span>${dateLabel}</span>`;
    list.appendChild(sep);
  }

  const wrapper = document.createElement("div");
  wrapper.className = `message-wrapper ${isOut ? "outgoing" : "incoming"}`;
  wrapper.dataset.msgId = msg.id;

  const time = formatTime(msg.ts);
  let tickHtml = "";
  if (isOut) {
    if (msg.readBy && msg.readBy[activePeerId]) {
      tickHtml = `<span class="tick-icon read"><i class="fa-solid fa-check-double"></i></span>`;
    } else {
      tickHtml = `<span class="tick-icon"><i class="fa-solid fa-check"></i></span>`;
    }
  }

  wrapper.innerHTML = `
    <div class="message-bubble">${escapeHtml(msg.text)}</div>
    <div class="message-meta">
      <span class="message-time">${time}</span>
      ${tickHtml}
    </div>
  `;

  list.appendChild(wrapper);
}

function escapeHtml(text) {
  return (text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;")
    .replace(/\n/g, "<br>");
}

function scrollToBottom() {
  const container = document.getElementById("messages-container");
  setTimeout(() => { container.scrollTop = container.scrollHeight; }, 50);
}

/* ============================================
   MARK AS READ
   ============================================ */
async function markMessagesRead(cid, peerUid) {
  if (!currentUser) return;
  const msgsRef = ref(db, `chats/${cid}/messages`);
  const snap = await get(msgsRef);
  const updates = {};
  snap.forEach((child) => {
    const msg = child.val();
    if (msg.senderId === peerUid && !(msg.readBy && msg.readBy[currentUser.uid])) {
      updates[`${child.key}/readBy/${currentUser.uid}`] = true;
    }
  });
  if (Object.keys(updates).length > 0) {
    update(msgsRef, updates);
  }
}

/* ============================================
   SEND MESSAGE
   ============================================ */
const messageInput = document.getElementById("message-input");
const sendBtn      = document.getElementById("send-btn");

messageInput.addEventListener("input", () => {
  autoResize(messageInput);
  sendBtn.disabled = !messageInput.value.trim();
  sendTypingSignal();
});

messageInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    if (!sendBtn.disabled) sendMessage();
  }
});

sendBtn.addEventListener("click", sendMessage);

async function sendMessage() {
  if (!activePeerId || !currentUser) return;
  const text = messageInput.value.trim();
  if (!text) return;

  messageInput.value = "";
  messageInput.style.height = "auto";
  sendBtn.disabled = true;

  const cid = chatId(currentUser.uid, activePeerId);
  const msgsRef = ref(db, `chats/${cid}/messages`);

  const msgData = {
    text,
    senderId: currentUser.uid,
    ts: Date.now(),
    readBy: {}
  };

  try {
    await push(msgsRef, msgData);
    // Clear typing
    await update(ref(db, `typing/${cid}/${currentUser.uid}`), { typing: false });
  } catch (err) {
    console.error("Mesaj gönderilemedi:", err);
  }
}

/* ============================================
   TYPING SIGNAL
   ============================================ */
function sendTypingSignal() {
  if (!activePeerId || !currentUser) return;
  const cid = chatId(currentUser.uid, activePeerId);
  const myTypingRef = ref(db, `typing/${cid}/${currentUser.uid}`);

  update(myTypingRef, { typing: true });

  if (typingTimeout) clearTimeout(typingTimeout);
  typingTimeout = setTimeout(() => {
    update(myTypingRef, { typing: false });
  }, 2500);
}

/* ============================================
   PROFILE MODAL
   ============================================ */
const profileModal       = document.getElementById("profile-modal");
const sidebarProfileBtn  = document.getElementById("sidebar-profile-btn");
const closeProfileModal  = document.getElementById("close-profile-modal");
const avatarFileInput    = document.getElementById("avatar-file-input");
const profileAvatarPrev  = document.getElementById("profile-avatar-preview");
const avatarUploadStatus = document.getElementById("avatar-upload-status");
const profileBio         = document.getElementById("profile-bio");
const saveProfileBtn     = document.getElementById("save-profile-btn");
const profileSaveStatus  = document.getElementById("profile-save-status");

sidebarProfileBtn.addEventListener("click", openProfileModal);

function openProfileModal() {
  if (!currentUserData) return;
  document.getElementById("profile-username-display").value = currentUserData.username || "";
  profileBio.value = currentUserData.bio || "";
  profileAvatarPrev.src = currentUserData.photoURL || avatarUrl(currentUserData.username);
  avatarUploadStatus.textContent = "";
  profileSaveStatus.classList.add("hidden");
  profileModal.classList.remove("hidden");
}

closeProfileModal.addEventListener("click", () => {
  profileModal.classList.add("hidden");
});

profileModal.addEventListener("click", (e) => {
  if (e.target === profileModal) profileModal.classList.add("hidden");
});

/* IMGBB UPLOAD */
avatarFileInput.addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;

  if (file.size > 5 * 1024 * 1024) {
    avatarUploadStatus.textContent = "Dosya 5MB'dan büyük olamaz.";
    avatarUploadStatus.style.color = "var(--danger)";
    return;
  }

  avatarUploadStatus.textContent = "Yükleniyor...";
  avatarUploadStatus.style.color = "var(--text-muted)";

  const key = typeof IMGBB_API_KEY !== "undefined" ? IMGBB_API_KEY : "";

  if (!key || key === "YOUR_IMGBB_API_KEY_HERE") {
    avatarUploadStatus.textContent = "ImgBB API key ayarlanmamış. firebase-config.js dosyasına ekle.";
    avatarUploadStatus.style.color = "var(--warning)";
    // Preview locally for demo
    const reader = new FileReader();
    reader.onload = (ev) => { profileAvatarPrev.src = ev.target.result; };
    reader.readAsDataURL(file);
    return;
  }

  try {
    const formData = new FormData();
    formData.append("image", file);

    const res = await fetch(`https://api.imgbb.com/1/upload?key=${key}`, {
      method: "POST",
      body: formData
    });
    const data = await res.json();

    if (data.success) {
      profileAvatarPrev.src = data.data.url;
      avatarUploadStatus.textContent = "Fotoğraf yüklendi!";
      avatarUploadStatus.style.color = "var(--success)";
      currentUserData._pendingPhotoURL = data.data.url;
    } else {
      throw new Error("ImgBB hatası");
    }
  } catch {
    avatarUploadStatus.textContent = "Yükleme başarısız. API key'i kontrol et.";
    avatarUploadStatus.style.color = "var(--danger)";
  }
});

/* SAVE PROFILE */
saveProfileBtn.addEventListener("click", async () => {
  if (!currentUser || !currentUserData) return;
  setLoading(saveProfileBtn, true);
  profileSaveStatus.classList.add("hidden");

  const bio = profileBio.value.trim().slice(0, 100);
  const photoURL = currentUserData._pendingPhotoURL || currentUserData.photoURL;

  try {
    await update(ref(db, `users/${currentUser.uid}`), { bio, photoURL });
    currentUserData.bio = bio;
    currentUserData.photoURL = photoURL;
    delete currentUserData._pendingPhotoURL;

    refreshSidebarUser();

    profileSaveStatus.textContent = "Profil güncellendi!";
    profileSaveStatus.classList.remove("hidden");
    setTimeout(() => {
      profileModal.classList.add("hidden");
      profileSaveStatus.classList.add("hidden");
    }, 1500);
  } catch {
    profileSaveStatus.textContent = "Kayıt başarısız.";
    profileSaveStatus.style.color = "var(--danger)";
    profileSaveStatus.classList.remove("hidden");
  } finally {
    setLoading(saveProfileBtn, false);
  }
});
