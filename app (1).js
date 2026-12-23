import { CreateMLCEngine } from "https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/lib/index.js";

import { pipeline, env } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";
env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;

const $ = id => document.getElementById(id);
const SYSTEM = "Your name is Kumar. You are a personal assistant. Reply in the user's language: English for English, Hindi in Devanagari for Hindi or Hinglish. Keep answers short. You are offline, so say so if asked for live news or weather.";
let engine, ears, recorder, busy = false, history = [];
try { history = JSON.parse(localStorage.getItem("kumar")) || []; } catch {}

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");

function bubble(text, mine) {
  const d = document.createElement("div");
  d.className = mine ? "m u" : "m";
  d.textContent = text;
  $("chat").append(d);
  $("chat").scrollTop = $("chat").scrollHeight;
  return d;
}
history.forEach(m => bubble(m.content, m.role === "user"));

function speak(text) {
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = /[\u0900-\u097F]/.test(text) ? "hi-IN" : "en-IN";
  speechSynthesis.speak(u);
}

$("load").onclick = async () => {
  if (!navigator.gpu) return $("status").textContent = "Is phone/browser me WebGPU nahi hai. iOS 26 update karo.";
  $("load").disabled = true;
  try {
    await navigator.storage?.persist?.();
    await engine?.unload();
    engine = await CreateMLCEngine($("model").value, {
      initProgressCallback: p => $("status").textContent = p.text
    });
    $("send").disabled = false;
    $("status").textContent = "Sunne wala model load ho raha hai...";
    try {
      ears ||= await pipeline("automatic-speech-recognition", "Xenova/whisper-tiny", { dtype: "q8", device: "wasm" });
      $("mic").disabled = false;
      $("status").textContent = "Taiyaar. Ab net band kar sakte ho.";
    } catch {
      $("status").textContent = "Chat taiyaar hai. Memory kam hai, isliye bolne ke liye keyboard ka mic use karo.";
    }
  } catch (e) {
    $("status").textContent = "Error: " + e.message;
  }
  $("load").disabled = false;
};

$("form").onsubmit = async e => {
  e.preventDefault();
  const text = $("text").value.trim();
  if (!text || !engine || busy) return;
  busy = true;
  $("text").value = "";
  speechSynthesis.speak(new SpeechSynthesisUtterance("")); // iOS ko tap ke time awaaz unlock karni padti hai
  history.push({ role: "user", content: text });
  bubble(text, true);
  const out = bubble("...");
  let reply = "";
  try {
    const stream = await engine.chat.completions.create({
      messages: [{ role: "system", content: SYSTEM }, ...history.slice(-7)],
      stream: true,
      max_tokens: 400,
      ...($("model").value.startsWith("Qwen3") && { extra_body: { enable_thinking: false } })
    });
    for await (const part of stream) {
      reply += part.choices[0]?.delta?.content || "";
      out.textContent = reply.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    }
    reply = out.textContent;
    history.push({ role: "assistant", content: reply });
    try { localStorage.setItem("kumar", JSON.stringify(history.slice(-30))); } catch {}
    speak(reply);
  } catch (err) {
    history.pop();
    out.textContent = "Error: " + err.message;
  }
  busy = false;
};

$("clear").onclick = () => {
  history = [];
  localStorage.removeItem("kumar");
  $("chat").textContent = "";
  speechSynthesis.cancel();
};

$("mic").onclick = async () => {
  if (recorder?.state === "recording") return recorder.stop();
  if (busy) return;
  speechSynthesis.cancel();
  speechSynthesis.speak(new SpeechSynthesisUtterance(""));
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = e => chunks.push(e.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      $("mic").textContent = "🎤";
      $("status").textContent = "Samajh raha hoon...";
      const ctx = new AudioContext({ sampleRate: 16000 });
      try {
        const audio = await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer());
        const result = await ears(audio.getChannelData(0), {
          language: $("lang").value, task: "transcribe", chunk_length_s: 30
        });
        $("text").value = result.text.trim();
        $("status").textContent = "";
        $("form").requestSubmit();
      } catch (err) {
        $("status").textContent = "Awaaz samajh nahi aayi: " + err.message;
      }
      ctx.close();
    };
    recorder.start();
    $("mic").textContent = "⏹";
    $("status").textContent = "Bolo... khatam ho to ⏹ dabao.";
  } catch (err) {
    $("status").textContent = "Mic nahi chala: " + err.message;
  }
};
