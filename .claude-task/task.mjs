import { execSync } from "node:child_process";
import { rmSync, appendFileSync } from "node:fs";
const run = (c) => console.log(execSync(c, { encoding: "utf8", stdio: "pipe" }));
try {
  run("git apply --unidiff-zero .claude-task/attach.patch");
  appendFileSync("src/styles.css", "\n/* Compact multi-attachment editor */\n.document-attachments-picker{gap:6px;padding:10px}\n.document-attachment-drafts{gap:5px}\n.document-attachment-draft{align-items:center;gap:6px;padding:5px 8px;border-radius:8px}\n.document-attachment-draft-file{gap:3px}\n.document-attachment-draft .document-file-input{min-height:34px;padding:4px 6px;font-size:12px}\n.document-attachment-draft .document-file-input::file-selector-button{padding:3px 9px;margin-right:8px;border:0;border-radius:6px;font-size:11px}\n.document-file-input-hidden{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);border:0;opacity:0}\n.document-attachment-draft.has-existing{position:relative}\n.document-attachment-current{flex-wrap:nowrap;gap:6px}\n.document-attachment-current .document-attachment-icon{flex:none;color:var(--user-accent)}\n.document-attachment-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:600}\n.document-attachment-size{flex:none;color:#92998f;font-size:11px}\n.document-attachment-meta{display:flex;align-items:center;gap:6px;min-width:0;font-size:12px}\n.document-attachment-draft .icon-button{width:28px;height:28px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}\n.document-attachment-current>.field{min-width:0}\n@media (max-width:520px){.document-attachment-size{display:none}}\n");
  console.log("PATCH_OK");
} catch (e) { console.log("PATCH_FAILED", e.message); }
rmSync(".claude-task/attach.patch", { force: true });
rmSync(".claude-task/task.mjs", { force: true });
