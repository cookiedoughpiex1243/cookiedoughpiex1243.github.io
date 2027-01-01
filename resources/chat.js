//Variables :D
const CLOUD_URL = "https://josh-backend-om8q.onrender.com";
function authHeaders() {
  const token = sessionStorage.getItem('tabToken');
  return token ? { Authorization: `Bearer ${token}` } : {};
}
const guardSite = sessionStorage.getItem("site") || "unknown";
if ((guardSite === "echat" || guardSite === "jchat" || guardSite === "schat")
    && !sessionStorage.getItem('tabToken')
    && localStorage.getItem('rememberedLogin') !== 'true') {
  window.location.replace("login");
  throw new Error('No active tab session');
}
if ((guardSite === "jchat" || guardSite === "schat")
    && sessionStorage.getItem('authUser') && sessionStorage.getItem('authUser') !== 'josh') {
  window.location.replace(sessionStorage.getItem('authUser') === 'emma' ? 'echat' : 'login');
  throw new Error('User not allowed on this site');
}
const socket = io(CLOUD_URL, { withCredentials: true, auth: { tabToken: sessionStorage.getItem('tabToken') || undefined } });

let clicked = false;
let lastSentDate;
let lastSentHour;
let lastSentMinute;
let lastReplied = null;
let lastRepliedID = null;
let msgCount = null;
const isMobile = isTouchDevice;
const messageInput = document.getElementById('userMsg2');
const wrapper = document.querySelector('.cwrapper');
const sendbtn = document.getElementById('sendbtn');
const typeIndicator = document.getElementById("typing-indicator");
const replyIndicator = document.getElementById("replying-indicator");
let Rid = null;
let hasFocus = document.hasFocus();

const site = sessionStorage.getItem("site") || "unknown";
const user = sessionStorage.getItem("user") || "anonymous";


const chatType = (site === "echat" || site === "jchat") ? "private" : "public";

// --- Last-read tracking for scroll-to-unread ---
let myLastReadID = null;
let lastReadResolve;
const lastReadPromise = (chatType === 'private')
    ? new Promise(resolve => { 
        lastReadResolve = resolve;
        setTimeout(() => {
            if (lastReadResolve) {
                console.warn("lastReadPromise timed out.");
                lastReadResolve();
                lastReadResolve = null;
            }
        }, 3000);
      })
    : Promise.resolve(); // public chat doesn't use unread scroll


//Functions :D
function sendSystemMessage(msg) {
    const msgData = {
        text: msg,
        timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}),
        sender: "System",
        room: chatType,
        id: Date.now(),
        Rid: Rid
    };
    socket.emit("send_message", msgData);
}

function getSenderColor(sender) {
    if (!sender) return "#ff00ff";
    const s = sender.toLowerCase();
    if (s === "josh") return "#00ffff";
    if (s === "system") return "red";
    return "#ff00ff";
}

function cancelReply() {
    if(lastReplied != null) {
        Rid = null;
        lastReplied.style.border = `2px solid ${getSenderColor(lastReplied.getAttribute("data-sender"))}`;
        lastReplied.style.scale = "1";
        replyIndicator.style.display = "none";
    }	
}

function selectReply() {
    messageInput.focus();
	cancelReply();
    const selected = event.target.closest(".messageBox");
    lastReplied = selected;
	if (!selected) return;
    Rid = selected.getAttribute("msg-id");
	if (Rid === null) cancelReply;
    selected.style.border = "2px solid red";
    replyIndicator.style.display = "flex";
}

document.body.style.display = "flex";
console.log("Touchscreen: "+isMobile);

//Join socket room on connecting, then immediately announce our own focus state
socket.on('connect', () => {
    socket.emit('join_room', { room: chatType });
    if (chatType === 'private') {
        socket.emit("focused", {room: chatType, lastID: null});
    }
});

// Receive our own last-read cursor from the server
socket.on("myLastRead", (id) => {
    myLastReadID = id;
    if (lastReadResolve) { lastReadResolve(); lastReadResolve = null; }
});
const notif = new Audio('resources/notification.mp3');
const notificationPreferenceKey = `chatNotificationsEnabled:${user}`;
let notificationsEnabled = localStorage.getItem(notificationPreferenceKey) === 'true';
const defaultTitle = document.title;
let newMsgs = 0;

socket.on('receive_message', (msg) => {
    if (!hasNewerMessages) {
        renderMessage(msg);
    } else {
        // User is mid-history; track but don't append yet
        pendingLiveMsgCount++;
        updateNewMsgBadge();
    }
    if(!hasFocus) {
        if (notificationsEnabled) {
            notif.currentTime = 0;
            notif.play().catch(e => console.warn("Audio play blocked:", e));
        }
        document.title = `(${++newMsgs}) ${defaultTitle}`;
    }
});

socket.on("eFocused", () => {
    if(site == "jchat")messageInput.placeholder = "ykw is Online.";});
socket.on("jFocused", () => {
if(site=="echat")messageInput.placeholder = "Josh is Online"});
socket.on("eGone", () => {
	if(site=="jchat")messageInput.placeholder = "Type to send a message...";});
socket.on("jGone", () => {
	if(site=="echat")messageInput.placeholder = "Type to send a message...";});



socket.on("message_deleted", (id) => {
    const msgElement = wrapper.querySelector(`.messageBox[msg-id='${id}']`);
    if (msgElement) {
        wrapper.removeChild(msgElement);
		console.log("A message was deleted");
    }
});

socket.on('chat_cleared', () => {
    wrapper.innerHTML = '<div class="messageBox" style="border:2px solid red"><h4 style="color:red">System</h4>Messages Deleted<h6>Recently</h6></div>';
});

// --- Typing indicator ---
// Server owns the inactivity timer (2.5s). Client sends throttled pings.
// Call stopTyping() explicitly for immediate stops (empty Enter, slash cmds).
let lastTypingPing = 0;
let isTyping = false;

function stopTyping() {
    if (isTyping) {
        isTyping = false;
        lastTypingPing = 0;
        socket.emit('stop_typing', { room: chatType, user: user });
    }
}

messageInput.addEventListener('keypress', function(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        sendMessage();
    }
});

messageInput.addEventListener("input", () => {
    const now = Date.now();
    if (now - lastTypingPing > 1200) {
        lastTypingPing = now;
        isTyping = true;
        socket.emit("typing", { room: chatType, user: user });
    }
});
socket.on("display_typing", () => {
    console.log("displaying typing")
    typeIndicator.style.display = "flex";
});
socket.on("hide_typing", () => {
    console.log("stopping typing");
    typeIndicator.style.display = "none";   
});

async function sendMessage() {
    hideReturnButton();
    const message = messageInput.value.trim();
    if (message === '') {
		cancelReply();
        replyIndicator.style.display = "none";
        stopTyping();
        return;
    }
    switch(message) {
        case '/logout':
            stopTyping();
            await fetch(`${CLOUD_URL}/auth/logout`, { method: 'POST', credentials: 'include', headers: authHeaders() }).catch(() => {});
            localStorage.removeItem('rememberedLogin');
            sessionStorage.clear();
            sessionStorage.setItem('site', 'login');
            window.location.replace("login");
            messageInput.value = ''; 
            return;
            break;
            case '/back':
                stopTyping();
                user == 'josh' ? window.location.href='loggedin': history.back();
                return;
                break;
        case '/push on':
            stopTyping();
            messageInput.value = '';
            if (typeof enablePushNotifications === 'function') {
                await enablePushNotifications();
            } else {
                sendSystemMessage('Push notifications are unavailable on this page.');
            }
            return;
        case '/push off':
            stopTyping();
            messageInput.value = '';
            if (typeof disablePushNotifications === 'function') {
                await disablePushNotifications();
            }
            return;
        case '/notif on':
            stopTyping();
            notificationsEnabled = true;
            localStorage.setItem(notificationPreferenceKey, 'true');
            messageInput.value = '';
            sendSystemMessage('Sound notifications enabled.');
            return;
        case '/notif off':
            stopTyping();
            notificationsEnabled = false;
            localStorage.setItem(notificationPreferenceKey, 'false');
            messageInput.value = '';
            sendSystemMessage('Sound notifications disabled.');
            return;
        case '/help':
const msg = `Hello :D, here's some information:\n
/logout to logout (or just redirect to login page)\n
/img to upload an image or video\n
/help for this message :D`
            sendSystemMessage(msg);
            stopTyping();
            messageInput.value = '';
            break;
        case '/img':
            stopTyping();
            messageInput.value = '';
            triggerImageUpload();
            return;
        case '/clearall':
		if(user === "josh"){
            if(window.confirm("WAIT STOP YOU SURE??????")){
                if(window.confirm("Pressing ok will delete all data in file.")){
                    socket.emit("clear_chat", chatType);
                    console.log("chat cleared");
                }
            }
        }
		else {
			sendSystemMessage("Lol no. Only josh gets to do that :)");
			console.log(`${user} tried clearing chat...tsk tsk`);
			}
			messageInput.value = '';
        return;
        default:
    
    

    const emojiMap = {
        ":+1:": "👍", ":thumbsup:": "👍", ":grin:": "😄",
        ":sad:": "😢", ":heart:": "❤️", ":rofl:": "🤣",
        ":wink:": "😉", ":sob:": "😭", ":angry:": "😠",
        ":surprised:": "😮", ":cool:": "😎", ":sweat:": "😅",
        ":pensive:": "😔"
    };

    let processedMessage = message.replace(/:[a-z0-9+]+:/gi, (match) => emojiMap[match] || match);

    const msgData = {
        text: processedMessage,
        timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}),
        sender: user,
        room: chatType,
        id: Date.now(),
        Rid: Rid
        
    };

    try {
        socket.emit('send_message', msgData);
        messageInput.value = '';
        if (Rid != null) replyIndicator.style.display = "flex" ? replyIndicator.style.display = "none" : null;
        cancelReply();
    } catch (err) {
        console.error("Error sending message:", err);
    }
    break;
    }
}


sendbtn.addEventListener('click', sendMessage);

let isHistoryLoading = false;

// --- Pagination state ---
const LOAD_LIMIT = 100;        // default limit per REST fetch (must match server)
let oldestMessageID = null;    // oldest rendered — scroll UP loads before this
let newestLoadedID = null;     // newest rendered via REST — scroll DOWN loads after this
let hasMoreMessages = true;    // can we scroll up for more?
let hasNewerMessages = false;  // are we mid-history (gap between rendered and actual newest)?
let isFetchingMore = false;
let scrollSentinel = null;     // top sentinel (load older)
let bottomSentinel = null;     // bottom sentinel (load newer)
let pendingLiveMsgCount = 0;   // live messages received while mid-history

// Badge that shows when live messages arrive while user is mid-history
let newMsgBadge = null;
function updateNewMsgBadge() {
    if (!newMsgBadge) {
        newMsgBadge = document.createElement('div');
        newMsgBadge.style.cssText = 'position:fixed;bottom:80px;right:71px;background:#00ffff;color:#0b0c10;padding:8px 16px;border-radius:20px;cursor:pointer;font-weight:bold;z-index:1000;box-shadow:0 2px 12px rgba(0,255,255,0.4);';
        newMsgBadge.addEventListener('click', () => { 
            console.log("Badge clicked, calling loadNewerMessages and scrolling");
            loadNewerMessages().then(() => {
                wrapper.scrollTop = wrapper.scrollHeight;
            });
            pendingLiveMsgCount = 0;
            updateNewMsgBadge();
        });
        document.body.appendChild(newMsgBadge);
    }
    if (pendingLiveMsgCount > 0) {
        newMsgBadge.textContent = `⬇ ${pendingLiveMsgCount} new`;
        newMsgBadge.style.display = 'block';
    } else {
        newMsgBadge.style.display = 'none';
    }
}

function formatMessageText(text) {
    if (!text) return "";
    const escaped = String(text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");

    const urlRegex = /(https:\/\/[^\s<]+)/gi;
    return escaped.replace(urlRegex, (url) => {
        let cleanUrl = url;
        let trailingPunct = "";
        while (/[.,;:!?)]$/.test(cleanUrl)) {
            trailingPunct = cleanUrl.slice(-1) + trailingPunct;
            cleanUrl = cleanUrl.slice(0, -1);
        }
        return `<a href="${cleanUrl}" target="_blank" rel="noopener noreferrer" style="color: #00ffff; text-decoration: underline; word-break: break-all;">${cleanUrl}</a>${trailingPunct}`;
    });
}

function buildMessageDOM(msg, prevDate, prevHour, prevMinute) {
    const targetEl = msg.Rid ? document.querySelector(`[msg-id="${msg.Rid}"]`) : null;
    // For media messages textContent is empty — fall back to the src attribute so the reply
    // is treated as "resolved" (in DOM) rather than "pending".
    const targetMediaEl = targetEl ? targetEl.querySelector('.messageText[src]') : null;
    const rawRid = targetEl ? (targetEl.querySelector('.messageText')?.textContent.trim() || null) : null;
    const msgRid = rawRid || (targetMediaEl ? '📷 Media' : null);
    const targetSender = targetEl ? targetEl.getAttribute('data-sender') : null;
    const replyColor = targetSender ? getSenderColor(targetSender) : "yellow";

    const sentDate = new Date(msg.id).toString().split(" ").slice(0, 4).join(" ");
    const sender = msg.sender || "anonymous";
    const senderLower = sender.toLowerCase();
    const isMe = (user.toLowerCase() === senderLower);
    const isJosh = (senderLower === "josh");
    const isSystem = (senderLower === "system");

    let dIndicator = null;
    if (sentDate != prevDate) {
       dIndicator = document.createElement('div');
       dIndicator.classList.add('dIndicator');
       dIndicator.innerHTML = `<p><b>${sentDate}</b></p>`;
    }
    
    const messageElement = document.createElement('div');
    messageElement.classList.add('messageBox');
    messageElement.setAttribute('msg-id', msg.id || Date.now());
    messageElement.setAttribute('data-sender', senderLower);
    if (msg.Rid) messageElement.setAttribute('data-rid', msg.Rid);

    if (isMe) {
        messageElement.style.marginLeft = "auto";
    }

    let themeColor = getSenderColor(senderLower);

    let displayName = isJosh ? "Josh" : (senderLower === window.user2Name.toLowerCase() ? window.user2Name : "Anonymous");
    if(isSystem) {
        messageElement.style.marginLeft = "auto";
        messageElement.style.marginRight = "auto";
        messageElement.style.alignItems = "center";
        themeColor = "red";
        displayName = "System";
    }    
    messageElement.style.border = `2px solid ${themeColor}`;
    const sentHour = parseInt(msg.timestamp.split(":")[0]);
    const sentMinute = parseInt(msg.timestamp.split(":")[1]);
    const isVideo = typeof msg.text === 'string' && (
        /\.(mp4|webm|mov|avi|mkv|ogv)(\?.*)?$/i.test(msg.text)
    );
    const isImage = !isVideo && typeof msg.text === 'string' && (
        msg.text.startsWith('data:image/') ||
        msg.text.includes('ik.imagekit.io') ||
        /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(msg.text)
    );
    if (sentHour !== prevHour || sentMinute - prevMinute > 5) {
        messageElement.style.marginTop = "5em";
    }

    // If reply target is in DOM, resolve it now. Otherwise mark as pending.
    let replyHTML = '';
    if (msg.Rid) {
        if (msgRid !== null && replyColor !== null) {
            replyHTML = `<h6 class="reply-tag" data-rid="${msg.Rid}" style="color: ${replyColor}; cursor: pointer;"><i>Reply: ${msgRid}</i></h6>`;
        } else {
            replyHTML = `<h6 class="reply-tag reply-pending" data-rid="${msg.Rid}" style="color: yellow; cursor: pointer;"><i>Click to view media/message</i></h6>`;
        }
    }

    messageElement.innerHTML = `
        ${site === "echat" || site === "jchat" ? '' : `<h4 style="color: ${themeColor}">${displayName}</h4>`}
        ${replyHTML}
        ${isVideo
            ? `<video class="messageText" controls style="max-width:260px;max-height:340px;border-radius:8px;margin-top:4px;display:block;" src="${msg.text}"></video>`
            : isImage
                ? `<img class="messageText" loading="lazy" src="${msg.text}" style="width: 100% !important; height: auto !important; max-width: 260px !important; max-height: 340px !important; border-radius: 8px !important; margin-top: 4px !important; display: block !important; object-fit: contain !important; cursor: zoom-in !important; transition: transform 0.2s ease !important; box-shadow: none !important;">`
                : `<p class="messageText"></p>`
        }
        <h6 class="timestamp">${msg.timestamp || ""}</h6>
    `;
    if (!isImage && !isVideo) {
        messageElement.querySelector('.messageText').innerHTML = formatMessageText(msg.text || "");
    } else if (isImage) {
        const img = messageElement.querySelector('.messageText');
        img.addEventListener('click', (e) => {
            e.stopPropagation();
            e.preventDefault();
            openLightbox(msg.text);
        });
    }
    
    return { dIndicator, messageElement, sentDate, sentHour, sentMinute, isImage };
}

// After inserting into DOM, resolve any reply-pending placeholders
function fixupReplies() {
    wrapper.querySelectorAll('.reply-pending').forEach(h6 => {
        const box = h6.closest('[data-rid]');
        if (!box) return;
        const rid = box.getAttribute('data-rid');
        const target = wrapper.querySelector(`[msg-id="${rid}"]`);
        if (!target) return;
        const targetMediaEl = target.querySelector('.messageText[src]');
        const targetText = target.querySelector('.messageText')?.textContent.trim() || (targetMediaEl ? '📷 Media' : null);
        const targetSender = target.getAttribute('data-sender');
        if (targetText && targetSender) {
            h6.style.color = getSenderColor(targetSender);
            h6.innerHTML = `<i>Reply: ${targetText}</i>`;
            h6.classList.remove('reply-pending');
            h6.classList.add('reply-tag');
            h6.setAttribute('data-rid', rid);
            h6.style.cursor = 'pointer';
        }
    });
}

function renderMessage(msg) {
    if (!wrapper || !msg) return;
    const distanceToBottom = wrapper.scrollHeight - wrapper.scrollTop - wrapper.clientHeight;
    const shouldAutoscroll = distanceToBottom < 400;

    const { dIndicator, messageElement, sentDate, sentHour, sentMinute, isImage } = buildMessageDOM(msg, lastSentDate, lastSentHour, lastSentMinute);
    
    if (dIndicator) wrapper.appendChild(dIndicator);
    wrapper.appendChild(messageElement);
    fixupReplies();

    newestLoadedID = Math.max(newestLoadedID || 0, msg.id);

    if (isImage) {
        const img = messageElement.querySelector('.messageText');
        img.addEventListener('load', () => {
            const currentDistance = wrapper.scrollHeight - wrapper.scrollTop - wrapper.clientHeight;
            if (currentDistance < 400) {
                wrapper.scrollTop = wrapper.scrollHeight;
            }
        });
    }

    if (!isHistoryLoading && shouldAutoscroll) {
        wrapper.scrollTop = wrapper.scrollHeight;
    }
    lastSentDate = sentDate;
    lastSentHour = sentHour;
    lastSentMinute = sentMinute;
}

async function fetchMoreMessages() {
    if (!oldestMessageID || !hasMoreMessages || isFetchingMore) return;
    isFetchingMore = true;
    
    const endpoint = chatType === "private" ? "loadechat" : "loadcdata1";
    try {
        const res = await fetch(`${CLOUD_URL}/${endpoint}?before=${oldestMessageID}&limit=${LOAD_LIMIT}`, { credentials: 'include', headers: authHeaders() });
        const messages = await res.json();
        
        if (messages.length === 0) {
            hasMoreMessages = false;
            if (scrollSentinel?.parentNode) scrollSentinel.parentNode.removeChild(scrollSentinel);
            return;
        }
        
        if (messages.length < LOAD_LIMIT) {
            hasMoreMessages = false;
        }
        
        oldestMessageID = messages[0].id;
        const fragment = document.createDocumentFragment();
        let localLastDate = null;
        let localLastHour = null;
        let localLastMinute = null;
        
        messages.forEach(msg => {
            const elData = buildMessageDOM(msg, localLastDate, localLastHour, localLastMinute);
            if (elData.dIndicator) fragment.appendChild(elData.dIndicator);
            fragment.appendChild(elData.messageElement);
            localLastDate = elData.sentDate;
            localLastHour = elData.sentHour;
            localLastMinute = elData.sentMinute;
        });
        
        // Manual scroll anchoring: save position relative to bottom, restore after prepend
        const prevScrollBottom = wrapper.scrollHeight - wrapper.scrollTop;
        wrapper.prepend(fragment);
        wrapper.scrollTop = wrapper.scrollHeight - prevScrollBottom;
        if (hasMoreMessages) {
            wrapper.prepend(scrollSentinel);
        } else if (scrollSentinel?.parentNode) {
            scrollSentinel.parentNode.removeChild(scrollSentinel);
        }
        
        fixupReplies();
        cleanupDateMarkers();
    } catch (e) {
        console.error("fetch more error", e);
    } finally {
        isFetchingMore = false;
    }
}

async function loadNewerMessages() {
    if (!hasNewerMessages || isFetchingMore || !newestLoadedID) return;
    isFetchingMore = true;
    const endpoint = chatType === "private" ? "loadechat" : "loadcdata1";
    try {
        const res = await fetch(`${CLOUD_URL}/${endpoint}?after=${newestLoadedID}&limit=${LOAD_LIMIT}`, { credentials: 'include', headers: authHeaders() });
        const messages = await res.json();
        
        // Remove bottom sentinel before appending
        if (bottomSentinel?.parentNode) bottomSentinel.parentNode.removeChild(bottomSentinel);
        
        // Skip any already-rendered messages (safety dedupe)
        const newMessages = messages.filter(m => !wrapper.querySelector(`[msg-id="${m.id}"]`));
        newMessages.forEach(renderMessage);
        
        if (messages.length > 0) newestLoadedID = messages[messages.length - 1].id;
        
        if (messages.length < LOAD_LIMIT) {
            // Caught up to latest — turn off mid-history mode
            hasNewerMessages = false;
            pendingLiveMsgCount = 0;
            updateNewMsgBadge();
        } else {
            wrapper.appendChild(bottomSentinel);
        }
        
        fixupReplies();
        cleanupDateMarkers();
    } catch (e) {
        console.error("loadNewer error", e);
        if (bottomSentinel) wrapper.appendChild(bottomSentinel);
    } finally {
        isFetchingMore = false;
    }
}

function initIntersectionObserver() {
    if (scrollSentinel) return;
    scrollSentinel = document.createElement('div');
    scrollSentinel.style.height = '1px';
    scrollSentinel.id = 'scroll-sentinel';
    
    const observer = new IntersectionObserver((entries) => {
        if (entries[0].isIntersecting && !isHistoryLoading) {
            fetchMoreMessages();
        }
    }, { root: wrapper, rootMargin: "200px" });
    
    observer.observe(scrollSentinel);
}

function initBottomSentinel() {
    if (bottomSentinel) return;
    bottomSentinel = document.createElement('div');
    bottomSentinel.style.height = '1px';
    bottomSentinel.id = 'bottom-sentinel';
    
    const observer = new IntersectionObserver((entries) => {
        if (entries[0].isIntersecting && !isHistoryLoading) {
            loadNewerMessages();
        }
    }, { root: wrapper, rootMargin: "200px" });
    
    observer.observe(bottomSentinel);
}

function cleanupDateMarkers() {
    const indicators = wrapper.querySelectorAll('.dIndicator');
    let lastSeenDate = null;
    indicators.forEach(ind => {
        const dateText = ind.textContent.trim();
        if (dateText === lastSeenDate) {
            ind.remove();
        } else {
            lastSeenDate = dateText;
        }
    });
}

async function loadHistory() {
    const LOAD_LIMIT = 100; // must match server default
    const endpoint = chatType === "private" ? "loadechat" : "loadcdata1";
    isHistoryLoading = true;
    hasMoreMessages = true;
    hasNewerMessages = false;
    pendingLiveMsgCount = 0;
    try {
        const [res] = await Promise.all([
            fetch(`${CLOUD_URL}/${endpoint}`, { credentials: 'include', headers: authHeaders() }),
            lastReadPromise,
        ]);
        const newestMessages = await res.json();
        wrapper.innerHTML = '';
        
        const batchFull = newestMessages.length >= LOAD_LIMIT;

        // Check if lastReadID is within the loaded batch
        const lastReadInBatch = myLastReadID
            ? newestMessages.some(m => m.id === Number(myLastReadID))
            : true;
        
        // --- Many-unread case: lastRead is older than the initial batch ---
        const oldestInBatch = newestMessages[0]?.id;
        if (chatType === 'private' && myLastReadID && !lastReadInBatch && batchFull && oldestInBatch && Number(myLastReadID) >= oldestInBatch) {
            // Fetch context (10 msgs ending at lastRead) + unread (LOAD_LIMIT msgs after lastRead) in parallel
            const [contextRes, unreadRes] = await Promise.all([
                fetch(`${CLOUD_URL}/${endpoint}?before=${Number(myLastReadID) + 1}&limit=10`, { credentials: 'include', headers: authHeaders() }),
                fetch(`${CLOUD_URL}/${endpoint}?after=${myLastReadID}&limit=${LOAD_LIMIT}`, { credentials: 'include', headers: authHeaders() })
            ]);
            const contextMsgs = await contextRes.json();
            const unreadMsgs = await unreadRes.json();
            
            const allInitial = [...contextMsgs, ...unreadMsgs];
            allInitial.forEach(renderMessage);
            
            if (allInitial.length > 0) {
                oldestMessageID = allInitial[0].id;
            }
            
            // Top sentinel for loading older context
            if (contextMsgs.length >= 10) {
                initIntersectionObserver();
                wrapper.prepend(scrollSentinel);
            } else {
                hasMoreMessages = false;
            }
            
            // Bottom sentinel: is there a gap between our unread batch and the true newest?
            const newestInFull = newestMessages[newestMessages.length - 1]?.id;
            if (newestLoadedID && newestInFull && newestLoadedID < newestInFull) {
                hasNewerMessages = true;
                initBottomSentinel();
                wrapper.appendChild(bottomSentinel);
            }
            
            fixupReplies();
            cleanupDateMarkers();
            
            // Scroll to the first unread message (first box with id > myLastReadID)
            let firstUnread = null;
            for (const box of wrapper.querySelectorAll('.messageBox')) {
                if (Number(box.getAttribute('msg-id')) > Number(myLastReadID)) {
                    firstUnread = box;
                    break;
                }
            }
            const scrollTo = firstUnread || wrapper.lastElementChild;
            stableScrollTo(scrollTo, 'start');
            return;
        }
        
        // --- Normal case: show newest batch, find first unread ---
        if (newestMessages.length > 0) {
            oldestMessageID = newestMessages[0].id;
        }
        if (!batchFull) {
            hasMoreMessages = false;
        }
        
        newestMessages.forEach(renderMessage);
        
        if (hasMoreMessages) {
            initIntersectionObserver();
            wrapper.prepend(scrollSentinel);
        }
        
        fixupReplies();
        cleanupDateMarkers();
        
        // Scroll to first unread, or bottom
        let scrollTarget = null;
        if (myLastReadID && chatType === "private" && lastReadInBatch) {
            const allBoxes = wrapper.querySelectorAll('.messageBox');
            for (const box of allBoxes) {
                const msgId = Number(box.getAttribute('msg-id'));
                if (msgId > Number(myLastReadID)) {
                    scrollTarget = box;
                    break;
                }
            }
        }

        stableScrollTo(scrollTarget, 'start');
    } catch (err) {
        console.error("Failed to load history:", err);
    } finally {
        isHistoryLoading = false;
    }
}

// Scroll to a target element (or to the bottom if null), and hold the position
// stable while images are still loading by using a ResizeObserver.
function stableScrollTo(target, block = 'start') {
    const doScroll = () => {
        if (target) {
            target.scrollIntoView({ behavior: 'instant', block });
        } else {
            wrapper.scrollTop = wrapper.scrollHeight;
        }
    };
    doScroll();
    requestAnimationFrame(doScroll);

    // Watch for layout changes caused by images loading and re-apply scroll
    let scrollTimer;
    const ro = new ResizeObserver(() => {
        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(() => {
            doScroll();
        }, 16); // one frame debounce
    });
    ro.observe(wrapper);

    // Disconnect RO as soon as user manually scrolls or touches the screen so it doesn't fight manual scroll
    const cancelRO = () => {
        ro.disconnect();
        wrapper.removeEventListener('scroll', cancelRO);
        wrapper.removeEventListener('touchstart', cancelRO);
    };
    wrapper.addEventListener('scroll', cancelRO, { passive: true });
    wrapper.addEventListener('touchstart', cancelRO, { passive: true });

    // Stop watching after 2.5 seconds
    setTimeout(cancelRO, 2500);
}



document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        hasFocus = false;
        console.log("unfocused");
        // Update last-read to the newest visible message before hiding
        updateLastRead();
        socket.emit("unfocused", {room: chatType});
    } else {
        console.log("focused");
        updateLastRead();
        document.title = defaultTitle;
        newMsgs = 0;
        hasFocus = true;
    }
});

// Update the server's last-read cursor to the newest rendered message.
// Only does anything for private chat.
function updateLastRead() {
    if (chatType !== 'private') return;
    const allBoxes = wrapper.querySelectorAll('.messageBox');
    const lastBox = allBoxes[allBoxes.length - 1];
    const lastID = lastBox ? Number(lastBox.getAttribute('msg-id')) : null;
    if (!lastID) return;
    socket.emit("focused", {room: chatType, lastID: lastID});
}

// Also update last-read when the user scrolls to the very bottom (they're reading latest)
wrapper.addEventListener('scroll', () => {
    if (!hasNewerMessages) {
        const atBottom = wrapper.scrollHeight - wrapper.scrollTop - wrapper.clientHeight < 50;
        if (atBottom) updateLastRead();
    }
});

wrapper.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    const selected = event.target.closest(".messageBox");
    if (!selected) return;
	if (selected.getAttribute("data-sender") === user.toLowerCase()) {
	const confirmed = window.confirm(`Are you sure you want to delete message: "${selected.querySelector(".messageText").textContent}"`);
	if (confirmed === true) {
    const ID = selected.getAttribute("msg-id");
    	socket.emit("delete_message", {room: chatType, id: ID});
	}
    }
});
// --- Return-to-message button ---
let returnBtn = null;
let returnScrollPos = null;
let returnTarget = null; // remembers the message we jumped to

function showReturnButton(scrollPos) {
    returnScrollPos = scrollPos;
    if (!returnBtn) {
        returnBtn = document.createElement('button');
        returnBtn.id = 'return-btn';
        returnBtn.textContent = '↩ Return';
        returnBtn.addEventListener('click', () => {
            wrapper.scrollTop = returnScrollPos;
            hideReturnButton();
        });
        document.body.appendChild(returnBtn);
    }
    returnBtn.style.display = 'block';
}

function hideReturnButton() {
    if (returnBtn) returnBtn.style.display = 'none';
}

async function scrollToRepliedMessage(rid) {
    if (!rid) return;
    const scrollBefore = wrapper.scrollTop;
    let target = wrapper.querySelector(`.messageBox[msg-id="${rid}"]`);
    let attempts = 0;
    while (!target && hasMoreMessages && attempts < 5) {
        if (oldestMessageID && Number(rid) >= Number(oldestMessageID)) {
            break;
        }
        attempts++;
        if (isFetchingMore) {
            await new Promise(r => setTimeout(r, 200));
        } else {
            await fetchMoreMessages();
        }
        target = wrapper.querySelector(`.messageBox[msg-id="${rid}"]`);
    }

    if (target) {
        showReturnButton(scrollBefore);
// returnTarget is set when the user clicks a reply (original message)

        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.style.transition = 'scale 0.3s ease, box-shadow 0.3s ease';
        target.style.scale = '1.05';
        target.style.boxShadow = '0 0 15px #00ffff';
        setTimeout(() => {
            target.style.scale = '';
            target.style.boxShadow = '';
            target.style.transition = '';
        }, 1000);
    }
}

wrapper.addEventListener('click', (event) => {
    if (event.target.closest('a')) {
        return;
    }
    const replyTag = event.target.closest('.reply-tag') || (event.target.closest('h6')?.textContent.trim().startsWith('Reply:') ? event.target.closest('h6') : null);
    if (replyTag) {
        event.preventDefault();
        event.stopPropagation();
        // Store the original message element (the one we clicked on) as the return target
        returnTarget = replyTag.closest('.messageBox');
        const rid = replyTag.getAttribute('data-rid') || replyTag.closest('[data-rid]')?.getAttribute('data-rid');
        if (rid) {
            scrollToRepliedMessage(rid);
        }
        return;
    }
    if (!isMobile) {
        clicked = clicked ? clicked : true;
        event.preventDefault();
        selectReply();
    }
});
// Hide button when scrolling past the target (newer messages)
wrapper.addEventListener('scroll', () => {
    if (!returnBtn || returnBtn.style.display === 'none' || !returnTarget) return;
    const scrollPos = wrapper.scrollTop;
    const targetBottom = returnTarget.offsetTop + returnTarget.offsetHeight;
    if (scrollPos > targetBottom) {
        hideReturnButton();
        returnTarget = null;
    }
});

//swipey logic
let swipedBox;
let initialX = null;
let initialY = null;
let finalX = null;
let finalY = null;
wrapper.addEventListener("touchstart", function(e) {
    if (e.target.closest('.reply-tag') || (e.target.closest('h6')?.textContent.trim().startsWith('Reply:')) || e.target.closest('a')) return;
    initialX = e.touches[0].clientX;
    initialY = e.touches[0].clientY;
	swipedBox = e.target.closest(".messageBox");
	if (swipedBox) swipedBox.style.scale = "1.05";
}, false)

wrapper.addEventListener("touchend", function(e) {
    finalX = e.changedTouches[0].clientX;
    finalY = e.changedTouches[0].clientY;
    if((finalX - initialX > 100 || initialX - finalX > 100) && (initialY - finalY < 50 && finalY - initialY < 100)) {
        selectReply();
    }
	if (swipedBox) swipedBox.style.scale = "1";
})

// --- Image/video upload helper, file input & paste support ---
function setUploadingIndicator(isUploading) {
    if (isUploading) {
        const base = messageInput.placeholder.replace(" (Media uploading...)", "");
        messageInput.placeholder = base + " (Media uploading...)";
    } else {
        messageInput.placeholder = messageInput.placeholder.replace(" (Media uploading...)", "");
    }
}

async function handleImageFile(file) {
    if (!file) return;
    const isVideoFile = file.type.startsWith('video/');
    const limit = isVideoFile ? 100 * 1024 * 1024 : 25 * 1024 * 1024;
    const limitLabel = isVideoFile ? '100 MB' : '25 MB';
    if (file.size > limit) {
        alert(`File too large — keep it under ${limitLabel}.`);
        return;
    }
    setUploadingIndicator(true);
    try {
        const formData = new FormData();
        formData.append('media', file);

        const res = await fetch(`${CLOUD_URL}/api/upload`, {
            method: 'POST',
            credentials: 'include',
            headers: authHeaders(),
            body: formData
        });

        const data = await res.json();
        if (data.success && data.url) {
            socket.emit('send_message', {
                room: chatType,
                text: data.url,
                sender: user,
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                id: Date.now(),
                Rid: Rid ?? null,
            });
            cancelReply();
            if (replyIndicator) replyIndicator.style.display = 'none';
        } else {
            alert('Upload failed: ' + (data.error || 'Server error'));
        }
    } catch (err) {
        console.error("ImageKit upload error:", err);
        alert("Error uploading media to server.");
    } finally {
        setUploadingIndicator(false);
    }
}

const imageFileInput = document.createElement('input');
imageFileInput.type = 'file';
// Include common video extensions as well as MIME wildcards. Some mobile and
// desktop file pickers only use the extensions when filtering the chooser.
imageFileInput.accept = 'image/*,video/*,.mp4,.mov,.webm,.m4v,.avi,.mkv';
imageFileInput.style.display = 'none';
document.body.appendChild(imageFileInput);

// Add the media action to every chat page from the shared script.
const mediaUploadButton = document.createElement('button');
mediaUploadButton.type = 'button';
mediaUploadButton.id = 'media-upload-btn';
mediaUploadButton.className = 'media-upload-btn';
mediaUploadButton.setAttribute('aria-label', 'Upload an image or video');
mediaUploadButton.title = 'Upload an image or video';
mediaUploadButton.innerHTML = `
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M21.44 11.05 12.25 20.24a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 1 1-2.82-2.83l8.49-8.48"/>
    </svg>`;
messageInput.parentElement.insertBefore(mediaUploadButton, messageInput);
mediaUploadButton.addEventListener('click', triggerImageUpload);

sendbtn.innerHTML = `
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="m22 2-7 20-4-9-9-4Z"/>
        <path d="M22 2 11 13"/>
    </svg>`;
sendbtn.setAttribute('aria-label', 'Send message');
sendbtn.title = 'Send message';

function triggerImageUpload() {
    imageFileInput.value = '';
    imageFileInput.click();
}

imageFileInput.addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    if (file) {
        handleImageFile(file);
    }
});

messageInput.addEventListener('paste', (event) => {
    const items = event.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
        if (item.type.startsWith('image/')) {
            event.preventDefault();
            const file = item.getAsFile();
            if (file) {
                handleImageFile(file);
            }
            break;
        }
    }
});

// --- Image Lightbox Support ---
const lightbox = document.createElement('div');
lightbox.id = 'imgLightbox';
lightbox.style.cssText = `
    display: none;
    position: fixed;
    z-index: 10000;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-color: rgba(11, 12, 16, 0.95);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    justify-content: center;
    align-items: center;
    opacity: 0;
    transition: opacity 0.25s ease;
    cursor: zoom-out;
`;

const lightboxImg = document.createElement('img');
lightboxImg.style.cssText = `
    width: auto !important;
    height: auto !important;
    max-width: 95% !important;
    max-height: 95% !important;
    object-fit: contain !important;
    border-radius: 8px !important;
    box-shadow: 0 0 30px rgba(0, 255, 255, 0.3) !important;
    transition: transform 0.25s cubic-bezier(0.175, 0.885, 0.32, 1.275) !important;
    transform: scale(0.9);
`;

lightbox.appendChild(lightboxImg);
document.body.appendChild(lightbox);

lightbox.addEventListener('click', () => {
    lightbox.style.opacity = '0';
    lightboxImg.style.transform = 'scale(0.9)';
    setTimeout(() => {
        lightbox.style.display = 'none';
    }, 250);
});

function openLightbox(src) {
    lightboxImg.src = src;
    lightbox.style.display = 'flex';
    // Force reflow
    lightbox.offsetHeight;
    lightbox.style.opacity = '1';
    lightboxImg.style.transform = 'scale(1)';
}

loadHistory();
