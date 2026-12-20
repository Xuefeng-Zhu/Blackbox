"use node";

import OpenAI from "openai";
import { ConvexError, v } from "convex/values";
import { action } from "./_generated/server";
import { api } from "./_generated/api";
import { requireTeam } from "./permissions";
import { demo } from "../lib/incident";
import { defaultModel, instructions, modelInput } from "../lib/investigation";

export const ask = action({
  args: {
    question: v.string(),
    source: v.union(
      v.object({ room: v.string() }),
      v.object({
        issue: v.string(),
        eventUtc: v.string(),
        checkpoint: v.string(),
      }),
    ),
  },
  handler: async (
    ctx,
    { question, source },
  ): Promise<{ text: string; model: string }> => {
    await requireTeam(ctx);
    const key = process.env.OPENAI_API_KEY;
    if (!key) throw new ConvexError("OpenAI is not configured.");
    question = question.trim();
    if (!question || question.length > 500)
      throw new ConvexError("Ask a question of up to 500 characters.");
    let input: string;
    if ("room" in source) {
      const result = await ctx.runQuery(api.incidents.trial, {
        room: source.room,
      });
      input = modelInput(question, demo, result);
    } else {
      const team = await ctx.runQuery(api.incidents.team, {
        issue: source.issue,
      });
      const incident = team?.data;
      if (
        !incident ||
        incident.id !== source.issue ||
        incident.time !== source.eventUtc ||
        (incident.evidence?.checkpoint ?? "") !== source.checkpoint
      )
        throw new ConvexError(
          "The evidence changed. Ask again on the current incident.",
        );
      input = JSON.stringify({
        ...JSON.parse(modelInput(question, incident)),
        Daytona: team.verification ?? undefined,
      });
    }
    const model = process.env.OPENAI_MODEL || defaultModel;
    const client = new OpenAI({ apiKey: key, timeout: 45000, maxRetries: 0 });
    try {
      const response = await client.responses.create({
        model,
        instructions:
          instructions +
          " A supplied Daytona receipt is an isolated functional comparison, not a deployed fix. Attribute it to [Daytona]. If detail.observed is false, the input is a hypothesis.",
        input,
        store: false,
        max_output_tokens: 1600,
      });
      if (response.status === "completed" && response.output_text.trim())
        return { text: response.output_text.trim(), model: response.model };
    } catch (err) {
      if (err instanceof OpenAI.APIError && err.code === "model_not_found")
        throw new ConvexError(
          "OpenAI model unavailable. Set OPENAI_MODEL to a model enabled for this project.",
        );
      const code = err instanceof OpenAI.APIError ? err.status : null;
      throw new ConvexError(
        "OpenAI request failed" +
          (code ? " (" + code + ")" : "") +
          ". Check model access and billing.",
      );
    }
    throw new ConvexError(
      "The model returned an incomplete reply. Try a shorter question.",
    );
  },
});
