const qrEl = document.getElementById("qr");
const roomCodeEl = document.getElementById("roomCode");
const statusEl = document.getElementById("status");

const qrWrap = document.getElementById("qrWrap");
const resultEl = document.getElementById("result");
const resultTextEl = document.getElementById("resultText");
const copyBtn = document.getElementById("copyBtn");
const newBtn = document.getElementById("newBtn");

let ws = null;
let current = null; // { roomId, secret, url }

function setStatus(s) {
  statusEl.textContent = s || "";
}

function escapeForPre(text) {
  // We set via textContent anyway, but keep this mindset
  return text;
}

async function createRoom() {
  setStatus("Создаю QR…");
  const res = await fetch("/api/room", { method: "POST" });
  const data = await res.json();
  const roomId = data.roomId;
  const secret = data.secret;

  const phoneUrl = `${location.origin}/phone.html?roomId=${encodeURIComponent(roomId)}&secret=${encodeURIComponent(secret)}`;

  current = { roomId, secret, phoneUrl };

  // Render QR
  qrEl.innerHTML = "";
  // qrcodejs renders into element
  new QRCode(qrEl, {
    text: phoneUrl,
    width: 220,
    height: 220,
    correctLevel: QRCode.CorrectLevel.M
  });

  roomCodeEl.textContent = roomId;
  setStatus("Жду отправку…");

  connectWS();
}

function connectWS() {
  if (!current) return;
  if (ws) {
    try { ws.close(); } catch {}
    ws = null;
  }
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  ws = new WebSocket(`${proto}//${location.host}/?roomId=${encodeURIComponent(current.roomId)}&secret=${encodeURIComponent(current.secret)}`);

  ws.onopen = () => setStatus("Подключено. Жду…");
  ws.onclose = () => setStatus("Соединение закрыто (возможно, комната истекла). Нажми «Новый QR».");
  ws.onerror = () => setStatus("Ошибка соединения.");

  ws.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === "text") {
        showResult(msg.text);
      }
    } catch {}
  };
}

function showResult(text) {
  qrWrap.classList.add("hidden");
  resultEl.classList.remove("hidden");
  resultTextEl.textContent = escapeForPre(text);
  setStatus("Получено ✅");
}

copyBtn.addEventListener("click", async () => {
  const t = resultTextEl.textContent || "";
  try {
    await navigator.clipboard.writeText(t);
    setStatus("Скопировано в буфер ✅");
  } catch {
    // fallback
    const ta = document.createElement("textarea");
    ta.value = t;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    setStatus("Скопировано ✅");
  }
});

newBtn.addEventListener("click", () => {
  // reset UI
  resultEl.classList.add("hidden");
  qrWrap.classList.remove("hidden");
  createRoom().catch(() => setStatus("Не удалось создать комнату."));
});

createRoom().catch(() => setStatus("Не удалось создать комнату."));