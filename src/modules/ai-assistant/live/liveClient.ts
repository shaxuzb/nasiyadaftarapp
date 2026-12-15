import { AudioContext, AudioManager, AudioRecorder, type AudioBufferQueueSourceNode } from "react-native-audio-api";

import { GEMINI_CONFIG } from "../config";
import { ACTION_TOOLS, ACTION_TOOL_NAMES, DATA_TOOLS, actionToReply, buildSystemInstruction, createToolMemory, runDataTool } from "../services/assistantTools";
import type { AssistantContext, AssistantData, AssistantReply } from "../types";
import { base64ToBytes, bytesToBase64 } from "../utils/base64";
import { INPUT_SAMPLE_RATE, LIVE_OUTPUT_SAMPLE_RATE, floatToPcm16, levelOf, pcm16ToFloat, resample } from "../utils/pcm";
import { holdMic, releaseMic } from "../wake/wakeWordStore";

// A spoken conversation over the Gemini Live API: the microphone streams to
// the model, its voice streams back, and it calls the same tools as the chat.

export type LiveStatus = "connecting" | "listening" | "thinking" | "speaking" | "error" | "closed";

export interface LiveCallbacks {
  onStatus(status: LiveStatus): void;
  /** What the user is saying, as it is heard; `final` when their turn ended. */
  onUserText(text: string): void;
  /** What the assistant is saying, as it speaks. */
  onModelText(text: string): void;
  onTurnComplete(): void;
  onAction(reply: AssistantReply): void;
  /** The user said to save (or drop) the card on screen; resolves to what happened. */
  onConfirm(decision: "save" | "cancel"): Promise<string>;
  onLevel(level: number): void;
}

/** Live only: in the typed chat the user taps Save themselves. */
const CONFIRM_TOOL = {
  name: "confirm_transaction",
  description:
    "Press Save (or Cancel) on the transaction card already on screen, because the user just told you to in their own words " +
    "(for example: saqla, saqlab qo'y, ha, tasdiqlayman, to'g'ri / save it, yes / сохрани, да; or cancel: yo'q, bekor qil / cancel / отмена). " +
    "Never call it on your own initiative, before the card is shown, or when the user is unsure or changing details. " +
    "If they want changes, call propose_transaction again instead.",
  parameters: {
    type: "OBJECT",
    properties: { decision: { type: "STRING", enum: ["save", "cancel"] } },
    required: ["decision"],
  },
};

const LANGUAGE_CODES: Record<string, string> = {
  uz: "uz-UZ",
  ru: "ru-RU",
  en: "en-US",
  kk: "kk-KZ",
  tg: "tg-TJ",
  ky: "ky-KG",
  tr: "tr-TR",
  tk: "tk-TM",
};

const SETUP_TIMEOUT_MS = 10_000;

type ServerMessage = {
  setupComplete?: unknown;
  serverContent?: {
    modelTurn?: { parts?: { inlineData?: { data: string; mimeType: string }; text?: string }[] };
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    interrupted?: boolean;
    turnComplete?: boolean;
    generationComplete?: boolean;
  };
  toolCall?: { functionCalls?: { id: string; name: string; args?: Record<string, unknown> }[] };
  goAway?: unknown;
};

async function messageText(data: unknown): Promise<string> {
  if (typeof data === "string") return data;
  if (data instanceof ArrayBuffer) return new TextDecoder().decode(data);
  if (data && typeof (data as Blob).text === "function") return (data as Blob).text();
  return "";
}

export class LiveSession {
  private socket: WebSocket | null = null;
  private recorder: AudioRecorder | null = null;
  private context: AudioContext | null = null;
  private queue: AudioBufferQueueSourceNode | null = null;
  private pending = 0;
  private muted = false;
  private closed = false;
  private holdingMic = false;
  private status: LiveStatus = "connecting";
  private memory = createToolMemory();

  constructor(
    private readonly data: AssistantData,
    private readonly assistantContext: AssistantContext,
    private readonly callbacks: LiveCallbacks,
  ) {}

  async start(): Promise<"ok" | "permission" | "failed"> {
    // The phrase listener lets go of the microphone before this takes it.
    if (!this.holdingMic) {
      this.holdingMic = true;
      holdMic();
    }
    const permission = await AudioManager.requestRecordingPermissions();
    if (permission !== "Granted") return "permission";
    this.setStatus("connecting");
    for (const model of GEMINI_CONFIG.liveModels) {
      if (this.closed) return "failed";
      if (await this.connect(model)) {
        await this.startAudio();
        if (this.closed) return "failed";
        this.setStatus("listening");
        return "ok";
      }
    }
    this.setStatus("error");
    return "failed";
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) this.callbacks.onLevel(0);
  }

  /** A typed message, for a noisy shop or a word the model keeps mishearing. */
  sendText(text: string) {
    this.send({ realtimeInput: { text } });
    this.setStatus("thinking");
  }

  /** Tells the model what the user did with the card it showed. */
  sendNote(text: string) {
    this.send({ clientContent: { turns: [{ role: "user", parts: [{ text }] }], turnComplete: true } });
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    if (this.holdingMic) {
      this.holdingMic = false;
      releaseMic();
    }
    this.socket?.close();
    this.socket = null;
    if (this.recorder) {
      this.recorder.clearOnAudioReady();
      if (this.recorder.isRecording()) await this.recorder.stop().catch(() => undefined);
      this.recorder = null;
    }
    try {
      this.queue?.clearBuffers();
      this.queue?.stop();
    } catch {
      // Already stopped.
    }
    this.queue = null;
    await this.context?.close().catch(() => undefined);
    this.context = null;
    await AudioManager.setAudioSessionActivity(false).catch(() => undefined);
    this.setStatus("closed");
  }

  private setStatus(status: LiveStatus) {
    if (this.status === status) return;
    if (this.status === "closed" && status !== "closed") return;
    this.status = status;
    this.callbacks.onStatus(status);
  }

  private send(message: unknown) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  private connect(model: string): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!ok) {
          socket.onclose = null;
          socket.close();
        }
        resolve(ok);
      };
      const socket = new WebSocket(`${GEMINI_CONFIG.liveUrl}?key=${encodeURIComponent(GEMINI_CONFIG.apiKey)}`);
      const timer = setTimeout(() => finish(false), SETUP_TIMEOUT_MS);
      socket.onopen = () => {
        socket.send(
          JSON.stringify({
            setup: {
              model: `models/${model}`,
              generationConfig: {
                responseModalities: ["AUDIO"],
                speechConfig: { languageCode: LANGUAGE_CODES[this.assistantContext.locale] ?? "uz-UZ" },
              },
              systemInstruction: {
                parts: [
                  {
                    text:
                      buildSystemInstruction(this.assistantContext) +
                      "\nThis is a spoken conversation: talk naturally and briefly, as a helpful shop assistant would. Say numbers in words." +
                      "\nAfter propose_transaction, read the card back in one short sentence and ask whether to save it. When the user confirms aloud, call confirm_transaction with save; then say briefly what happened. The user can also press Save on the card.",
                  },
                ],
              },
              tools: [{ functionDeclarations: [...DATA_TOOLS, ...ACTION_TOOLS, CONFIRM_TOOL] }],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
            },
          }),
        );
      };
      socket.onmessage = (event) => {
        void messageText(event.data).then((text) => {
          if (!text) return;
          let message: ServerMessage;
          try {
            message = JSON.parse(text) as ServerMessage;
          } catch {
            return;
          }
          if (!settled) {
            if (message.setupComplete !== undefined) {
              this.socket = socket;
              finish(true);
            }
            return;
          }
          void this.handle(message);
        });
      };
      socket.onerror = () => finish(false);
      socket.onclose = () => {
        if (!settled) {
          finish(false);
          return;
        }
        if (!this.closed) {
          // The server ended it (time limit, network): the conversation is over.
          this.setStatus("error");
          void this.close();
        }
      };
    });
  }

  private async startAudio() {
    AudioManager.setSystemOptions({
      ios: { category: "playAndRecord", mode: "voiceChat", options: ["defaultToSpeaker", "allowBluetoothHFP"] },
    });
    await AudioManager.setAudioSessionActivity(true);
    this.context = new AudioContext({ sampleRate: LIVE_OUTPUT_SAMPLE_RATE });
    this.newQueue();

    // Echo cancelling input: the phone's speaker is not heard as the user.
    const recorder = new AudioRecorder({ androidInputPreset: "voiceCommunication", iosVoiceProcessing: true });
    this.recorder = recorder;
    recorder.onAudioReady(
      { sampleRate: INPUT_SAMPLE_RATE, bufferLength: INPUT_SAMPLE_RATE / 10, channelCount: 1 },
      ({ buffer }) => {
        if (this.muted || this.closed) return;
        const samples = resample(new Float32Array(buffer.getChannelData(0)), buffer.sampleRate, INPUT_SAMPLE_RATE);
        this.callbacks.onLevel(levelOf(samples));
        this.send({
          realtimeInput: { audio: { data: bytesToBase64(floatToPcm16(samples)), mimeType: `audio/pcm;rate=${INPUT_SAMPLE_RATE}` } },
        });
      },
    );
    const started = await recorder.start();
    if (started.status === "error") throw new Error(started.message);
  }

  private newQueue() {
    if (!this.context) return;
    const queue = this.context.createBufferQueueSource();
    queue.connect(this.context.destination);
    queue.onbufferended = (event) => {
      this.pending = Math.max(0, this.pending - 1);
      if (event.isLastBufferInQueue || this.pending === 0) {
        this.pending = 0;
        if (this.status === "speaking") this.setStatus("listening");
      }
    };
    queue.start();
    this.queue = queue;
    this.pending = 0;
  }

  private play(base64: string) {
    if (!this.context || !this.queue) return;
    const samples = pcm16ToFloat(base64ToBytes(base64));
    if (!samples.length) return;
    const buffer = this.context.createBuffer(1, samples.length, LIVE_OUTPUT_SAMPLE_RATE);
    buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    this.queue.enqueueBuffer(buffer);
    this.pending++;
    this.setStatus("speaking");
  }

  private async handle(message: ServerMessage) {
    const content = message.serverContent;
    if (content) {
      if (content.interrupted) {
        // The user spoke over it: stop talking at once.
        try {
          this.queue?.clearBuffers();
        } catch {
          this.newQueue();
        }
        this.pending = 0;
        this.setStatus("listening");
      }
      if (content.inputTranscription?.text) {
        this.callbacks.onUserText(content.inputTranscription.text);
        if (this.status === "listening") this.setStatus("thinking");
      }
      if (content.outputTranscription?.text) this.callbacks.onModelText(content.outputTranscription.text);
      for (const part of content.modelTurn?.parts ?? []) {
        if (part.inlineData?.data) this.play(part.inlineData.data);
      }
      if (content.turnComplete) {
        this.callbacks.onTurnComplete();
        if (this.pending === 0 && this.status !== "listening") this.setStatus("listening");
      }
    }
    if (message.toolCall?.functionCalls?.length) {
      this.setStatus("thinking");
      const functionResponses = [];
      for (const call of message.toolCall.functionCalls) {
        const args = call.args ?? {};
        if (call.name === CONFIRM_TOOL.name) {
          const decision = args.decision === "cancel" ? "cancel" : "save";
          const result = await this.callbacks.onConfirm(decision).catch(() => "Something went wrong; nothing was saved.");
          functionResponses.push({ id: call.id, name: call.name, response: { result } });
        } else if (ACTION_TOOL_NAMES.has(call.name)) {
          const reply = actionToReply(call.name, args, this.data, this.assistantContext, this.memory);
          if (reply) this.callbacks.onAction(reply);
          functionResponses.push({
            id: call.id,
            name: call.name,
            response: reply
              ? {
                  result:
                    reply.kind === "proposal"
                      ? "A card is on screen. Nothing is saved until the user confirms: they say so (then call confirm_transaction) or press Save."
                      : "Done; shown to the user.",
                }
              : { error: "Could not do that as asked. Check with the data tools or ask the user." },
          });
        } else {
          const result = await runDataTool(call.name, args, this.data, this.assistantContext, this.memory).catch(
            (error: unknown) => ({ error: error instanceof Error ? error.message : "failed" }),
          );
          functionResponses.push({ id: call.id, name: call.name, response: result });
        }
      }
      this.send({ toolResponse: { functionResponses } });
    }
  }
}
