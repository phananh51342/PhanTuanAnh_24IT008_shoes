const OpenAI = require("openai");

class AiServiceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function generateEmailWithProvider(prompt, provider, client) {
  const groq = provider === "Groq";
  const keyName = groq ? "GROQ_API_KEY" : "OPENAI_API_KEY";
  if (!client && !process.env[keyName]) {
    throw new AiServiceError(503, `Chưa cấu hình ${keyName} trên máy chủ.`);
  }
  const api = client || new OpenAI({
    apiKey: process.env[keyName],
    ...(groq ? { baseURL: "https://api.groq.com/openai/v1" } : {}),
    timeout: 60000,
    maxRetries: 1
  });
  let completion;
  try {
    completion = await api.chat.completions.create({
      model: groq ? (process.env.GROQ_MODEL || "openai/gpt-oss-20b")
                  : (process.env.OPENAI_MODEL || "gpt-4o-mini"),
      ...(groq ? {} : { store: false }),
      max_completion_tokens: groq ? 4096 : 2500,
      messages: [{ role: "user", content: prompt }],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "marketing_email",
          strict: true,
          schema: {
            type: "object",
            properties: { subject: { type: "string" }, html: { type: "string" } },
            required: ["subject", "html"],
            additionalProperties: false
          }
        }
      }
    });
  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      throw new AiServiceError(503, `Khóa ${provider} hoặc quyền truy cập model chưa hợp lệ.`);
    }
    if (error.status === 429) {
      throw new AiServiceError(503, `${provider} đã chạm giới hạn yêu cầu hoặc hạn mức API.`);
    }
    throw new AiServiceError(502, "Không kết nối được dịch vụ AI. Vui lòng thử lại.");
  }
  const choice = completion.choices?.[0];
  if (!choice || choice.finish_reason !== "stop" || choice.message?.refusal) {
    throw new AiServiceError(502, "AI chưa tạo được nội dung email hoàn chỉnh.");
  }
  try {
    const result = JSON.parse(choice.message.content);
    if (typeof result.subject !== "string" || !result.subject.trim() ||
        typeof result.html !== "string" || !result.html.trim()) throw new Error();
    return { subject: result.subject.trim(), html: result.html.trim() };
  } catch {
    throw new AiServiceError(502, "AI trả về nội dung email không hợp lệ.");
  }
}

const generateEmailWithOpenAI = (prompt, client) => generateEmailWithProvider(prompt, "OpenAI", client);
const generateEmailWithGroq = (prompt, client) => generateEmailWithProvider(prompt, "Groq", client);

module.exports = { AiServiceError, generateEmailWithOpenAI, generateEmailWithGroq };
