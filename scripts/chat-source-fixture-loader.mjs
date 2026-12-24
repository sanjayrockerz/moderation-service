// Read-only test harness for a pinned Chat checkout. It loads the real report
// service and repository. The Prisma query adapter targets only a disposable
// PostgreSQL fixture schema and is deliberately not a production adapter.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import ts from "typescript";
import { createRequire } from "node:module";
const moduleRequire = createRequire(import.meta.url);
const CHAT_SHA = "d56102ea3699fc777728c34210692404b7b71b0f";

export function loadChatReports(root, pool) {
  const head = execFileSync("git", ["-C", root, "rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  const status = execFileSync("git", ["-C", root, "status", "--porcelain"], {
    encoding: "utf8",
  }).trim();
  if (head !== CHAT_SHA || status)
    throw new Error("Chat checkout must be clean and match the pinned source");
  const query = async (strings, ...values) => {
    const sql = strings.reduce(
      (acc, part, i) => acc + (i ? "$" + i : "") + part,
      "",
    );
    return (await pool.query(sql, values)).rows;
  };
  const prisma = {
    $queryRaw: query,
    message: {
      findUnique: async ({ where }) => {
        const found = (
          await pool.query(
            "SELECT id, conversation_id FROM messages WHERE id=$1",
            [where.id],
          )
        ).rows[0];
        if (!found) return null;
        const conversation = await prisma.conversation.findUnique({
          where: { id: found.conversation_id },
        });
        return conversation ? { id: found.id, conversation } : null;
      },
    },
    conversation: {
      findUnique: async ({ where }) => {
        const row = (
          await pool.query("SELECT id,type FROM conversations WHERE id=$1", [
            where.id,
          ])
        ).rows[0];
        if (!row) return null;
        const users = (
          await pool.query(
            'SELECT user_id AS "userId" FROM conversation_users WHERE conversation_id=$1 AND is_active=true',
            [where.id],
          )
        ).rows;
        return { ...row, conversationUsers: users };
      },
    },
  };
  const paths = {
    dto: "src/chat-backend/dto/user-block-report.dto.ts",
    repository: "src/chat-backend/repositories/report.repository.ts",
    service: "src/chat-backend/services/report.service.ts",
    constants: "src/common/constants/report-context-capture.constants.ts",
  };
  const cache = new Map();
  function load(name) {
    if (cache.has(name)) return cache.get(name);
    const filename = path.join(root, paths[name]);
    const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        experimentalDecorators: true,
      },
    }).outputText;
    const module = { exports: {} };
    const resolve = (id) => {
      if (id === "@config/database") return { getPrismaClient: () => prisma };
      if (id === "@prisma/client")
        return {
          ConversationType: {
            DIRECT_MESSAGE: "DIRECT_MESSAGE",
            GROUP_CHAT: "GROUP_CHAT",
          },
        };
      if (id.endsWith("user-block-report.dto")) return load("dto");
      if (id.endsWith("report.repository")) return load("repository");
      if (id.endsWith("report-context-capture.constants"))
        return load("constants");
      if (id === "@nestjs/common" || id === "class-validator")
        return moduleRequire(id);
      throw new Error("Unexpected Chat runtime dependency: " + id);
    };
    vm.compileFunction(code, ["require", "module", "exports"], { filename })(
      resolve,
      module,
      module.exports,
    );
    cache.set(name, module.exports);
    return module.exports;
  }
  const dto = load("dto");
  const repository = new (load("repository").ReportRepository)();
  const service = new (load("service").ReportService)(repository, {
    emit: () => {
      throw new Error("Unexpected source event");
    },
  });
  return { service, dto, prisma };
}
