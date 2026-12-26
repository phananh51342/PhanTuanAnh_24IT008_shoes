const test = require("node:test");
const assert = require("node:assert/strict");
const { AiServiceError, generateEmailWithOpenAI } = require("../lib/email-ai");

function mockClient(response) {
  return { chat: { completions: { create: async () => response } } };
}

test("returns validated subject and HTML", async () => {
  const client = mockClient({ choices: [{
    finish_reason: "stop",
    message: { content: JSON.stringify({ subject: " Giày mới ", html: "<p>Xin chào</p>" }) }
  }] });
  assert.deepEqual(await generateEmailWithOpenAI("test", client), {
    subject: "Giày mới", html: "<p>Xin chào</p>"
  });
});

test("handles refusals and incomplete output", async () => {
  for (const choice of [
    { finish_reason: "stop", message: { refusal: "refused" } },
    { finish_reason: "length", message: { content: "{}" } },
    { finish_reason: "stop", message: { content: "{}" } }
  ]) {
    await assert.rejects(generateEmailWithOpenAI("test", mockClient({ choices: [choice] })),
      error => error instanceof AiServiceError && error.status === 502);
  }
});

test("maps provider errors without exposing provider details", async () => {
  const client = { chat: { completions: { create: async () => {
    throw Object.assign(new Error("private details"), { status: 429 });
  } } } };
  await assert.rejects(generateEmailWithOpenAI("test", client),
    error => error.status === 503 && !error.message.includes("private details"));
});
