import client from "./client";

// Thumbs up / down on one of UniAssist's replies. "down" also sends the
// question to the university admin, whose answer comes back into the chat.
// index = the reply's position in the chat's messages.
export const apiRateReply = (chatId: string, index: number, rating: "up" | "down") =>
  client.post("/api/question/feedback", { chatId, index, rating });
