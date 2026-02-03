const sendBtn = document.getElementById("sendBtn");
const manual = document.getElementById("manual");
const ta = document.getElementById("ta");
const sendManualBtn = document.getElementById("sendManualBtn");
const done = document.getElementById("done");
const pStatus = document.getElementById("pStatus");

function setStatus(s) {
  pStatus.textContent = s || "";
}

const url = new URL(location.href);
const roomId = url.searchParams.get("roomId");
const secret = url.searchParams.get("secret");

async function pushText(text) {
  setStatus("Отправляю…");
  const res = await fetch("/api/push", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ roomId, secret, text })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.error || "push failed");
  }
}

async function tryReadClipboard() {
  // iOS/Safari: Clipboard read requires user gesture (this function is called from click).
  if (!navigator.clipboard || !navigator.clipboard.readText) return null;
  try {
    const t = await navigator.clipboard.readText();
    if (typeof t === "string" && t.trim().length > 0) return t;
    return t || "";
  } catch {
    return null;
  }
}

function showManual() {
  manual.classList.remove("hidden");
}

function showDone() {
  done.classList.remove("hidden");
  sendBtn.disabled = true;
  sendBtn.textContent = "Отправлено";
  setStatus("");
}

function guardParams() {
  if (!roomId || !secret) {
    setStatus("Ссылка некорректна (нет roomId/secret).");
    sendBtn.disabled = true;
    return false;
  }
  return true;
}

sendBtn.addEventListener("click", async () => {
  if (!guardParams()) return;

  setStatus("Читаю буфер…");
  const clip = await tryReadClipboard();

  if (clip === null) {
    setStatus("Нужна ручная вставка.");
    showManual();
    return;
  }

  const text = (clip || "").trim();
  if (!text) {
    setStatus("Буфер пуст. Вставь вручную.");
    showManual();
    return;
  }

  try {
    await pushText(text);
    showDone();
  } catch (e) {
    setStatus("Не удалось отправить (комната истекла?).");
  }
});

sendManualBtn.addEventListener("click", async () => {
  if (!guardParams()) return;
  const text = (ta.value || "").trim();
  if (!text) {
    setStatus("Вставь текст в поле.");
    return;
  }
  try {
    await pushText(text);
    showDone();
  } catch {
    setStatus("Не удалось отправить (комната истекла?).");
  }
});

guardParams();