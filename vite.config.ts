import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { readdir, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import stockPriceHandler from "./server/stock-price";
import mutualFundNavHandler from "./server/mutual-fund-nav";
import npsNavHandler from "./server/nps-nav";
import dataHandler from "./api/data";
import documentsHandler from "./api/documents";
import databaseHandler from "./api/database";
import usageHandler from "./api/usage";
import financeSourceHandler from "./api/finance-source";
import gmailOAuthHandler, { gmailOAuthCallbackHandler } from "./server/gmail-oauth";
import gmailSchedulesHandler from "./server/gmail-schedules";
import statementToolHandler, { statementToolOAuthCallbackHandler } from "./server/statement-tool";
import dataAuthHandler from "./src/lib/dataAuth";
import aiToolsHandler from "./server/ai-tools";
import type { ResolvedConfig } from "vite";

type ApiRequest = {
  method?: string;
  url?: string;
  headers: IncomingMessage["headers"];
  body?: unknown;
};
type ApiResponse = Pick<ServerResponse, "statusCode" | "setHeader" | "end">;
type ApiHandler = (request: ApiRequest, response: ApiResponse) => void | Promise<void>;

const syncBankBalancesRoute: ApiHandler = (request, response) => {
  const route = new URL(request.url ?? "/", "http://localhost");
  route.searchParams.set("resource", "bank-balance-sync");
  return dataHandler({ ...request, url: `${route.pathname}${route.search}` }, response);
};

function hostingUsagePlugin() {
  let config: ResolvedConfig;
  return {
    name: "daybook-hosting-usage",
    apply: "build" as const,
    configResolved(resolved: ResolvedConfig) {
      config = resolved;
    },
    async closeBundle() {
      const outputDirectory = resolve(config.root, config.build.outDir);
      let totalBytes = 0;
      let fileCount = 0;
      async function measure(directory: string) {
        for (const entry of await readdir(directory, { withFileTypes: true })) {
          const path = resolve(directory, entry.name);
          if (entry.isDirectory()) {
            await measure(path);
          } else if (entry.isFile() && entry.name !== "hosting-usage.json") {
            totalBytes += (await stat(path)).size;
            fileCount += 1;
          }
        }
      }
      await measure(outputDirectory);
      await writeFile(resolve(outputDirectory, "hosting-usage.json"), JSON.stringify({
        deploymentOutputBytes: totalBytes,
        fileCount,
        measuredAt: new Date().toISOString(),
      }));
    },
  };
}

export default defineConfig(({ command, mode }) => {
  if (command === "serve") {
    const env = loadEnv(mode, process.cwd(), "");
    for (const key of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_DB_URL", "SUPABASE_DB_CA_CERT_BASE64", "FINANCE_SOURCE_DB_URL", "FINANCE_SOURCE_DB_CA_CERT_BASE64", "DATA_ACCESS_PASSWORD", "LOCAL_AUTH_BYPASS", "TWELVE_DATA_API_KEY", "VITE_GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GMAIL_TOKEN_ENCRYPTION_KEY", "GMAIL_OAUTH_REDIRECT_URI", "STATEMENT_TOOL_ENCRYPTION_KEY", "STATEMENT_GMAIL_OAUTH_REDIRECT_URI", "CRON_SECRET", "MY_BANKS_TRACKER_URL", "MY_BANKS_API_KEY"]) {
      if (!process.env[key] && env[key]) process.env[key] = env[key];
    }
  }
  return {
    plugins: [react(), hostingUsagePlugin(), {
      name: "daybook-api",
      configureServer(server) {
        const routes: [string, ApiHandler][] = [
          ["/api/stock-price", stockPriceHandler],
          ["/api/mutual-fund-nav", mutualFundNavHandler],
          ["/api/nps-nav", npsNavHandler],
          ["/api/data-auth", dataAuthHandler],
          ["/api/data", dataHandler],
          ["/api/ai-tools", aiToolsHandler],
          ["/api/documents", documentsHandler],
          ["/api/database", databaseHandler],
          ["/api/usage", usageHandler],
          ["/api/finance-source", financeSourceHandler],
          ["/api/sync-bank-balances", syncBankBalancesRoute],
          ["/api/gmail-oauth", gmailOAuthHandler],
          ["/api/gmail-oauth-callback", gmailOAuthCallbackHandler],
          ["/api/gmail-schedules", gmailSchedulesHandler],
          ["/api/statement-tool", statementToolHandler],
          ["/api/statement-tool-oauth-callback", statementToolOAuthCallbackHandler],
        ];
        for (const [path, handler] of routes) {
          server.middlewares.use(path, (request, response, next) => {
            const chunks: Buffer[] = [];
            let size = 0;
            let tooLarge = false;
            request.on("data", (chunk: Buffer | string) => {
              const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
              size += buffer.byteLength;
              if (size > 2 * 1024 * 1024) {
                tooLarge = true;
                return;
              }
              chunks.push(buffer);
            });
            request.on("end", () => {
              if (tooLarge) {
                response.statusCode = 413;
                response.setHeader("Content-Type", "application/json; charset=utf-8");
                response.end(JSON.stringify({ error: "Request body exceeds the 2 MB limit." }));
                return;
              }
              const bodyText = Buffer.concat(chunks).toString("utf8");
              let body: unknown = bodyText || undefined;
              if (bodyText && request.headers["content-type"]?.includes("application/json")) {
                try {
                  body = JSON.parse(bodyText) as unknown;
                } catch {
                  body = bodyText;
                }
              }
              const apiRequest: ApiRequest = {
                method: request.method,
                url: request.url,
                headers: request.headers,
                body,
              };
              Promise.resolve(handler(apiRequest, response)).catch(next);
            });
            request.on("error", next);
          });
        }
      }
    }],
  };
});
