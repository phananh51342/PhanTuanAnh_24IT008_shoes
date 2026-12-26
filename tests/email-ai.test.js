const test = require("node:test");
const assert = require("node:assert/strict");
const { AiServiceError, generateEmailWithOpenAI, generateEmailWithGroq } = require("../lib/email-ai");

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

test("Groq uses a supported structured output model", async () => {
  let request;
  const client = { chat: { completions: { create: async body => {
    request = body;
    return { choices: [{ finish_reason: "stop", message: {
      content: JSON.stringify({ subject: "Giày mới", html: "<p>Xin chào</p>" })
    } }] };
  } } } };
  const result = await generateEmailWithGroq("test", client);
  assert.equal(result.subject, "Giày mới");
  assert.equal(request.model, process.env.GROQ_MODEL || "openai/gpt-oss-20b");
  assert.equal(request.response_format.json_schema.strict, true);
  assert.equal("store" in request, false);
});
