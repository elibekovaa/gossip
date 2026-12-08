const SIGNALING_URL = 'wss://inai-col3.fishrungames.com/signaling/';
const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

/* ---------- Переводы ---------- */

const I18N = {
    ru: {
        call: 'Позвонить',
        hangup: 'Завершить',
        muteOff: 'Выкл. микрофон',
        muteOn: 'Вкл. микрофон',
        camOff: 'Выкл. камеру',
        camOn: 'Вкл. камеру',
        camera: 'Камера',
        mic: 'Микрофон',
        you: 'Вы',
        peer: 'Собеседник',
        namePlaceholder: 'Ваше имя',
        themeTitle: 'Сменить тему',
        langTitle: 'Switch to English',
        status_idle: 'Не подключено',
        status_connected: 'Подключено к серверу. Ожидание собеседника',
        status_calling: 'Звонок...',
        status_incoming: 'Входящий звонок...',
        status_inCall: 'Разговор идёт',
        status_failed: 'Соединение не удалось',
        status_peerLeft: 'Собеседник вышел',
        status_remoteHangup: 'Собеседник завершил звонок',
        status_ended: 'Звонок завершён',
        status_noServer: 'Нет связи с сервером, переподключение...',
        status_noMedia: 'Нет доступа к камере/микрофону',
        status_error: 'Ошибка соединения, попробуйте позвонить снова',
        status_callFailed: 'Не удалось начать звонок',
        status_deviceFail: 'Не удалось переключить устройство'
    },
    en: {
        call: 'Call',
        hangup: 'Hang up',
        muteOff: 'Mute microphone',
        muteOn: 'Unmute microphone',
        camOff: 'Turn camera off',
        camOn: 'Turn camera on',
        camera: 'Camera',
        mic: 'Microphone',
        you: 'You',
        peer: 'Peer',
        namePlaceholder: 'Your name',
        themeTitle: 'Toggle theme',
        langTitle: 'Переключить на русский',
        status_idle: 'Not connected',
        status_connected: 'Connected to server. Waiting for the other person',
        status_calling: 'Calling...',
        status_incoming: 'Incoming call...',
        status_inCall: 'In call',
        status_failed: 'Connection failed',
        status_peerLeft: 'The other person left',
        status_remoteHangup: 'The other person ended the call',
        status_ended: 'Call ended',
        status_noServer: 'No connection to server, reconnecting...',
        status_noMedia: 'No access to camera/microphone',
        status_error: 'Connection error, try calling again',
        status_callFailed: 'Could not start the call',
        status_deviceFail: 'Could not switch device'
    }
};

/* ---------- Элементы и состояние ---------- */

const $ = (id) => document.getElementById(id);
const localVideo = $('local');
const remoteVideo = $('remote');
const callBtn = $('call');
const hangupBtn = $('hangup');
const camSel = $('camSelect');
const micSel = $('micSelect');
const nameInput = $('nameInput');

// Уникальный id клиента нужен, чтобы разрешить одновременный звонок
const myId = Math.random().toString(36).slice(2) + Date.now().toString(36);

let ws;
let pc;
let localStream;
let pendingCandidates = [];
let calling = false;

let lang = 'ru';
let theme = 'dark';
let myName = '';
let peerName = '';
let statusKey = 'status_idle';

function store(key, value) {
    try { localStorage.setItem(key, value); } catch { /* ignore */ }
}

function load(key) {
    try { return localStorage.getItem(key); } catch { return null; }
}

function t(key) {
    return I18N[lang][key] || key;
}

function cleanName(value) {
    return String(value || '').trim().slice(0, 30);
}

/* ---------- Отрисовка текстов, темы, подписей ---------- */

function setStatus(key) {
    statusKey = key;
    $('status').textContent = t(key);
}

function renderLabels() {
    $('localLabel').textContent = myName ? `${t('you')}: ${myName}` : t('you');
    $('remoteLabel').textContent = peerName ? `${t('peer')}: ${peerName}` : t('peer');
}

function renderToggleButtons() {
    const audio = localStream && localStream.getAudioTracks()[0];
    const video = localStream && localStream.getVideoTracks()[0];
    $('mute').textContent = !audio || audio.enabled ? t('muteOff') : t('muteOn');
    $('cam').textContent = !video || video.enabled ? t('camOff') : t('camOn');
}

function renderAll() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach((el) => {
        el.textContent = t(el.dataset.i18n);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
        el.placeholder = t(el.dataset.i18nPlaceholder);
    });
    $('langBtn').textContent = lang === 'ru' ? 'EN' : 'RU';
    $('langBtn').title = t('langTitle');
    $('themeBtn').title = t('themeTitle');
    setStatus(statusKey);
    renderLabels();
    renderToggleButtons();
    if (localStream) fillDevices();
}

function applyTheme() {
    document.documentElement.dataset.theme = theme;
    $('themeBtn').textContent = theme === 'dark' ? '☀' : '🌙';
}

/* ---------- Signaling ---------- */

function send(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(obj));
    }
}

/* ---------- Peer connection ---------- */

function createPeer() {
    closePeer();
    pc = new RTCPeerConnection(ICE);

    localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));

    pc.onicecandidate = (e) => {
        if (e.candidate) send({ type: 'candidate', candidate: e.candidate });
    };

    pc.ontrack = (e) => {
        remoteVideo.srcObject = e.streams[0];
    };

    pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
            calling = false;
            setStatus('status_inCall');
        }
        if (pc.connectionState === 'failed') setStatus('status_failed');
    };

    callBtn.disabled = true;
    hangupBtn.disabled = false;
}

function closePeer() {
    if (pc) {
        pc.close();
        pc = null;
    }
    calling = false;
    pendingCandidates = [];
    remoteVideo.srcObject = null;
    callBtn.disabled = false;
    hangupBtn.disabled = true;
}

async function flushCandidates() {
    for (const c of pendingCandidates) {
        await pc.addIceCandidate(c).catch(console.error);
    }
    pendingCandidates = [];
}

function setPeerName(value) {
    peerName = cleanName(value);
    renderLabels();
}

async function onMessage(raw) {
    let text = raw;
    if (raw instanceof Blob) text = await raw.text();

    let msg;
    try {
        msg = JSON.parse(text);
    } catch {
        return;
    }

    try {
        if (msg.type === 'peer-left') {
            closePeer();
            setPeerName('');
            setStatus('status_peerLeft');

        } else if (msg.type === 'hangup') {
            closePeer();
            setStatus('status_remoteHangup');

        } else if (msg.type === 'name') {
            setPeerName(msg.name);

        } else if (msg.type === 'offer') {
            // Одновременный звонок: побеждает клиент с меньшим id
            if (calling && msg.from > myId) return;

            createPeer();
            setPeerName(msg.name);
            setStatus('status_incoming');
            await pc.setRemoteDescription(msg.offer);
            await flushCandidates();
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            send({ type: 'answer', answer, name: myName });

        } else if (msg.type === 'answer' && pc) {
            setPeerName(msg.name);
            await pc.setRemoteDescription(msg.answer);
            await flushCandidates();
            calling = false;

        } else if (msg.type === 'candidate' && msg.candidate) {
            if (pc && pc.remoteDescription) {
                await pc.addIceCandidate(msg.candidate).catch(console.error);
            } else {
                pendingCandidates.push(msg.candidate);
            }
        }
    } catch (err) {
        console.error(err);
        setStatus('status_error');
        closePeer();
    }
}

function connectWs() {
    ws = new WebSocket(SIGNALING_URL);
    ws.onopen = () => {
        setStatus('status_connected');
        if (myName) send({ type: 'name', name: myName });
    };
    ws.onmessage = (e) => onMessage(e.data);
    ws.onclose = () => {
        setStatus('status_noServer');
        setTimeout(connectWs, 2000);
    };
}

/* ---------- Кнопки ---------- */

callBtn.onclick = async() => {
    try {
        createPeer();
        setStatus('status_calling');
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        calling = true;
        send({ type: 'offer', offer, from: myId, name: myName });
    } catch (err) {
        console.error(err);
        setStatus('status_callFailed');
        closePeer();
    }
};

hangupBtn.onclick = () => {
    send({ type: 'hangup' });
    closePeer();
    setStatus('status_ended');
};

$('mute').onclick = () => {
    const track = localStream.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    renderToggleButtons();
};

$('cam').onclick = () => {
    const track = localStream.getVideoTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    renderToggleButtons();
};

nameInput.oninput = () => {
    myName = cleanName(nameInput.value);
    store('gossip-name', myName);
    renderLabels();
    send({ type: 'name', name: myName });
};

$('langBtn').onclick = () => {
    lang = lang === 'ru' ? 'en' : 'ru';
    store('gossip-lang', lang);
    renderAll();
};

$('themeBtn').onclick = () => {
    theme = theme === 'dark' ? 'light' : 'dark';
    store('gossip-theme', theme);
    applyTheme();
};

/* ---------- Выбор устройств ---------- */

function fillSelect(select, list, kind) {
    const track = localStream.getTracks().find((tr) => tr.kind === kind);
    const currentId = track ? track.getSettings().deviceId : null;
    const fallback = kind === 'video' ? t('camera') : t('mic');

    select.innerHTML = '';
    list.forEach((d, i) => {
        const option = document.createElement('option');
        option.value = d.deviceId;
        option.textContent = d.label || `${fallback} ${i + 1}`;
        if (d.deviceId === currentId) option.selected = true;
        select.appendChild(option);
    });
}

async function fillDevices() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    fillSelect(camSel, devices.filter((d) => d.kind === 'videoinput'), 'video');
    fillSelect(micSel, devices.filter((d) => d.kind === 'audioinput'), 'audio');
}

async function changeDevice(kind, select) {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            [kind]: { deviceId: { exact: select.value } }
        });
        const newTrack = stream.getTracks()[0];
        const oldTrack = localStream.getTracks().find((tr) => tr.kind === kind);

        if (oldTrack) {
            newTrack.enabled = oldTrack.enabled;
            localStream.removeTrack(oldTrack);
            oldTrack.stop();
        }
        localStream.addTrack(newTrack);

        if (kind === 'video') localVideo.srcObject = localStream;

        if (pc) {
            const sender = pc.getSenders().find((s) => s.track && s.track.kind === kind);
            if (sender) await sender.replaceTrack(newTrack);
        }
    } catch (err) {
        console.error(err);
        setStatus('status_deviceFail');
    }
}

camSel.onchange = () => changeDevice('video', camSel);
micSel.onchange = () => changeDevice('audio', micSel);

/* ---------- Старт ---------- */

(async() => {
    // Сохранённые настройки
    const savedLang = load('gossip-lang');
    lang = savedLang === 'en' || savedLang === 'ru' ?
        savedLang :
        (navigator.language || '').toLowerCase().startsWith('ru') ? 'ru' : 'en';

    const savedTheme = load('gossip-theme');
    theme = savedTheme === 'light' || savedTheme === 'dark' ?
        savedTheme :
        (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');

    myName = cleanName(load('gossip-name'));
    nameInput.value = myName;

    applyTheme();
    renderAll();

    try {
        localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        localVideo.srcObject = localStream;
    } catch (err) {
        console.error(err);
        setStatus('status_noMedia');
        callBtn.disabled = true;
        return;
    }

    await fillDevices();
    renderToggleButtons();
    navigator.mediaDevices.addEventListener('devicechange', fillDevices);
    connectWs();
})();