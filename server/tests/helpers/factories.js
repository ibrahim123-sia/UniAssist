// Test data + authenticated requests.
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import request from "supertest";
import User from "../../models/User.js";
import Department from "../../models/Department.js";
import Issue from "../../models/Issue.js";
import Chat from "../../models/Chat.js";

export const PASSWORD = "Secret#123";
// Low bcrypt cost: tests only need a valid hash, not a slow one.
const PASSWORD_HASH = bcrypt.hashSync(PASSWORD, 4);

let seq = 0;
const next = () => `${process.pid}${++seq}`.slice(-8);

// A fresh private IP per request, so the in-memory rate limiters (keyed per
// IP) never leak between tests. Pass a fixed `ip` to test a limiter itself.
export const randomIp = () =>
  `10.${crypto.randomInt(0, 256)}.${crypto.randomInt(0, 256)}.${crypto.randomInt(1, 255)}`;

// supertest wrapper: api(app).get(url, { token, ip }) → a supertest Test.
export function api(app) {
  const make = (method) => (url, { token, ip } = {}) => {
    const req = request(app)[method](url).set("X-Forwarded-For", ip || randomIp());
    return token ? req.set("Authorization", `Bearer ${token}`) : req;
  };
  return {
    get: make("get"),
    post: make("post"),
    put: make("put"),
    patch: make("patch"),
    delete: make("delete"),
    options: make("options"),
  };
}

export const tokenFor = (user, options = {}) =>
  jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET, { expiresIn: "1h", ...options });

// A valid MAJU student email (registration accepts only this format).
export const studentEmail = () => {
  const yy = String(new Date().getFullYear() % 100 - 1).padStart(2, "0");
  return `fa${yy}bscs${String(++seq % 10000).padStart(4, "0")}@maju.edu.pk`;
};

export async function createDepartment(overrides = {}) {
  const n = next();
  return Department.create({ code: `D${n}`.slice(0, 10), name: `Department ${n}`, ...overrides });
}

export async function createUser(overrides = {}) {
  const role = overrides.role || "student";
  const n = next();
  return User.create({
    name: `${role[0].toUpperCase()}${role.slice(1)} ${n}`,
    email: `${role}${n}@maju.test.edu`,
    password: PASSWORD_HASH,
    isVerified: true,
    role,
    ...overrides,
  });
}

// { user, token } for a role (staff need a department).
export async function login(role = "student", overrides = {}) {
  const user = await createUser({ role, ...overrides });
  return { user, token: tokenFor(user) };
}

export async function createIssue(student, department, overrides = {}) {
  return Issue.create({
    studentId: student._id,
    studentName: student.name,
    studentEmail: student.email,
    department: department._id,
    title: "Fee voucher shows the wrong amount",
    description: "My fee voucher for this semester is wrong.",
    ...overrides,
  });
}

export async function createChat(user, overrides = {}) {
  return Chat.create({ userId: user._id, userName: user.name, ...overrides });
}
