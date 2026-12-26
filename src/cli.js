#!/usr/bin/env node
import { parseArgs } from "node:util";
import { readFileSync, mkdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { Archive } from "./store.js";
import { usingReader } from "./upstream.js";
import { discover, sync } from "./sync.js";
import { api } from "./http.js";
import { Problem, check, integer, alias } from "./validate.js";

process.umask(0o077);
const output = (v) => process.stdout.write(JSON.stringify(v, null, 2) + "\n");
function load(file) {
  check(
    typeof file === "string" &&
      statSync(file).isFile() &&
      statSync(file).size <= 16777216,
    "expected_file_up_to_16MB",
  );
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new Problem("invalid_file");
  }
}
function reason(e) {
  return e instanceof Problem
    ? e.message
    : e?.code === "EADDRINUSE"
      ? "port_in_use"
      : "local_error";
}
async function main() {
  const {
    values: opts,
    positionals: [cmd, arg, ...rest],
  } = parseArgs({
    allowPositionals: true,
    options: {
      "keep-text": { type: "boolean" },
      archive: { type: "boolean" },
      mcp: { type: "boolean" },
      "allow-import": { type: "boolean" },
      port: { type: "string" },
      pages: { type: "string" },
      interval: { type: "string" },
      transport: { type: "string" },
      enrich: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (!cmd || opts.help || cmd === "help") {
    console.log(`知音 · 抖音分享回顾
  demo                      内存演示，不读账号
  import FILE               从本机 JSON 批量导入
  report                    输出各人的话题统计
  mcp [--archive]           本机 stdio MCP，默认只读虚构演示
  serve [--mcp] [--allow-import]    本机看板与 API
  discover                  只列出上游账号和可核实的单聊
  sync CONFIG               按名单读取一次
  watch CONFIG              按名单定期读取，需与 serve 搭配查看
  forget ALIAS              删除本机对应别名的记录
选项见 README。默认不保留正文，不发消息。`);
    return;
  }
  check(
    !rest.length &&
      [
        "demo",
        "import",
        "report",
        "serve",
        "mcp",
        "discover",
        "sync",
        "watch",
        "forget",
      ].includes(cmd),
    "invalid_command",
  );
  check(
    ["import", "watch", "sync", "forget"].includes(cmd) === Boolean(arg),
    "check_arguments",
  );
  check(!opts.archive || cmd === "mcp", "archive_flag_only_for_mcp");
  check(
    !opts.mcp || cmd === "demo" || cmd === "serve",
    "mcp_flag_requires_http",
  );
  const demo = cmd === "demo" || (cmd === "mcp" && !opts.archive);
  const config = {
    mode: opts.transport ?? "auto",
    port: process.env.ZY_UPSTREAM_PORT ?? 18080,
    token: process.env.ZY_UPSTREAM_TOKEN,
    pages: opts.pages,
    enrich: opts.enrich,
  };
  if (cmd === "discover")
    return output(await usingReader(config, (reader) => discover(reader)));
  const root = process.env.ZY_HOME || join(homedir(), ".zhiyin-douyin-archive");
  if (!demo) mkdirSync(root, { recursive: true, mode: 0o700 });
  const db = new Archive(demo ? ":memory:" : join(root, "history.sqlite"), {
    keepText: demo || opts["keep-text"],
  });
  let serving = false;
  try {
    if (cmd === "import") return output(db.ingest(load(arg)?.messages));
    if (cmd === "report") return output(db.report());
    if (cmd === "forget") return output(db.erase(alias(arg)));
    if (cmd === "sync") return output(await sync(db, load(arg), config));
    if (cmd === "watch") {
      const interval = integer(opts.interval ?? 300, 60, 86400);
      let failures = 0;
      for (;;) {
        try {
          output(await sync(db, load(arg), config));
          failures = 0;
        } catch (e) {
          if (
            !(e instanceof Problem) ||
            !["transport_down", "rate_limited"].includes(e.message)
          )
            throw e;
          console.error(reason(e));
          failures++;
        }
        await sleep(
          1000 *
            Math.min(
              86400,
              Math.max(
                failures ? 300 : 0,
                interval * 2 ** Math.min(5, failures),
              ),
            ),
        );
      }
    }
    if (demo)
      db.ingest(
        JSON.parse(
          readFileSync(
            new URL("../examples/demo.json", import.meta.url),
            "utf8",
          ),
        ).messages,
      );
    if (cmd === "mcp") {
      const { stdio } = await import("./mcp.js");
      await stdio(db, demo);
      serving = true;
      return;
    }
    const token = demo
      ? randomBytes(24).toString("hex")
      : process.env.ZY_API_TOKEN;
    if (!demo)
      check(token && token !== config.token, "set_separate_ZY_API_TOKEN");
    const server = api(db, {
      demo,
      token,
      mcp: opts.mcp === true,
      allowImport: !demo && opts["allow-import"] === true,
    });
    const port = integer(opts.port ?? 4286, 1024, 65535);
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", resolve);
    });
    serving = true;
    const url = "http://127.0.0.1:" + port + "/";
    console.log(
      demo
        ? "本机虚构演示，关闭即清空。请打开 " + url + "#" + token
        : "私有本机服务 " + url + "  输入 ZY_API_TOKEN 解锁。",
    );
    const stop = () => {
      server.close(() => db.close());
      server.closeAllConnections();
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  } finally {
    if (!serving) db.close();
  }
}
main().catch((e) => {
  console.error(reason(e));
  process.exitCode = 1;
});
