import { generate, textOf, type GeminiContent, type GeminiPart } from "./gemini";
import {
  ACTION_TOOLS,
  ACTION_TOOL_NAMES,
  DATA_TOOLS,
  actionToReply,
  buildSystemInstruction,
  createToolMemory,
  runDataTool,
} from "./assistantTools";
import type { AssistantContext, AssistantData, AssistantInput, AssistantReply } from "../types";

// One conversation with the assistant: the model reads with data tools as
// many times as it needs (a few), then ends the turn with an action tool.

const MAX_STEPS = 6;
const MAX_TURNS_KEPT = 6;

type FunctionCallPart = Extract<GeminiPart, { functionCall: unknown }>;

function isFunctionCall(part: GeminiPart): part is FunctionCallPart {
  return "functionCall" in part;
}

export class AssistantSession {
  /** Each finished turn's contents: the user's message, the model's calls, the answers. */
  private turns: GeminiContent[][] = [];

  reset() {
    this.turns = [];
  }

  async send(
    input: AssistantInput,
    data: AssistantData,
    context: AssistantContext,
    signal?: AbortSignal,
  ): Promise<AssistantReply> {
    const isVoice = "audioWavBase64" in input;
    const userContent: GeminiContent = {
      role: "user",
      parts: isVoice
        ? [
            { text: "(Voice message. Write out what was said in `transcript`.)" },
            { inlineData: { mimeType: "audio/wav", data: input.audioWavBase64 } },
          ]
        : [{ text: input.text }],
    };
    const turn: GeminiContent[] = [userContent];
    const memory = createToolMemory();
    const systemInstruction = buildSystemInstruction(context);

    for (let step = 0; step < MAX_STEPS; step++) {
      const parts = await generate({
        systemInstruction,
        contents: [...this.turns.flat(), ...turn],
        tools: [...DATA_TOOLS, ...ACTION_TOOLS],
        forceTools: true,
        signal,
      });
      turn.push({ role: "model", parts });
      const calls = parts.filter(isFunctionCall);

      if (!calls.length) {
        // A plain answer despite being asked for a tool: show it as is.
        const reply: AssistantReply = { kind: "answer", text: textOf(parts) };
        this.finish(turn, userContent, reply);
        return reply;
      }

      const responses: GeminiPart[] = [];
      let reply: AssistantReply | null = null;
      for (const { functionCall } of calls) {
        const args = functionCall.args ?? {};
        if (ACTION_TOOL_NAMES.has(functionCall.name)) {
          const candidate: AssistantReply | null = reply ? null : actionToReply(functionCall.name, args, data, context, memory);
          if (candidate) reply = candidate;
          responses.push({
            functionResponse: {
              id: functionCall.id,
              name: functionCall.name,
              response: candidate
                ? { result: "Shown to the user." }
                : {
                    error:
                      "Could not do that as asked. Check the customer with find_customers or the data tools, or ask the user with respond.",
                  },
            },
          });
        } else {
          const result = await runDataTool(functionCall.name, args, data, context, memory).catch(
            (error: unknown) => ({ error: error instanceof Error ? error.message : "failed" }),
          );
          responses.push({ functionResponse: { id: functionCall.id, name: functionCall.name, response: result } });
        }
      }
      // Every call is answered, or the next request is refused.
      turn.push({ role: "user", parts: responses });
      if (reply) {
        this.finish(turn, userContent, reply);
        return reply;
      }
    }
    throw new Error("The assistant did not finish its answer");
  }

  /**
   * Keeps the turn for context. A voice message is kept as what was said, not
   * the audio: the next request stays small.
   */
  private finish(turn: GeminiContent[], userContent: GeminiContent, reply: AssistantReply) {
    if (userContent.parts.some((part) => "inlineData" in part)) {
      userContent.parts = [{ text: reply.transcript || "(voice message)" }];
    }
    this.turns.push(turn);
    if (this.turns.length > MAX_TURNS_KEPT) this.turns = this.turns.slice(-MAX_TURNS_KEPT);
  }
}
