// Fake nodemailer transport: nothing leaves the process, every message is kept
// in `mailbox` for assertions (e.g. reading the OTP out of a verification email).
export const mailbox = {
  messages: [],
  failNext: 0, // > 0 → the next N sends reject (SMTP failure)
  clear() {
    this.messages = [];
    this.failNext = 0;
  },
  to(address) {
    return this.messages.filter((m) => String(m.to).toLowerCase() === String(address).toLowerCase());
  },
  // Last 6-digit code sent to `address`.
  lastOtp(address) {
    const mails = this.to(address);
    const text = mails.length ? mails[mails.length - 1].text || "" : "";
    return text.match(/\b(\d{6})\b/)?.[1] ?? null;
  },
};

export const fakeTransport = {
  async sendMail(message) {
    if (mailbox.failNext > 0) {
      mailbox.failNext--;
      throw new Error("SMTP connection failed (test)");
    }
    mailbox.messages.push(message);
    return { messageId: `<test-${mailbox.messages.length}@uniassist.test>` };
  },
  async verify() {
    return true;
  },
  close() {},
};
